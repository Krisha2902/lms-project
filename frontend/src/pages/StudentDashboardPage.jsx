import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import CertificateModal from '../components/CertificateModal';
import NotificationBell from '../components/NotificationBell';
import {
  SparkleIcon,
  ArrowRightIcon,
  PlayIcon,
  BookIcon,
  ClockIcon,
  CheckIcon,
  GlobeIcon,
  AwardIcon
} from '../components/Icons';

export default function StudentDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [enrollments, setEnrollments] = useState([]);
  const [catalogCourses, setCatalogCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [enrollingId, setEnrollingId] = useState(null);
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [activeCertificate, setActiveCertificate] = useState(null);
  const [certLoading, setCertLoading] = useState(false);
  const [certError, setCertError] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const [enrollRes, catalogRes] = await Promise.all([
          api.get('/enrollments/my-courses'),
          api.get('/courses')
        ]);
        if (!active) return;
        setEnrollments(enrollRes.data?.data?.enrollments || []);
        setCatalogCourses(catalogRes.data?.data?.courses || []);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load your learning dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const handleEnroll = async (course) => {
    setEnrollingId(course._id);
    try {
      await api.post(`/enrollments/enroll/${course._id}`);
      const enrollRes = await api.get('/enrollments/my-courses');
      setEnrollments(enrollRes.data?.data?.enrollments || []);
      showToast(`Enrolled in "${course.title}"!`);
    } catch (err) {
      showToast(err.response?.data?.message || 'Could not enroll in course.');
    } finally {
      setEnrollingId(null);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleOpenCertificate = async (targetCourseId) => {
    setCertModalOpen(true);
    setActiveCertificate(null);
    setCertError('');
    setCertLoading(true);
    try {
      const res = await api.post(`/certificates/claim/${targetCourseId}`);
      setActiveCertificate(res.data?.data?.certificate || null);
    } catch (err) {
      setCertError(
        err.response?.data?.message || 'Unable to load certificate for this course.'
      );
    } finally {
      setCertLoading(false);
    }
  };

  const firstName = user?.name ? user.name.trim().split(' ')[0] : 'Learner';
  const initials = user?.name
    ? user.name
        .trim()
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'ST';

  const enrolledCourseIds = new Set(
    enrollments.map((e) => e.courseId?._id).filter(Boolean)
  );
  const discoverCourses = catalogCourses.filter((c) => !enrolledCourseIds.has(c._id));

  const recentlyAccessed = enrollments[0] || null;
  const completedCount = enrollments.filter((e) => e.progress?.isCompleted).length;
  const inProgressCount = enrollments.length - completedCount;

  return (
    <div className="min-h-screen bg-[#fafcf9] text-[#0f2317]">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#0f2d1e] text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-emerald-700/50 flex items-center gap-3">
          <div className="w-6 h-6 rounded-full bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center font-bold text-xs">
            ✓
          </div>
          <p className="text-sm font-medium">{toast}</p>
        </div>
      )}

      {/* Top Student Hub Navbar */}
      <header className="sticky top-0 z-40 bg-[#fafcf9]/90 backdrop-blur-md border-b border-[#edf2ea]">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 h-20 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-xl bg-[#0f2d1e] flex items-center justify-center text-[#c3f53c] shadow-sm transition-transform group-hover:scale-105">
              <SparkleIcon className="w-4 h-4 fill-[#c3f53c]" />
            </div>
            <span className="text-[22px] font-bold tracking-tight text-[#0f2d1e] font-sans">
              luma<span>.</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#354d3e]">
            <a href="#my-learning" className="font-bold text-[#0f2317]">
              My Learning
            </a>
            <a href="#explore-catalog" className="hover:text-[#0f2317] transition-colors">
              Explore Courses
            </a>
            <Link to="/" className="hover:text-[#0f2317] transition-colors">
              Home
            </Link>
            {(user?.role === 'instructor' || user?.role === 'admin') && (
              <Link
                to="/instructor"
                className="px-3.5 py-1.5 rounded-full bg-[#eaf4ec] text-[#164e33] text-xs font-bold"
              >
                Instructor Studio
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-3">
            <NotificationBell
              onRealtimeEvent={(eventName, payload) => {
                if (eventName === 'notification:new' && payload?.notification?.title) {
                  showToast(payload.notification.title);
                }
              }}
            />
            <div className="flex items-center gap-2.5 bg-white border border-[#e2e8e0] rounded-full pl-1.5 pr-3.5 py-1 shadow-2xs">
              <div className="w-7 h-7 rounded-full bg-[#d89758] text-white font-bold text-[11px] flex items-center justify-center">
                {initials}
              </div>
              <span className="text-xs font-bold text-[#0f2317] hidden sm:inline">
                {firstName}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="text-xs sm:text-sm font-semibold text-[#354d3e] hover:text-[#0f2d1e] px-2 py-1 cursor-pointer"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 lg:px-12 py-10 space-y-12">
        {/* Greeting & Quick Stats */}
        <section id="my-learning" className="space-y-7">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e33] bg-[#eaf4ec] px-3 py-1 rounded-full inline-block mb-3">
                MY LEARNING HUB
              </span>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0f2317]">
                Welcome back,{' '}
                <span className="font-editorial text-[#164e33] font-normal text-4xl sm:text-5xl">
                  {firstName}.
                </span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-white border border-[#e8efe6] rounded-2xl px-4 py-2.5 shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                  Enrolled
                </span>
                <span className="text-lg font-extrabold text-[#0f2317]">
                  {enrollments.length}
                </span>
              </div>
              <div className="bg-white border border-[#e8efe6] rounded-2xl px-4 py-2.5 shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                  In Progress
                </span>
                <span className="text-lg font-extrabold text-[#164e33]">{inProgressCount}</span>
              </div>
              <div className="bg-white border border-[#e8efe6] rounded-2xl px-4 py-2.5 shadow-2xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                  Completed
                </span>
                <span className="text-lg font-extrabold text-[#7c3aed]">{completedCount}</span>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="bg-white rounded-3xl border border-[#e8efe6] p-14 text-center">
              <div className="w-8 h-8 rounded-full border-3 border-[#0f2d1e] border-t-[#c3f53c] animate-spin mx-auto mb-3"></div>
              <p className="text-sm text-[#55695b] font-medium">Loading your courses...</p>
            </div>
          ) : error ? (
            <div className="bg-white rounded-3xl border border-red-200 p-8 text-center">
              <p className="text-sm text-red-600 font-semibold">{error}</p>
            </div>
          ) : (
            <>
              {/* Recently Accessed Spotlight */}
              {recentlyAccessed && recentlyAccessed.courseId && (
                <div className="bg-[#0f2d1e] text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
                    <div className="space-y-3 max-w-2xl">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[#c3f53c] text-[10px] font-bold uppercase tracking-widest">
                        <PlayIcon className="w-3 h-3 fill-[#c3f53c]" />
                        <span>Recently Accessed</span>
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                        {recentlyAccessed.courseId.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-emerald-100/80">
                        {recentlyAccessed.courseId.category} · {recentlyAccessed.courseId.level} ·{' '}
                        {recentlyAccessed.courseId.chapterCount || 0} chapters ·{' '}
                        {recentlyAccessed.courseId.lessonCount || 0} lessons
                      </p>

                      {/* Progress Bar Preview */}
                      <div className="pt-2 max-w-md">
                        <div className="flex items-center justify-between text-xs font-semibold text-emerald-200 mb-1.5">
                          <span>
                            {recentlyAccessed.progress?.completedCount || 0} of{' '}
                            {recentlyAccessed.courseId.lessonCount || 0} lessons completed
                          </span>
                          <span className="text-[#c3f53c]">
                            {recentlyAccessed.progress?.percentage || 0}%
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                          <div
                            style={{
                              width: `${Math.max(4, recentlyAccessed.progress?.percentage || 0)}%`
                            }}
                            className="h-full bg-[#c3f53c] rounded-full transition-all duration-500"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 flex flex-wrap items-center gap-3">
                      {recentlyAccessed.progress?.isCompleted && (
                        <button
                          type="button"
                          onClick={() => handleOpenCertificate(recentlyAccessed.courseId._id)}
                          className="bg-white/15 hover:bg-white/25 text-white font-bold text-sm px-5 py-3.5 rounded-full inline-flex items-center gap-2 transition-all cursor-pointer"
                        >
                          <AwardIcon className="w-4 h-4 text-[#c3f53c]" />
                          <span>Claim Certificate</span>
                        </button>
                      )}
                      <Link
                        to={
                          recentlyAccessed.progress?.resumeLessonId
                            ? `/learn/${recentlyAccessed.courseId._id}?lesson=${encodeURIComponent(
                                recentlyAccessed.progress.resumeLessonId
                              )}`
                            : `/learn/${recentlyAccessed.courseId._id}`
                        }
                        className="bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] font-bold text-sm px-6 py-3.5 rounded-full inline-flex items-center gap-2 shadow-md transition-all"
                      >
                        <PlayIcon className="w-3.5 h-3.5 fill-current" />
                        <span>Continue Learning</span>
                        <ArrowRightIcon className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {/* My Enrolled Courses Grid */}
              <div>
                <h2 className="text-xl font-extrabold text-[#0f2317] mb-5">
                  My Enrolled Courses ({enrollments.length})
                </h2>

                {enrollments.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-dashed border-[#cfd9cc] p-10 text-center">
                    <p className="text-base font-bold text-[#0f2317] mb-1">
                      You have not enrolled in any courses yet
                    </p>
                    <p className="text-xs sm:text-sm text-[#55695b] mb-5">
                      Pick a published course from the catalog below to launch your interactive
                      classroom.
                    </p>
                    <a
                      href="#explore-catalog"
                      className="bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] font-bold text-xs sm:text-sm px-5 py-2.5 rounded-full inline-flex items-center gap-2"
                    >
                      <span>Browse Courses</span>
                      <ArrowRightIcon className="w-4 h-4" />
                    </a>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {enrollments.map((item) => {
                      const course = item.courseId;
                      const pct = item.progress?.percentage || 0;
                      return (
                        <div
                          key={item._id}
                          className="bg-white rounded-3xl border border-[#e8efe6] overflow-hidden shadow-xs hover:shadow-lg transition-all flex flex-col justify-between"
                        >
                          <div>
                            <div className="h-36 bg-gradient-to-br from-[#eaf4ec] via-[#d9f99d]/60 to-[#cbf55c]/60 relative flex items-center justify-center overflow-hidden">
                              {course.thumbnailUrl ? (
                                <img
                                  src={course.thumbnailUrl}
                                  alt={course.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-2xl bg-white/95 flex items-center justify-center shadow-sm">
                                  <BookIcon className="w-6 h-6 text-[#0f2d1e]" />
                                </div>
                              )}
                              <span className="absolute top-3 left-3 bg-white/95 text-[#0f2317] text-[11px] font-bold px-2.5 py-1 rounded-full">
                                {course.level}
                              </span>
                              {item.progress?.isCompleted && (
                                <span className="absolute top-3 right-3 bg-[#0f2d1e] text-[#c3f53c] text-[10px] font-bold px-2.5 py-1 rounded-full inline-flex items-center gap-1">
                                  <CheckIcon className="w-3 h-3" />
                                  Completed
                                </span>
                              )}
                            </div>

                            <div className="p-5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#164e33] block mb-1">
                                {course.category}
                              </span>
                              <h3 className="text-lg font-bold text-[#0f2317] leading-snug mb-3">
                                {course.title}
                              </h3>

                              <div className="flex items-center gap-4 text-xs text-gray-500 mb-4">
                                <span className="inline-flex items-center gap-1">
                                  <BookIcon className="w-3.5 h-3.5 text-gray-400" />
                                  {course.lessonCount || 0} lessons
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <ClockIcon className="w-3.5 h-3.5 text-gray-400" />
                                  {course.totalDurationMinutes || 0}m
                                </span>
                              </div>

                              {/* Progress Bar */}
                              <div>
                                <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                                  <span className="text-[#55695b]">Course progress</span>
                                  <span className="text-[#0f2d1e]">{pct}%</span>
                                </div>
                                <div className="w-full h-2 rounded-full bg-[#edf2ea] overflow-hidden">
                                  <div
                                    style={{ width: `${pct}%` }}
                                    className="h-full rounded-full bg-[#10b981] transition-all duration-500"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="px-5 pb-5 pt-2 space-y-2">
                            {item.progress?.isCompleted && (
                              <button
                                type="button"
                                onClick={() => handleOpenCertificate(course._id)}
                                className="w-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs sm:text-sm font-extrabold py-2.5 px-4 rounded-full flex items-center justify-center gap-2 transition-colors cursor-pointer"
                              >
                                <AwardIcon className="w-4 h-4" />
                                <span>Claim Certificate</span>
                              </button>
                            )}
                            <Link
                              to={
                                item.progress?.resumeLessonId
                                  ? `/learn/${course._id}?lesson=${encodeURIComponent(
                                      item.progress.resumeLessonId
                                    )}`
                                  : `/learn/${course._id}`
                              }
                              className="w-full bg-[#0f2d1e] hover:bg-[#1a442e] text-white text-xs sm:text-sm font-semibold py-2.5 px-4 rounded-full flex items-center justify-center gap-2 transition-colors"
                            >
                              <span>{pct > 0 ? 'Resume Classroom' : 'Enter Classroom'}</span>
                              <ArrowRightIcon className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* Discover & Enroll in Published Catalog */}
        <section id="explore-catalog" className="pt-4 border-t border-[#edf2ea]">
          <div className="flex items-center justify-between mb-6">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#164e33] mb-1">
                <GlobeIcon className="w-3.5 h-3.5" />
                <span>Course Catalog</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#0f2317]">
                Explore Published Courses
              </h2>
            </div>
          </div>

          {discoverCourses.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#e8efe6] p-8 text-center text-sm text-[#55695b]">
              {catalogCourses.length === 0
                ? 'No published courses in the catalog yet. Instructors can publish courses from Instructor Studio.'
                : 'You are already enrolled in every published course!'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {discoverCourses.map((course) => {
                const lessonTotal = (course.chapters || []).reduce(
                  (sum, ch) => sum + (ch.lessons ? ch.lessons.length : 0),
                  0
                );
                return (
                  <div
                    key={course._id}
                    className="bg-white rounded-3xl border border-[#e8efe6] p-6 shadow-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#164e33] bg-[#eaf4ec] px-2.5 py-1 rounded-full">
                          {course.category}
                        </span>
                        <span className="text-xs font-bold text-[#0f2317]">
                          {course.price > 0 ? `$${course.price}` : 'Free'}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-[#0f2317] mb-1.5">
                        {course.title}
                      </h3>
                      <p className="text-xs text-[#55695b] mb-4 line-clamp-2">
                        {course.subtitle || `${course.level} level structured curriculum`}
                      </p>
                      <div className="text-xs text-gray-500 flex items-center gap-3 mb-5">
                        <span>{course.chapters?.length || 0} chapters</span>
                        <span>·</span>
                        <span>{lessonTotal} lessons</span>
                        {course.instructorId?.name && (
                          <>
                            <span>·</span>
                            <span>By {course.instructorId.name}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={enrollingId === course._id}
                      onClick={() => handleEnroll(course)}
                      className="w-full bg-[#c3f53c] hover:bg-[#b0e828] disabled:opacity-60 text-[#0f2d1e] font-bold text-xs sm:text-sm py-2.5 px-4 rounded-full flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <span>
                        {enrollingId === course._id ? 'Enrolling...' : 'Enroll Now'}
                      </span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {certModalOpen && (
        <CertificateModal
          certificate={activeCertificate}
          loading={certLoading}
          error={certError}
          onClose={() => setCertModalOpen(false)}
        />
      )}
    </div>
  );
}
