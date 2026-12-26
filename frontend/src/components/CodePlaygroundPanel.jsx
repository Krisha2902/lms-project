import React, { useState } from 'react';
import { CheckIcon, PlayIcon, TerminalIcon } from './Icons';

const DEFAULT_SNIPPETS = {
  javascript: {
    starterCode: `// Edit solve(input) and click "Run Code" or "Run Test Cases"
function solve(nums) {
  return nums.reduce((acc, n) => acc + n, 0);
}

console.log('Sum [1,2,3]:', solve([1, 2, 3]));`,
    testCases: [
      { label: 'Sum of [1, 2, 3]', callExpression: 'JSON.stringify(solve([1, 2, 3]))', expectedOutput: '6' },
      { label: 'Empty list -> 0', callExpression: 'JSON.stringify(solve([]))', expectedOutput: '0' },
      { label: 'Negative numbers', callExpression: 'JSON.stringify(solve([10, -4, 2]))', expectedOutput: '8' }
    ]
  },
  python: {
    starterCode: `# Zero-server Python sandbox (Pyodide WASM / local fallback)
def solve(nums):
    return sum(nums)

print("Sum [1,2,3]:", solve([1, 2, 3]))`,
    testCases: [
      { label: 'Sum of [1, 2, 3]', callExpression: 'solve([1, 2, 3])', expectedOutput: '6' },
      { label: 'Empty list -> 0', callExpression: 'solve([])', expectedOutput: '0' },
      { label: 'Negative numbers', callExpression: 'solve([10, -4, 2])', expectedOutput: '8' }
    ]
  }
};

// Isolated JS Worker Execution with 1500ms Infinite-Loop Kill Switch
function runJavaScriptInWorker(code, testCases = []) {
  return new Promise((resolve) => {
    const workerSource = `
      self.onmessage = function (ev) {
        const logs = [];
        const safeConsole = {
          log: (...args) => logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ')),
          warn: (...args) => logs.push('[warn] ' + args.map(String).join(' ')),
          error: (...args) => logs.push('[err] ' + args.map(String).join(' '))
        };
        try {
          const fn = new Function('console', ev.data.code + '\\nreturn typeof solve !== "undefined" ? solve : null;');
          const solveRef = fn(safeConsole);
          const testResults = (ev.data.testCases || []).map((tc) => {
            try {
              const evalFn = new Function('solve', 'return String(' + tc.callExpression + ');');
              const actual = evalFn(solveRef);
              return {
                label: tc.label,
                expected: String(tc.expectedOutput),
                actual: String(actual),
                passed: String(actual).trim() === String(tc.expectedOutput).trim()
              };
            } catch (err) {
              return {
                label: tc.label,
                expected: String(tc.expectedOutput),
                actual: 'Error: ' + (err.message || err),
                passed: false
              };
            }
          });
          self.postMessage({ ok: true, logs, testResults });
        } catch (err) {
          self.postMessage({ ok: false, error: err.message || String(err), logs, testResults: [] });
        }
      };
    `;

    const blob = new Blob([workerSource], { type: 'application/javascript' });
    const blobUrl = URL.createObjectURL(blob);
    const worker = new Worker(blobUrl);

    const timer = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve({
        ok: false,
        error: 'Execution timed out (>1500ms). Infinite loop prevented safely in sandbox.',
        logs: [],
        testResults: []
      });
    }, 1500);

    worker.onmessage = (event) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve(event.data);
    };

    worker.onerror = (err) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve({
        ok: false,
        error: err?.message || 'Sandbox execution failed',
        logs: [],
        testResults: []
      });
    };

    worker.postMessage({ code, testCases });
  });
}

