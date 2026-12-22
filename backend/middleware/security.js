const { sendError } = require('../utils/apiResponse');

/**
 * Strip dangerous script tags, inline event handlers, javascript: URIs,
 * and MongoDB operator keys ($) recursively without breaking safe URLs/Markdown.
 */
function sanitizeString(value) {
    if (typeof value !== 'string') return value;

    return value
        .replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, '')
        .replace(/<\/?(?:script|iframe|object|embed)\b[^>]*>/gi, '')
        .replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/javascript\s*:/gi, '');
}

function sanitizeValue(input) {
    if (typeof input === 'string') {
        return sanitizeString(input);
    }

    if (Array.isArray(input)) {
        return input.map((item) => sanitizeValue(item));
    }

    if (input && typeof input === 'object') {
        const sanitizedObj = {};
        for (const [key, val] of Object.entries(input)) {
            // Neutralize MongoDB operator injection keys ($gt, $where, etc.) & prototype pollution
            if (
                key.startsWith('$') ||
                key === '__proto__' ||
                key === 'constructor' ||
                key === 'prototype'
            ) {
                continue;
            }
            sanitizedObj[key] = sanitizeValue(val);
        }
        return sanitizedObj;
    }

    return input;
}

/**
 * Express 5-safe middleware adding protective HTTP headers & sanitizing body/params.
 */
const securityHeaders = (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
};

const sanitizeRequest = (req, res, next) => {
    if (req.body && typeof req.body === 'object') {
        req.body = sanitizeValue(req.body);
    }
    if (req.params && typeof req.params === 'object') {
        for (const key of Object.keys(req.params)) {
            if (typeof req.params[key] === 'string') {
                req.params[key] = sanitizeString(req.params[key]);
            }
        }
    }
    next();
};

/**
 * Lightweight zero-dependency sliding-window rate limiter safe for Express 5 & Windows offline environments.
 */
function createRateLimiter({
    windowMs = 15 * 60 * 1000,
    maxRequests = 300,
    keyPrefix = 'api',
    message = 'Too many requests. Please slow down and try again shortly.'
} = {}) {
    const clients = new Map();

    // Periodic cleanup of expired windows (unref prevents holding Node event loop open in tests)
    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of clients.entries()) {
            if (entry.resetAt <= now) {
                clients.delete(key);
            }
        }
    }, Math.max(60 * 1000, windowMs));
    if (typeof cleanupTimer.unref === 'function') {
        cleanupTimer.unref();
    }

    return (req, res, next) => {
        let clientIp = req.headers?.['x-forwarded-for'] || 'local';
        if (req.socket && req.socket.remoteAddress) {
            clientIp = req.ip || req.socket.remoteAddress;
        } else if (Object.prototype.hasOwnProperty.call(req, 'ip') && req.ip) {
            clientIp = req.ip;
        }
        const key = `${keyPrefix}:${clientIp}`;
        const now = Date.now();

        let entry = clients.get(key);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
        }

        entry.count += 1;
        clients.set(key, entry);

        const remaining = Math.max(0, maxRequests - entry.count);
        res.setHeader('X-RateLimit-Limit', String(maxRequests));
        res.setHeader('X-RateLimit-Remaining', String(remaining));
        res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

        if (entry.count > maxRequests) {
            const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
            res.setHeader('Retry-After', String(retryAfterSec));
            return sendError(res, 429, message);
        }

        next();
    };
}

module.exports = {
    sanitizeString,
    sanitizeValue,
    securityHeaders,
    sanitizeRequest,
    createRateLimiter
};
