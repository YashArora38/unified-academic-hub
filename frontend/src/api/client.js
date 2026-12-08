import axios from 'axios'

/**
 * Hardened API client:
 * - Strictly relies on HttpOnly, Secure, SameSite=Strict cookies via `withCredentials: true`.
 * - NEVER reads or writes JWT access/refresh tokens in localStorage or sessionStorage.
 */
const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
})

let refreshPromise = null
let onUnauthorizedCallback = null

export function registerUnauthorizedHandler(handler) {
  onUnauthorizedCallback = handler
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config
    const status = error.response?.status

    const isAuthEndpoint = originalRequest?.url?.startsWith('/auth/') && originalRequest.url !== '/auth/me'

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true
      try {
        if (!refreshPromise) {
          refreshPromise = apiClient.post('/auth/refresh').finally(() => {
            refreshPromise = null
          })
        }
        await refreshPromise
        return apiClient(originalRequest)
      } catch (refreshError) {
        if (onUnauthorizedCallback) {
          onUnauthorizedCallback()
        }
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  }
)

export default apiClient
