import React from 'react';

/**
 * Pure ISO-compliant Byte-mode QR Code Generator (Version 3 / 29x29, Error Correction L)
 * Zero external dependencies — generates scannable SVG QR matrices for verification URLs.
 */
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function getGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function computeReedSolomonEc(dataBytes, ecCount) {
  const gen = getGeneratorPoly(ecCount);
  const res = new Array(ecCount).fill(0);
  for (const b of dataBytes) {
    const factor = b ^ res[0];
    res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

// Version 3-L (29x29): 55 data codewords + 15 EC codewords = 70 bytes total
function encodeQrV3Matrix(rawText) {
  const size = 29;
  const dataCapacity = 55;
  const ecCount = 15;

  const bytes = Array.from(new TextEncoder().encode(String(rawText || ''))).slice(0, 53);
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode: Byte (0100), Length (8 bits for V1-V9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  bytes.forEach((b) => pushBits(b, 8));

  // Terminator + pad to byte boundary
  const maxBits = dataCapacity * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx += 1;
  }

  const dataCodewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i + b];
    dataCodewords.push(byte);
  }

  const ecCodewords = computeReedSolomonEc(dataCodewords, ecCount);
  const fullStream = [...dataCodewords, ...ecCodewords];
  const bitStream = [];
  fullStream.forEach((cw) => {
    for (let i = 7; i >= 0; i -= 1) bitStream.push((cw >> i) & 1);
  });
  // Version 3 remainder bits = 7
  for (let r = 0; r < 7; r += 1) bitStream.push(0);

  const grid = Array.from({ length: size }, () => new Array(size).fill(null));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

  const placeFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const isDark =
          r >= 0 &&
          r <= 6 &&
          c >= 0 &&
          c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        grid[rr][cc] = isDark ? 1 : 0;
        reserved[rr][cc] = true;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Version 3 alignment pattern at (22, 22)
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const rr = 22 + dr;
      const cc = 22 + dc;
      const isDark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
      grid[rr][cc] = isDark ? 1 : 0;
      reserved[rr][cc] = true;
    }
  }

  // Timing patterns & dark module
  for (let i = 8; i < size - 8; i += 1) {
    const val = i % 2 === 0 ? 1 : 0;
    if (!reserved[6][i]) {
      grid[6][i] = val;
      reserved[6][i] = true;
    }
    if (!reserved[i][6]) {
      grid[i][6] = val;
      reserved[i][6] = true;
    }
  }
  grid[4 * 3 + 9][8] = 1;
  reserved[4 * 3 + 9][8] = true;

  // Format information for ECC Level L (01) + Mask 0 (000) -> 0x77C4 = 111011111000100
  const formatBits = [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0];
  const fmtCoordsA = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  const fmtCoordsB = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]
  ];
  formatBits.forEach((bit, idx) => {
    const [rA, cA] = fmtCoordsA[idx];
    const [rB, cB] = fmtCoordsB[idx];
    grid[rA][cA] = bit;
    reserved[rA][cA] = true;
    grid[rB][cB] = bit;
    reserved[rB][cB] = true;
  });

  // Zigzag placement with Mask 0: (r + c) % 2 === 0
  let bitIdx = 0;
  let dirUp = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = dirUp ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (!reserved[r][c]) {
          const dataBit = bitIdx < bitStream.length ? bitStream[bitIdx] : 0;
          bitIdx += 1;
          const masked = (r + c) % 2 === 0 ? dataBit ^ 1 : dataBit;
          grid[r][c] = masked;
        }
      }
    }
    dirUp = !dirUp;
  }

  return grid;
}

export default function QrCodeMatrix({ value = '', size = 128, label = 'QR Code' }) {
  const matrix = encodeQrV3Matrix(value);
  const dim = matrix.length;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`-2 -2 ${dim + 4} ${dim + 4}`}
      role="img"
      aria-label={label}
      className="bg-white rounded-xl border border-[#dce4d9] p-1"
    >
      <rect x="-2" y="-2" width={dim + 4} height={dim + 4} fill="#ffffff" />
      {matrix.map((row, rIdx) =>
        row.map((cell, cIdx) =>
          cell === 1 ? (
            <rect
              key={`${rIdx}-${cIdx}`}
              x={cIdx}
              y={rIdx}
              width="1.02"
              height="1.02"
              fill="#0f2d1e"
            />
          ) : null
        )
      )}
    </svg>
  );
}
