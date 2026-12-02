import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('scms_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const responseCode = error.response?.data?.code;

    if (
      error.response?.status === 503 &&
      responseCode === 'SETUP_REQUIRED' &&
      !window.location.pathname.startsWith('/setup') &&
      !originalRequest?.url?.includes('/setup/')
    ) {
      window.location.href = '/setup';
      return Promise.reject(error);
    }

    if (
      error.response?.status === 401 &&
      !originalRequest?._retry &&
      !originalRequest?.url?.includes('/auth/login') &&
      !originalRequest?.url?.includes('/auth/refresh') &&
      !originalRequest?.url?.includes('/setup/')
    ) {
      originalRequest._retry = true;
      const refreshToken = localStorage.getItem('scms_refresh_token');
      if (refreshToken) {
        try {
          const res = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken });
          const { accessToken, refreshToken: newRefresh } = res.data.data;
          localStorage.setItem('scms_access_token', accessToken);
          localStorage.setItem('scms_refresh_token', newRefresh);
          originalRequest.headers.Authorization = `Bearer ${accessToken}`;
          return api(originalRequest);
        } catch {
          localStorage.removeItem('scms_access_token');
          localStorage.removeItem('scms_refresh_token');
          if (
            !window.location.pathname.startsWith('/track-job') &&
            !window.location.pathname.startsWith('/login') &&
            !window.location.pathname.startsWith('/setup')
          ) {
            window.location.href = '/login';
          }
        }
      }
    }
    return Promise.reject(error);
  }
);
