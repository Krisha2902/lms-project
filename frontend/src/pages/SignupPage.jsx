import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { SparkleIcon, ArrowRightIcon, CheckIcon } from '../components/Icons';

export default function SignupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState(() => searchParams.get('email') || '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('student');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!name.trim() || !email.trim() || !password) {
      setError('Please fill in all required fields.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const createdUser = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        role
      });
      if (createdUser?.role === 'instructor' || createdUser?.role === 'admin') {
        navigate('/instructor');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        'Could not create account. Please try again.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fafcf9] bg-subtle-grid hero-glow flex flex-col justify-between text-[#0f2317]">
      {/* Minimal Header */}
      <header className="w-full px-6 lg:px-12 h-20 flex items-center justify-between max-w-7xl mx-auto">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="w-8 h-8 rounded-xl bg-[#0f2d1e] flex items-center justify-center text-[#c3f53c] shadow-sm transition-transform group-hover:scale-105">
            <SparkleIcon className="w-4 h-4 fill-[#c3f53c]" />
          </div>
          <span className="text-[22px] font-bold tracking-tight text-[#0f2d1e] font-sans">
            luma<span>.</span>
          </span>
        </Link>

        <Link
          to="/login"
          className="text-sm font-medium text-[#354d3e] hover:text-[#0f2d1e] transition-colors"
        >
          Already have an account?{' '}
          <span className="font-bold text-[#0f2d1e] underline underline-offset-4">Log in</span>
        </Link>
      </header>

      {/* Main Auth Card */}
      <main className="flex-1 flex items-center justify-center px-6 py-8">
        <div className="w-full max-w-md bg-white rounded-3xl p-8 sm:p-10 shadow-2xl shadow-emerald-950/8 border border-[#e8efe6]">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f4faee] border border-[#e2e8e0] mb-5">
            <SparkleIcon className="w-3 h-3 fill-[#164e33]" />
            <span className="text-[10px] font-bold tracking-wider text-[#164e33] uppercase">
              START YOUR JOURNEY
            </span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-[#0f2317] mb-2">
            Join{' '}
            <span className="font-editorial text-[#164e33] font-normal text-4xl">luma.</span>{' '}
            today
          </h1>
          <p className="text-sm text-[#55695b] mb-6">
            Create your account to enroll in courses, track progress, and earn certificates.
          </p>

          {error && (
            <div className="mb-5 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Role Selector */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#354d3e] mb-2">
                I want to join as
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRole('student')}
                  className={`py-2.5 px-4 rounded-2xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    role === 'student'
                      ? 'bg-[#c3f53c] border-[#0f2d1e] text-[#0f2d1e] shadow-xs'
                      : 'bg-[#fbfcfb] border-[#dce4d9] text-[#55695b] hover:border-[#0f2d1e]/40'
                  }`}
                >
                  Student
                </button>
                <button
                  type="button"
                  onClick={() => setRole('instructor')}
                  className={`py-2.5 px-4 rounded-2xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    role === 'instructor'
                      ? 'bg-[#c3f53c] border-[#0f2d1e] text-[#0f2d1e] shadow-xs'
                      : 'bg-[#fbfcfb] border-[#dce4d9] text-[#55695b] hover:border-[#0f2d1e]/40'
                  }`}
                >
                  Instructor
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#354d3e] mb-1.5">
                Full name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                autoComplete="name"
                className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-3 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/25 focus:border-[#0f2d1e] transition-all"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#354d3e] mb-1.5">
                Email address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@example.com"
                autoComplete="email"
                className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-3 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/25 focus:border-[#0f2d1e] transition-all"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#354d3e]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs font-semibold text-[#164e33] hover:underline cursor-pointer"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete="new-password"
                minLength={6}
                className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-3 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/25 focus:border-[#0f2d1e] transition-all"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 bg-[#c3f53c] hover:bg-[#b0e828] disabled:opacity-60 text-[#0f2d1e] font-bold text-sm py-3.5 px-6 rounded-full flex items-center justify-center gap-2 shadow-sm transition-all duration-200 cursor-pointer"
            >
              <span>{submitting ? 'Creating account...' : 'Start for free'}</span>
              {!submitting && <ArrowRightIcon className="w-4 h-4 text-[#0f2d1e]" />}
            </button>
          </form>

          <div className="mt-7 pt-6 border-t border-[#edf2ea] flex items-center justify-between text-xs text-[#55695b]">
            <div className="flex items-center gap-1.5">
              <CheckIcon className="w-3.5 h-3.5 text-[#164e33]" />
              <span>Free forever plan</span>
            </div>
            <Link to="/login" className="font-bold text-[#0f2d1e] hover:underline">
              Log in instead →
            </Link>
          </div>
        </div>
      </main>

      <footer className="py-6 text-center text-xs text-gray-400">
        © 2026 Luma Learning · Learn at your pace
      </footer>
    </div>
  );
}
