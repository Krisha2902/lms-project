const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendError } = require('../utils/apiResponse');

// Middleware to verify JWT token and attach user to req
const protect = async (req, res, next) => {
    try {
        let token;

        if (
            req.headers.authorization &&
            req.headers.authorization.startsWith('Bearer')
        ) {
            token = req.headers.authorization.split(' ')[1];
        }

        if (!token) {
            return sendError(res, 401, 'Not authorized, no token provided');
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const currentUser = await User.findById(decoded.id);

        if (!currentUser || !currentUser.isActive) {
            return sendError(res, 401, 'User belonging to this token no longer exists or is inactive');
        }

        req.user = currentUser;
        next();
    } catch (error) {
        return sendError(res, 401, 'Invalid or expired token', error.message);
    }
};

// Middleware to restrict access based on user role (RBAC)
const restrictTo = (...roles) => {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return sendError(
                res,
                403,
                'You do not have permission to perform this action'
            );
        }
        next();
    };
};

module.exports = {
    protect,
    restrictTo
};
