import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { useAuth } from './AuthContext'

const CourseContext = createContext(null)

export function CourseProvider({ children }) {
  const { user } = useAuth()
  const [courses, setCourses] = useState([])
  const [courseId, setCourseIdState] = useState(
    () => Number(localStorage.getItem('zj_course_id')) || null,
  )
  const [loading, setLoading] = useState(false)

  const loadCourses = useCallback(async () => {
    if (!user) {
      setCourses([])
      return []
    }
    setLoading(true)
    try {
      const data = await api.courses()
      const items = data.items || []
      setCourses(items)
      setCourseIdState((current) => {
        const exists = items.find((item) => item.id === current)
        if (exists) return current
        const next = items[0]?.id || null
        if (next) localStorage.setItem('zj_course_id', String(next))
        return next
      })
      return items
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    loadCourses()
  }, [loadCourses])

  const setCourseId = useCallback((value) => {
    setCourseIdState(value)
    if (value) localStorage.setItem('zj_course_id', String(value))
  }, [])

  const course = useMemo(
    () => courses.find((item) => item.id === courseId) || null,
    [courses, courseId],
  )

  const value = useMemo(
    () => ({ courses, courseId, course, loading, setCourseId, reloadCourses: loadCourses }),
    [courses, courseId, course, loading, setCourseId, loadCourses],
  )

  return <CourseContext.Provider value={value}>{children}</CourseContext.Provider>
}

export function useCourse() {
  return useContext(CourseContext)
}
