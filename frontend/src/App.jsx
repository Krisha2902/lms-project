import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import InstructorDashboardPage from './pages/InstructorDashboardPage';
import InstructorPlaceholderPage from './pages/InstructorPlaceholderPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />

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
                <InstructorPlaceholderPage
                  title="Course Meta Builder"
                  subtitle="Multi-step course creation wizard and curriculum authoring."
                  breadcrumb="Create Course"
                  dayTag="UPCOMING · DAY 6"
                  description="The Step 1 Course Meta Wizard (Title, Category, Difficulty, Pricing, Thumbnail preview) and Nested Chapter/Lesson Curriculum Builder will be implemented in Day 6–8."
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/instructor/analytics"
            element={
              <ProtectedRoute allowedRoles={['instructor', 'admin']}>
                <InstructorPlaceholderPage
                  title="Instructor Analytics"
                  subtitle="Track student enrollment growth and module completion rates."
                  breadcrumb="Analytics"
                  dayTag="UPCOMING · DAY 9"
                  description="Per-course enrollment breakdowns, lesson completion rates, and drop-off distribution charts will be implemented in Day 9."
                />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