// Deterministic offline browser Python mini-evaluator + optional Pyodide WASM bridge
async function runPythonSandbox(code, testCases = []) {
  // 1. Use Pyodide WebAssembly if loaded in window
  if (typeof window !== 'undefined' && typeof window.loadPyodide === 'function') {
    try {
      if (!window.__lumaPyodide) {
        window.__lumaPyodide = await window.loadPyodide();
      }
      const py = window.__lumaPyodide;
      const logs = [];
      py.setStdout({ batched: (line) => logs.push(line) });
      await py.runPythonAsync(code);
      const testResults = [];
      for (const tc of testCases) {
        try {
          const actual = await py.runPythonAsync(`str(${tc.callExpression})`);
          testResults.push({
            label: tc.label,
            expected: String(tc.expectedOutput),
            actual: String(actual),
            passed: String(actual).trim() === String(tc.expectedOutput).trim()
          });
        } catch (err) {
          testResults.push({
            label: tc.label,
            expected: String(tc.expectedOutput),
            actual: String(err?.message || err),
            passed: false
          });
        }
      }
      return { ok: true, runtime: 'Pyodide WASM', logs, testResults };
    } catch (err) {
      return { ok: false, runtime: 'Pyodide WASM', error: err.message, logs: [], testResults: [] };
    }
  }

  // 2. Offline-safe pure-JS Python subset evaluator so students stay productive without CDN
  try {
    const logs = [];
    const env = {};
    const lines = code.split(/\r?\n/);

    let currentFnName = null;
    let currentFnParams = [];
    let currentFnBody = [];

    const evalSimpleExpr = (expr, localVars = {}) => {
      const merged = { ...env, ...localVars };
      const sumMatch = expr.match(/^sum\((.+)\)$/);
      if (sumMatch) {
        const arr = evalSimpleExpr(sumMatch[1].trim(), localVars);
        return Array.isArray(arr) ? arr.reduce((a, b) => a + Number(b), 0) : 0;
      }
      const lenMatch = expr.match(/^len\((.+)\)$/);
      if (lenMatch) {
        const val = evalSimpleExpr(lenMatch[1].trim(), localVars);
        return val && val.length !== undefined ? val.length : 0;
      }
      const callMatch = expr.match(/^([A-Za-z_]\w*)\((.*)\)$/);
      if (callMatch && typeof merged[callMatch[1]] === 'function') {
        const args = callMatch[2].trim()
          ? JSON.parse(`[${callMatch[2].replace(/'/g, '"')}]`)
          : [];
        return merged[callMatch[1]](...args);
      }
      const keys = Object.keys(merged);
      const vals = keys.map((k) => merged[k]);
      return new Function(...keys, `return (${expr.replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null')});`)(...vals);
    };

    const flushFn = () => {
      if (!currentFnName) return;
      const fnBody = [...currentFnBody];
      const params = [...currentFnParams];
      env[currentFnName] = (...args) => {
        const local = {};
        params.forEach((p, i) => {
          local[p] = args[i];
        });
        for (const bodyLine of fnBody) {
          const trimmed = bodyLine.trim();
          if (trimmed.startsWith('return ')) {
            return evalSimpleExpr(trimmed.slice(7).trim(), local);
          }
          const assignMatch = trimmed.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
          if (assignMatch) {
            local[assignMatch[1]] = evalSimpleExpr(assignMatch[2].trim(), local);
          }
        }
        return undefined;
      };
      currentFnName = null;
      currentFnParams = [];
      currentFnBody = [];
    };

    for (const rawLine of lines) {
      if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
      if (/^\s+/.test(rawLine) && currentFnName) {
        currentFnBody.push(rawLine);
        continue;
      }
      flushFn();
      const defMatch = rawLine.trim().match(/^def\s+([A-Za-z_]\w*)\(([^)]*)\):$/);
      if (defMatch) {
        currentFnName = defMatch[1];
        currentFnParams = defMatch[2]
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        currentFnBody = [];
        continue;
      }
      const printMatch = rawLine.trim().match(/^print\((.*)\)$/);
      if (printMatch) {
        const argParts = printMatch[1]
          .split(/,(?![^[]*\])/)
          .map((part) => evalSimpleExpr(part.trim()));
        logs.push(argParts.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(' '));
        continue;
      }
      const assignTop = rawLine.trim().match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
      if (assignTop) {
        env[assignTop[1]] = evalSimpleExpr(assignTop[2].trim());
      }
    }
    flushFn();

    const testResults = (testCases || []).map((tc) => {
      try {
        const actual = evalSimpleExpr(tc.callExpression);
        return {
          label: tc.label,
          expected: String(tc.expectedOutput),
          actual: String(actual),
          passed: String(actual).trim() === String(tc.expectedOutput).trim()
        };
      } catch (err) {
        return {
          label: tc.label,
          expected: String(tc.expectedOutput),
          actual: String(err.message || err),
          passed: false
        };
      }
    });

    return { ok: true, runtime: 'Browser Python Sandbox', logs, testResults };
  } catch (err) {
    return {
      ok: false,
      runtime: 'Browser Python Sandbox',
      error: err.message || String(err),
      logs: [],
      testResults: []
    };
  }
}

