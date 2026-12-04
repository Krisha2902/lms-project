import axios from 'axios';

const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
    headers: {
        'Content-Type': 'application/json',
    },
});

// Attach JWT token from localStorage to every outgoing request
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem('luma_token');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(error)
);

// Handle expired/invalid tokens globally
api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response && error.response.status === 401) {
            const requestUrl = error.config?.url || '';
            // Do not wipe token if user simply entered wrong credentials on login/register
            if (!requestUrl.includes('/auth/login') && !requestUrl.includes('/auth/register')) {
                localStorage.removeItem('luma_token');
                localStorage.removeItem('luma_user');
            }
        }
        return Promise.reject(error);
    }
);

export default api;
