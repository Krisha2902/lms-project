import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import InstructorDashboardPage from './pages/InstructorDashboardPage';
import CourseCreatorPage from './pages/CourseCreatorPage';
import CourseCurriculumPage from './pages/CourseCurriculumPage';
import InstructorAnalyticsPage from './pages/InstructorAnalyticsPage';
import StudentDashboardPage from './pages/StudentDashboardPage';
import ClassroomPage from './pages/ClassroomPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />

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
                <ClassroomPage />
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
      </BrowserRouter>
    </AuthProvider>
  );
}
