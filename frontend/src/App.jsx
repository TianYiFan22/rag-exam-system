import React, { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Spin } from 'antd'
import { AuthProvider, useAuth } from './context/AuthContext'
import { CourseProvider } from './context/CourseContext'
import AppLayout from './components/AppLayout'
import Login from './pages/Login'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Knowledge = lazy(() => import('./pages/Knowledge'))
const Generate = lazy(() => import('./pages/Generate'))
const QuestionBank = lazy(() => import('./pages/QuestionBank'))
const Papers = lazy(() => import('./pages/Papers'))
const PaperDetail = lazy(() => import('./pages/PaperDetail'))
const Exams = lazy(() => import('./pages/Exams'))
const ExamDetail = lazy(() => import('./pages/ExamDetail'))
const Statistics = lazy(() => import('./pages/Statistics'))
const StudentExams = lazy(() => import('./pages/StudentExams'))
const TakeExam = lazy(() => import('./pages/TakeExam'))
const Result = lazy(() => import('./pages/Result'))

function FullPageSpin() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
      <Spin size="large" />
    </div>
  )
}

function Protected({ children }) {
  const { user, ready } = useAuth()
  if (!ready) return <FullPageSpin />
  if (!user) return <Navigate to="/login" replace />
  return children
}

function TeacherOnly({ children }) {
  const { user } = useAuth()
  if (user?.role !== 'teacher') return <Navigate to="/" replace />
  return children
}

function StudentOnly({ children }) {
  const { user } = useAuth()
  if (user?.role !== 'student') return <Navigate to="/" replace />
  return children
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CourseProvider>
          <Suspense fallback={<FullPageSpin />}>
            <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              element={
                <Protected>
                  <AppLayout />
                </Protected>
              }
            >
              <Route index element={<Dashboard />} />
              <Route
                path="knowledge"
                element={
                  <TeacherOnly>
                    <Knowledge />
                  </TeacherOnly>
                }
              />
              <Route
                path="generate"
                element={
                  <TeacherOnly>
                    <Generate />
                  </TeacherOnly>
                }
              />
              <Route
                path="questions"
                element={
                  <TeacherOnly>
                    <QuestionBank />
                  </TeacherOnly>
                }
              />
              <Route
                path="papers"
                element={
                  <TeacherOnly>
                    <Papers />
                  </TeacherOnly>
                }
              />
              <Route
                path="papers/:paperId"
                element={
                  <TeacherOnly>
                    <PaperDetail />
                  </TeacherOnly>
                }
              />
              <Route
                path="exams"
                element={
                  <TeacherOnly>
                    <Exams />
                  </TeacherOnly>
                }
              />
              <Route
                path="exams/:examId"
                element={
                  <TeacherOnly>
                    <ExamDetail />
                  </TeacherOnly>
                }
              />
              <Route
                path="stats"
                element={
                  <TeacherOnly>
                    <Statistics />
                  </TeacherOnly>
                }
              />
              <Route
                path="student/exams"
                element={
                  <StudentOnly>
                    <StudentExams />
                  </StudentOnly>
                }
              />
            </Route>
            <Route
              path="student/exams/:examId/take"
              element={
                <Protected>
                  <StudentOnly>
                    <TakeExam />
                  </StudentOnly>
                </Protected>
              }
            />
            <Route
              path="student/result/:attemptId"
              element={
                <Protected>
                  <StudentOnly>
                    <Result />
                  </StudentOnly>
                </Protected>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </CourseProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
