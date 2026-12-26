import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import CourseSearchExplorer from '../components/CourseSearchExplorer';
import ThemeToggle from '../components/ThemeToggle';
import { SparkleIcon } from '../components/Icons';

export default function CatalogPage() {
  const { isAuthenticated, user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialCategory = searchParams.get('category') || 'all';

  return (
    <div className="min-h-screen bg-[#fafcf9] text-[#0f2317]">
      <header className="sticky top-0 z-40 bg-[#fafcf9]/90 backdrop-blur-md border-b border-[#edf2ea]">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 h-20 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0f2d1e] flex items-center justify-center text-[#c3f53c]">
              <SparkleIcon className="w-4 h-4 fill-[#c3f53c]" />
            </div>
            <span className="text-[22px] font-bold tracking-tight text-[#0f2d1e]">
              luma.
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            {isAuthenticated ? (
              <Link
                to={user?.role === 'instructor' || user?.role === 'admin' ? '/instructor' : '/dashboard'}
                className="px-4 py-2 rounded-full bg-[#0f2d1e] text-[#c3f53c] text-xs font-bold"
              >
                My Workspace
              </Link>
            ) : (
              <Link
                to="/login"
                className="px-4 py-2 rounded-full bg-[#c3f53c] text-[#0f2d1e] text-xs font-bold"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 lg:px-12 py-10 space-y-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e33] block mb-1">
            Full-Text Course Directory
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0f2317] tracking-tight">
            Explore Published Courses
          </h1>
        </div>

        <CourseSearchExplorer key={initialCategory} initialCategory={initialCategory} />
      </main>
    </div>
  );
}
