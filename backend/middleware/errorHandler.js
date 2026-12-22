const { sendError } = require('../utils/apiResponse');

/**
 * 404 Not Found middleware for unmatched API routes.
 */
const notFoundHandler = (req, res) => {
    return sendError(res, 404, `Route not found: ${req.originalUrl}`);
};

/**
 * Global Exception Catching Middleware:
 * Normalizes Mongoose CastError, ValidationError, MongoDB 11000 duplicate keys,
 * malformed JSON bodies, payload limits, and JWT auth errors into clean JSON responses.
 */
const globalErrorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    let statusCode = err.statusCode || 500;
    let message = err.message || 'Internal Server Error';

    // 1. Malformed JSON syntax error from express.json()
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        statusCode = 400;
        message = 'Invalid JSON payload in request body';
    }
    // 2. Payload size exceeded
    else if (err.type === 'entity.too.large') {
        statusCode = 413;
        message = 'Request payload exceeds maximum allowed size';
    }
    // 3. Mongoose CastError (malformed ObjectId or wrong field type)
    else if (err.name === 'CastError') {
        statusCode = 400;
        message = `Invalid ${err.path || 'identifier'} format`;
    }
    // 4. Mongoose Schema ValidationError
    else if (err.name === 'ValidationError' && err.errors) {
        statusCode = 400;
        const details = Object.values(err.errors)
            .map((val) => val.message)
            .filter(Boolean);
        message = details.length > 0 ? details.join('; ') : 'Validation failed';
    }
    // 5. MongoDB Duplicate Key Error (E11000)
    else if (err.code === 11000 || err.cause?.code === 11000) {
        statusCode = 409;
        const keySource = err.keyValue || err.cause?.keyValue || {};
        const duplicateFields = Object.keys(keySource);
        message =
            duplicateFields.length > 0
                ? `Duplicate value for ${duplicateFields.join(', ')}. Record already exists.`
                : 'Duplicate resource conflict';
    }
    // 6. JWT Invalid / Expired Tokens
    else if (err.name === 'JsonWebTokenError') {
        statusCode = 401;
        message = 'Invalid authentication token';
    } else if (err.name === 'TokenExpiredError') {
        statusCode = 401;
        message = 'Authentication token has expired';
    }

    if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
        console.error('Unhandled Error:', err);
    }

    return sendError(res, statusCode, message, err);
};

module.exports = {
    notFoundHandler,
    globalErrorHandler
};
