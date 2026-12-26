const zlib = require('zlib');

const MIN_COMPRESS_BYTES = 256;

/**
 * Zero-dependency Gzip / Brotli HTTP compression middleware using Node's native zlib.
 * Automatically skips SSE streams (text/event-stream) and tiny payloads.
 */
function createCompressionMiddleware() {
    return (req, res, next) => {
        if (req.method === 'HEAD') return next();

        const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
        let encoding = null;
        if (acceptEncoding.includes('br')) {
            encoding = 'br';
        } else if (acceptEncoding.includes('gzip')) {
            encoding = 'gzip';
        }

        if (!encoding) return next();

        const originalJson = res.json.bind(res);
        res.json = (body) => {
            const contentType = String(res.getHeader('Content-Type') || '');
            if (
                contentType.includes('text/event-stream') ||
                res.getHeader('Content-Encoding')
            ) {
                return originalJson(body);
            }

            const jsonStr = JSON.stringify(body);
            const rawBuffer = Buffer.from(jsonStr, 'utf8');
            if (rawBuffer.length < MIN_COMPRESS_BYTES) {
                return originalJson(body);
            }

            try {
                const compressed =
                    encoding === 'br'
                        ? zlib.brotliCompressSync(rawBuffer, {
                              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
                          })
                        : zlib.gzipSync(rawBuffer);

                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.setHeader('Content-Encoding', encoding);
                res.setHeader('Vary', 'Accept-Encoding');
                res.setHeader('Content-Length', String(compressed.length));
                return res.send(compressed);
            } catch {
                return originalJson(body);
            }
        };

        return next();
    };
}

module.exports = {
    createCompressionMiddleware
};
