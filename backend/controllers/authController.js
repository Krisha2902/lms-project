const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendSuccess, sendError } = require('../utils/apiResponse');

// Helper to generate JWT token
const signToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, {
        expiresIn: '7d'
    });
};

// Register a new user
const register = async (req, res) => {
    try {
        const { name, email, password, role } = req.body;

        if (!name || !email || !password) {
            return sendError(res, 400, 'Please provide name, email, and password');
        }

        if (password.length < 6) {
            return sendError(res, 400, 'Password must be at least 6 characters long');
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
        if (existingUser) {
            return sendError(res, 409, 'An account with this email already exists');
        }

        // Allow student or instructor role on self-signup (admin cannot be self-assigned)
        const allowedRole = role && ['student', 'instructor'].includes(role) ? role : 'student';

        const user = await User.create({
            name,
            email,
            password,
            role: allowedRole
        });

        const token = signToken(user._id);

        return sendSuccess(res, 201, 'User registered successfully', {
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                avatar: user.avatar
            }
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const firstMsg = Object.values(error.errors)[0]?.message || 'Validation failed';
            return sendError(res, 400, firstMsg, error);
        }
        if (error.code === 11000) {
            return sendError(res, 409, 'An account with this email already exists');
        }
        return sendError(res, 500, error.message || 'Registration failed', error);
    }
};

// Login user
const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return sendError(res, 400, 'Please provide both email and password');
        }

        const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');

        if (!user || !(await user.comparePassword(password))) {
            return sendError(res, 401, 'Invalid email or password');
        }

        if (!user.isActive) {
            return sendError(res, 403, 'Your account has been deactivated');
        }

        const token = signToken(user._id);

        return sendSuccess(res, 200, 'Login successful', {
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                avatar: user.avatar
            }
        });
    } catch (error) {
        return sendError(res, 500, error.message || 'Login failed', error);
    }
};

// Get profile of current logged-in user
const getMe = async (req, res) => {
    try {
        return sendSuccess(res, 200, 'Current user profile retrieved', {
            user: {
                id: req.user._id,
                name: req.user.name,
                email: req.user.email,
                role: req.user.role,
                avatar: req.user.avatar,
                createdAt: req.user.createdAt
            }
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to retrieve profile', error);
    }
};

module.exports = {
    register,
    login,
    getMe
};
