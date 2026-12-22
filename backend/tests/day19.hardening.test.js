/**
 * Axlero LMS - Day 19 Global Exception Handling, Sanitization & Rate Limiting Suite
 * Verifies:
 * 1. Global error handler cleanly normalizes CastError, ValidationError, E11000 duplicate keys, JWT errors, and JSON syntax errors
 * 2. XSS & NoSQL operator injection payloads are sanitized cleanly on incoming requests
 * 3. Malformed ObjectIds across routes return clean 400 JSON without crashing the server
 * 4. Rate limiter returns 429 Too Many Requests with X-RateLimit-* headers after threshold
 * 5. Protective HTTP security headers present on responses
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_day19_suite';
process.env.NODE_ENV = 'test';

const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const express = require('express');
const User = require('../models/User');
const app = require('../app');
const { globalErrorHandler } = require('../middleware/errorHandler');
const { sanitizeValue, createRateLimiter } = require('../middleware/security');

const STUDENT_ID = new mongoose.Types.ObjectId('674500000000000000000701');
const studentToken = jwt.sign({ id: STUDENT_ID.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

User.findById = (id) => {
    const user =
        id.toString() === STUDENT_ID.toString()
            ? { _id: STUDENT_ID, name: 'Hardening Tester', role: 'student', isActive: true }
            : null;
    return {
        select() {
            return this;
        },
        lean: async () => user,
        then: (resolve, reject) => Promise.resolve(user).then(resolve, reject)
    };
};

function invokeExpress(targetApp, method, url, body = null, headers = {}) {
    return new Promise((resolve) => {
        const req = new http.IncomingMessage();
        req.method = method;
        req.url = url;
        req.ip = '10.0.0.42';
        req.headers = { 'content-type': 'application/json', ...headers };
        if (body !== null) req.body = body;

        let statusCode = 200;
        const resHeaders = {};
        const res = {
            headersSent: false,
            setHeader(name, val) {
                resHeaders[String(name).toLowerCase()] = val;
            },
            getHeader(name) {
                return resHeaders[String(name).toLowerCase()];
            },
            status(code) {
                statusCode = code;
                return this;
            },
            json(data) {
                this.headersSent = true;
                resolve({ status: statusCode, headers: resHeaders, body: data });
            },
            send(data) {
                this.headersSent = true;
                resolve({ status: statusCode, headers: resHeaders, body: data });
            },
            end() {
                this.headersSent = true;
                resolve({ status: statusCode, headers: resHeaders, body: null });
            }
        };

        targetApp.handle(req, res);
    });
}

function runMockErrorMiddleware(err) {
    let statusCode = 200;
    let jsonBody = null;
    const req = { originalUrl: '/api/mock' };
    const res = {
        headersSent: false,
        status(code) {
            statusCode = code;
            return this;
        },
        json(data) {
            jsonBody = data;
            return this;
        }
    };
    globalErrorHandler(err, req, res, () => {});
    return { status: statusCode, body: jsonBody };
}

async function runDay19Tests() {
    console.log('=================================================================');
    console.log('   AXLERO LMS - DAY 19 GLOBAL ERROR HANDLING & HARDENING SUITE   ');
    console.log('=================================================================\n');

    const results = [];
    const check = (name, passed, detail = '') => {
        results.push({ name, passed, detail });
        console.log(`  ${passed ? 'PASS' : 'FAIL'}: [${name}] ${detail}`);
    };

    // H1: Security Headers & X-RateLimit headers on live app requests
    const health = await invokeExpress(app, 'GET', '/api/unknown-malformed-route');
    check(
        'H1: Security headers & clean 404 JSON on unmatched routes',
        health.status === 404 &&
            health.headers['x-content-type-options'] === 'nosniff' &&
            health.headers['x-frame-options'] === 'SAMEORIGIN' &&
            Boolean(health.headers['x-ratelimit-limit']),
        `Status: ${health.status} | RateLimit: ${health.headers['x-ratelimit-limit']}`
    );

    // H2: Malformed ObjectIds across routes return clean 400 (never 500 or crash)
    const auth = { authorization: `Bearer ${studentToken}` };
    const badProgress = await invokeExpress(
        app,
        'POST',
        '/api/progress/complete-lesson',
        { courseId: 'not-a-valid-objectid!!', lessonId: 'les_1' },
        auth
    );
    const badCert = await invokeExpress(app, 'GET', '/api/certificates/course/bad_id_999', null, auth);
    const badQuiz = await invokeExpress(
        app,
        'POST',
        '/api/quizzes/bad_id_999/lessons/les_1/submit',
        { answers: [{ questionId: 'q1', selectedOptionIndex: 0 }] },
        auth
    );
    check(
        'H2: Malformed IDs return clean 400 JSON across Progress, Quiz & Certificate routes',
        badProgress.status === 400 && badCert.status === 400 && badQuiz.status === 400,
        `Statuses: ${badProgress.status}, ${badCert.status}, ${badQuiz.status}`
    );

    // H3: Input Sanitization strips XSS <script>, inline event handlers, and MongoDB $ operators
    const dirtyPayload = {
        title: '<script>alert("xss")</script>Clean Course',
        notes: '<img src="x" onerror="stealCookies()">Safe Text',
        link: 'javascript:alert(1)',
        $where: 'malicious()',
        nested: { $gt: '', validKey: 'kept' }
    };
    const cleaned = sanitizeValue(dirtyPayload);
    check(
        'H3: Input sanitizer neutralizes XSS vectors & NoSQL $ operators cleanly',
        cleaned.title === 'Clean Course' &&
            !cleaned.notes.includes('onerror') &&
            !cleaned.link.includes('javascript:') &&
            cleaned.$where === undefined &&
            cleaned.nested.$gt === undefined &&
            cleaned.nested.validKey === 'kept',
        `CleanedTitle: "${cleaned.title}"`
    );

    // H4: Global Error Handler cleanly translates CastError, ValidationError, E11000, JWT & JSON errors
    const castRes = runMockErrorMiddleware(Object.assign(new Error('Cast failed'), { name: 'CastError', path: 'courseId', value: 'abc' }));
    const valRes = runMockErrorMiddleware(
        Object.assign(new Error('Validation failed'), {
            name: 'ValidationError',
            errors: { title: { message: 'Course title is required' } }
        })
    );
    const dupRes = runMockErrorMiddleware(
        Object.assign(new Error('E11000'), { code: 11000, keyValue: { email: 'dup@luma.edu' } })
    );
    const jwtExpRes = runMockErrorMiddleware(
        Object.assign(new Error('jwt expired'), { name: 'TokenExpiredError' })
    );
    const jsonSyntaxErr = new SyntaxError('Unexpected token');
    jsonSyntaxErr.status = 400;
    jsonSyntaxErr.body = '{bad';
    const syntaxRes = runMockErrorMiddleware(jsonSyntaxErr);

    check(
        'H4: Global Error Handler normalizes CastError (400), ValidationError (400), E11000 (409), TokenExpired (401), JSON (400)',
        castRes.status === 400 &&
            valRes.status === 400 &&
            dupRes.status === 409 &&
            jwtExpRes.status === 401 &&
            syntaxRes.status === 400,
        `Codes: ${castRes.status}, ${valRes.status}, ${dupRes.status}, ${jwtExpRes.status}, ${syntaxRes.status}`
    );

    // H5: Rate Limiter triggers 429 after maxRequests exceeded
    const testRouterApp = express();
    testRouterApp.use(express.json());
    testRouterApp.use(
        '/limited',
        createRateLimiter({ windowMs: 60 * 1000, maxRequests: 2, keyPrefix: 'test-burst' }),
        (req, res) => res.json({ ok: true })
    );
    const r1 = await invokeExpress(testRouterApp, 'GET', '/limited');
    const r2 = await invokeExpress(testRouterApp, 'GET', '/limited');
    const r3 = await invokeExpress(testRouterApp, 'GET', '/limited');
    check(
        'H5: Rate limiter allows within limit (200, 200) and blocks burst request (429)',
        r1.status === 200 &&
            r2.status === 200 &&
            r3.status === 429 &&
            Boolean(r3.headers['retry-after']),
        `Statuses: ${r1.status}, ${r2.status}, ${r3.status}`
    );

    const failed = results.filter((r) => !r.passed).length;
    console.log('\n-----------------------------------------------------------------');
    console.log(` RESULTS: ${results.length - failed}/${results.length} Tests Passed`);
    console.log('=================================================================');
    process.exit(failed > 0 ? 1 : 0);
}

runDay19Tests().catch((err) => {
    console.error('Fatal Day 19 suite error:', err);
    process.exit(1);
});
