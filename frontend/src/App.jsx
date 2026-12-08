import { MotionConfig } from 'framer-motion'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AccessibilityProvider, useAccessibility } from './context/AccessibilityContext'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/layout/ProtectedRoute'
import FloatingAccessibilityMenu from './components/accessibility/FloatingAccessibilityMenu'
import LoginPage from './pages/LoginPage'
import TeacherDashboardPage from './pages/TeacherDashboardPage'

function AppShell() {
  const { prefersReducedMotion } = useAccessibility()

  return (
    <MotionConfig reducedMotion={prefersReducedMotion ? 'always' : 'user'}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <TeacherDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          <FloatingAccessibilityMenu />
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  )
}

export default function App() {
  return (
    <AccessibilityProvider>
      <AppShell />
    </AccessibilityProvider>
  )
}
