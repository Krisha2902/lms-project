import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import NotificationBell from './NotificationBell';
import ThemeToggle from './ThemeToggle';
import {
  SparkleIcon,
  BookIcon,
  LayersIcon,
  TrendingUpIcon,
  ArrowRightIcon,
  MenuIcon,
  XIcon
} from './Icons';

export default function InstructorLayout({
  title = 'Courses',
  subtitle = 'Manage your published courses, drafts, and student reach.',
  breadcrumb = 'Courses',
  headerAction = null,
  children
}) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const initials = user?.name
    ? user.name
        .trim()
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'IN';

  const navItems = [
    {
      label: 'My Courses',
      to: '/instructor',
      icon: BookIcon,
      active: location.pathname === '/instructor'
    },
    {
      label: 'Course Builder',
      to: '/instructor/create',
      icon: LayersIcon,
      active: location.pathname.startsWith('/instructor/create')
    },
    {
      label: 'Analytics',
      to: '/instructor/analytics',
      icon: TrendingUpIcon,
      active: location.pathname.startsWith('/instructor/analytics')
    }
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#fafcf9] text-[#0f2317] flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Left Sidebar (Luma Deep Forest Green) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-68 bg-[#0f2d1e] text-white flex flex-col justify-between p-5 transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          {/* Brand Logo */}
          <div className="flex items-center justify-between px-2 pt-1 pb-7 border-b border-white/10">
            <Link to="/" className="flex items-center gap-2.5 group">
              <div className="w-8 h-8 rounded-xl bg-[#c3f53c] flex items-center justify-center text-[#0f2d1e] shadow-sm transition-transform group-hover:scale-105">
                <SparkleIcon className="w-4 h-4 fill-[#0f2d1e]" />
              </div>
              <div>
                <span className="text-xl font-bold tracking-tight text-white block leading-none">
                  luma<span className="text-[#c3f53c]">.</span>
                </span>
                <span className="text-[9px] font-bold tracking-widest text-[#c3f53c] uppercase">
                  Instructor Studio
                </span>
              </div>
            </Link>

            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
              aria-label="Close sidebar"
            >
              <XIcon className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <div className="mt-6">
            <span className="px-3 text-[10px] font-bold tracking-widest text-emerald-300/60 uppercase block mb-2.5">
              Workspace
            </span>
            <nav className="space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all ${
                      item.active
                        ? 'bg-[#c3f53c] text-[#0f2d1e] shadow-sm'
                        : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          item.active
                            ? 'bg-[#0f2d1e]/15 text-[#0f2d1e]'
                            : 'bg-white/10 text-emerald-200'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Back to Student Home */}
          <div className="mt-8 pt-6 border-t border-white/10">
            <Link
              to="/"
              className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-emerald-200/80 hover:bg-white/10 hover:text-white transition-all"
            >
              <span>View Public Homepage</span>
              <ArrowRightIcon className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Instructor Profile Footer */}
        <div className="pt-4 border-t border-white/10">
          <div className="flex items-center gap-3 px-2 mb-3">
            <div className="w-9 h-9 rounded-full bg-[#c3f53c] text-[#0f2d1e] font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{user?.name || 'Instructor'}</p>
              <p className="text-[11px] text-emerald-200/70 truncate">{user?.email}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white/90 transition-colors cursor-pointer"
          >
            Log out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Context Header */}
        <header className="sticky top-0 z-30 bg-[#fafcf9]/90 backdrop-blur-md border-b border-[#edf2ea] px-6 lg:px-10 py-4">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-xl text-[#0f2d1e] hover:bg-gray-100"
                aria-label="Open sidebar"
              >
                <MenuIcon className="w-5 h-5" />
              </button>
              <div>
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#55695b] mb-0.5">
                  <span>Instructor Portal</span>
                  <span>/</span>
                  <span className="text-[#164e33]">{breadcrumb}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0f2317]">
                  {title}
                </h1>
                {subtitle && <p className="text-xs sm:text-sm text-[#55695b] mt-0.5">{subtitle}</p>}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <ThemeToggle />
              <NotificationBell />
              {headerAction && <div>{headerAction}</div>}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-6 lg:px-10 py-8">
          <div className="max-w-6xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
