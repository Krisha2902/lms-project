require('dotenv').config();

const app = require('./app');
const connectDB = require('./config/db');

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    try {
        await connectDB();

        const server = app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });

        process.on('unhandledRejection', (reason) => {
            console.error('Unhandled Promise Rejection:', reason?.message || reason);
        });

        process.on('uncaughtException', (err) => {
            console.error('Uncaught Exception:', err?.message || err);
            server.close(() => process.exit(1));
        });
    } catch (err) {
        console.error('Failed to start server:', err?.message || err);
        process.exit(1);
    }
};

startServer();