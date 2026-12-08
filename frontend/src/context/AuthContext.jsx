import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import apiClient, { registerUnauthorizedHandler } from '../api/client'

const AuthContext = createContext(null)

/**
 * AuthProvider stores ONLY non-sensitive authenticated profile metadata in React memory.
 * JWT access and refresh tokens remain exclusively inside HttpOnly cookies managed by the backend.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const refreshSessionProfile = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/auth/me')
      setUser(data)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setUser(null)
    })
    refreshSessionProfile()
  }, [refreshSessionProfile])

  const login = async (email, password, teacherId = '') => {
    const { data } = await apiClient.post('/auth/login', {
      email,
      password,
      teacher_id: teacherId,
    })
    setUser(data.user)
    return data.user
  }

  const register = async (formPayload) => {
    const { data } = await apiClient.post('/auth/register', formPayload)
    return data
  }

  const verifyEmailOtp = async (email, otp) => {
    const { data } = await apiClient.post('/auth/verify-email', { email, otp })
    setUser(data.user)
    return data.user
  }

  const resendEmailOtp = async (email) => {
    const { data } = await apiClient.post('/auth/resend-otp', { email })
    return data
  }

  const logout = async () => {
    try {
      await apiClient.post('/auth/logout')
    } finally {
      setUser(null)
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        verifyEmailOtp,
        resendEmailOtp,
        logout,
        refreshSessionProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