export default function CodePlaygroundPanel({ playgroundConfig = null, lessonTitle = '' }) {
  const initialLang = playgroundConfig?.language === 'python' ? 'python' : 'javascript';
  const [language, setLanguage] = useState(initialLang);
  const [code, setCode] = useState(
    playgroundConfig?.starterCode || DEFAULT_SNIPPETS[initialLang].starterCode
  );
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState(null);

  const activeTests =
    playgroundConfig?.testCases?.length > 0
      ? playgroundConfig.testCases
      : DEFAULT_SNIPPETS[language].testCases;

  const handleLanguageSwitch = (nextLang) => {
    setLanguage(nextLang);
    setCode(
      playgroundConfig?.language === nextLang && playgroundConfig?.starterCode
        ? playgroundConfig.starterCode
        : DEFAULT_SNIPPETS[nextLang].starterCode
    );
    setOutput(null);
  };

  const handleExecute = async () => {
    setRunning(true);
    try {
      const result =
        language === 'python'
          ? await runPythonSandbox(code, activeTests)
          : await runJavaScriptInWorker(code, activeTests);
      setOutput(result);
    } finally {
      setRunning(false);
    }
  };

  const passedCount = (output?.testResults || []).filter((t) => t.passed).length;

  return (
    <div className="rounded-2xl border border-[#233d30] bg-[#0a1d14] text-white overflow-hidden shadow-md">
      <div className="px-4 py-3 bg-[#0f2d1e] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <TerminalIcon className="w-4 h-4 text-[#c3f53c]" />
          <div>
            <h4 className="text-xs font-extrabold tracking-wide uppercase text-[#c3f53c]">
              Zero-Server Code Lab
            </h4>
            <p className="text-[11px] text-emerald-200/80">
              {playgroundConfig?.instructions ||
                `Interactive browser sandbox${lessonTitle ? ` for "${lessonTitle}"` : ''}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full bg-white/10 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => handleLanguageSwitch('javascript')}
              className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                language === 'javascript' ? 'bg-[#c3f53c] text-[#0f2d1e]' : 'text-emerald-100'
              }`}
            >
              JS Worker
            </button>
            <button
              type="button"
              onClick={() => handleLanguageSwitch('python')}
              className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                language === 'python' ? 'bg-[#c3f53c] text-[#0f2d1e]' : 'text-emerald-100'
              }`}
            >
              Python WASM
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCode(
                playgroundConfig?.language === language && playgroundConfig?.starterCode
                  ? playgroundConfig.starterCode
                  : DEFAULT_SNIPPETS[language].starterCode
              );
              setOutput(null);
            }}
            className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-bold cursor-pointer"
          >
            Reset
          </button>

          <button
            type="button"
            disabled={running}
            onClick={handleExecute}
            className="px-4 py-1.5 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <PlayIcon className="w-3 h-3 fill-current" />
            <span>{running ? 'Running...' : 'Run & Test'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-white/10">
          <label htmlFor="luma-code-editor" className="sr-only">
            Interactive code editor
          </label>
          <textarea
            id="luma-code-editor"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            rows={10}
            className="w-full h-full min-h-[220px] bg-[#081710] text-emerald-100 font-mono text-xs leading-relaxed p-4 focus:outline-none resize-y"
          />
        </div>

        <div className="lg:col-span-5 p-4 space-y-3 bg-[#0c2117] text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300/80">
              Sandbox Output &amp; Tests
            </span>
            {output?.testResults?.length > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                  passedCount === output.testResults.length
                    ? 'bg-[#c3f53c] text-[#0f2d1e]'
                    : 'bg-amber-400/20 text-amber-300'
                }`}
              >
                {passedCount}/{output.testResults.length} Passed
              </span>
            )}
          </div>

          {!output ? (
            <p className="text-[11px] text-emerald-200/70">
              Click <strong>Run &amp; Test</strong> to execute safely inside your browser. Zero server execution!
            </p>
          ) : (
            <div className="space-y-3">
              {output.error && (
                <div className="rounded-xl bg-red-950/60 border border-red-700/50 p-2.5 text-[11px] font-mono text-red-200">
                  {output.error}
                </div>
              )}

              {output.logs?.length > 0 && (
                <div className="rounded-xl bg-black/40 border border-white/10 p-2.5 font-mono text-[11px] text-emerald-100 space-y-1 max-h-28 overflow-y-auto">
                  {output.logs.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}

              {output.testResults?.length > 0 && (
                <div className="space-y-1.5">
                  {output.testResults.map((t, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 text-[11px] ${
                        t.passed
                          ? 'bg-emerald-950/60 border-emerald-700/50 text-emerald-100'
                          : 'bg-red-950/50 border-red-700/40 text-red-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{t.label}</div>
                        <div className="text-[10px] opacity-80 font-mono">
                          Expected: {t.expected} · Got: {t.actual}
                        </div>
                      </div>
                      <span className="shrink-0 font-extrabold inline-flex items-center gap-1">
                        {t.passed ? (
                          <>
                            <CheckIcon className="w-3.5 h-3.5 text-[#c3f53c]" />
                            PASS
                          </>
                        ) : (
                          'FAIL'
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
