import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('zj_token') || '')
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('zj_user') || 'null')
    } catch {
      return null
    }
  })
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let mounted = true
    if (!token) {
      setReady(true)
      return () => {
        mounted = false
      }
    }
    api
      .me()
      .then((data) => {
        if (mounted) {
          setUser(data)
          localStorage.setItem('zj_user', JSON.stringify(data))
        }
      })
      .catch(() => {
        if (mounted) {
          setToken('')
          setUser(null)
          localStorage.removeItem('zj_token')
          localStorage.removeItem('zj_user')
        }
      })
      .finally(() => {
        if (mounted) setReady(true)
      })
    return () => {
      mounted = false
    }
  }, [token])

  const login = useCallback(async (username, password) => {
    const data = await api.login({ username, password })
    localStorage.setItem('zj_token', data.token)
    localStorage.setItem('zj_user', JSON.stringify(data.user))
    setToken(data.token)
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('zj_token')
    localStorage.removeItem('zj_user')
    setToken('')
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({
      token,
      user,
      ready,
      isTeacher: user?.role === 'teacher',
      isStudent: user?.role === 'student',
      login,
      logout,
    }),
    [token, user, ready, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
