import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeProvider';
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import HomePage from './pages/HomePage';
import CatalogPage from './pages/CatalogPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import InstructorDashboardPage from './pages/InstructorDashboardPage';
import CourseCreatorPage from './pages/CourseCreatorPage';
import CourseCurriculumPage from './pages/CourseCurriculumPage';
import InstructorAnalyticsPage from './pages/InstructorAnalyticsPage';
import StudentDashboardPage from './pages/StudentDashboardPage';
import ClassroomPage from './pages/ClassroomPage';
import CertificateVerifyPage from './pages/CertificateVerifyPage';

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <ErrorBoundary
            fallbackTitle="Application Recovery"
            fallbackMessage="An unexpected UI error occurred. Click Try Again or return to your dashboard."
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/courses" element={<CatalogPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/verify-certificate" element={<CertificateVerifyPage />} />
              <Route path="/verify-certificate/:certificateId" element={<CertificateVerifyPage />} />

            {/* Protected Student Learning Environment Routes */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={['student', 'instructor', 'admin']}>
                  <StudentDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/learn/:courseId"
              element={
                <ProtectedRoute allowedRoles={['student', 'instructor', 'admin']}>
                  <ErrorBoundary
                    fallbackTitle="Classroom Workspace Error"
                    fallbackMessage="The classroom encountered an unexpected issue. Click Try Again to reload your session."
                  >
                    <ClassroomPage />
                  </ErrorBoundary>
                </ProtectedRoute>
              }
            />

          {/* Protected Instructor Portal Routes */}
          <Route
            path="/instructor"
            element={
              <ProtectedRoute allowedRoles={['instructor', 'admin']}>
                <InstructorDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/instructor/create"
            element={
              <ProtectedRoute allowedRoles={['instructor', 'admin']}>
                <CourseCreatorPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/instructor/courses/:courseId/curriculum"
            element={
              <ProtectedRoute allowedRoles={['instructor', 'admin']}>
                <CourseCurriculumPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/instructor/analytics"
            element={
              <ProtectedRoute allowedRoles={['instructor', 'admin']}>
                <InstructorAnalyticsPage />
              </ProtectedRoute>
            }
          />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ErrorBoundary>
      </BrowserRouter>
    </AuthProvider>
    </ThemeProvider>
  );
}
