import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import InstructorLayout from '../components/InstructorLayout';
import {
  BookIcon,
  UsersIcon,
  TrendingUpIcon,
  LayersIcon,
  ArrowRightIcon,
  SparkleIcon
} from '../components/Icons';

export default function InstructorDashboardPage() {
  const [courses, setCourses] = useState([]);
  const [stats, setStats] = useState({
    totalCourses: 0,
    publishedCourses: 0,
    draftCourses: 0,
    activeStudents: 0,
    totalRevenue: 0
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'published' | 'draft'
  const [searchQuery, setSearchQuery] = useState('');
  const [togglingId, setTogglingId] = useState(null);
  const [announceCourse, setAnnounceCourse] = useState(null);
  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceMsg, setAnnounceMsg] = useState('');
  const [announcePriority, setAnnouncePriority] = useState('info');
  const [sendingAnnounce, setSendingAnnounce] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const handleBroadcastAnnouncement = async (e) => {
    e.preventDefault();
    if (!announceCourse || !announceTitle.trim() || !announceMsg.trim()) return;
    setSendingAnnounce(true);
    try {
      const res = await api.post(`/announcements/${announceCourse._id}`, {
        title: announceTitle.trim(),
        message: announceMsg.trim(),
        priority: announcePriority
      });
      const notified = res.data?.data?.notifiedStudentsCount ?? 0;
      showToast(`Announcement sent live to ${notified} enrolled students!`);
      setAnnounceCourse(null);
      setAnnounceTitle('');
      setAnnounceMsg('');
      setAnnouncePriority('info');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to broadcast announcement.');
    } finally {
      setSendingAnnounce(false);
    }
  };

  const fetchInstructorCourses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/courses/instructor/my-courses');
      const data = res.data?.data || {};
      setCourses(data.courses || []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load your courses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const res = await api.get('/courses/instructor/my-courses');
        if (!active) return;
        const data = res.data?.data || {};
        setCourses(data.courses || []);
        if (data.stats) {
          setStats(data.stats);
        }
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Failed to load your courses.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const handleTogglePublish = async (course) => {
    setTogglingId(course._id);
    try {
      const res = await api.put(`/courses/${course._id}/publish`);
      const updated = res.data?.data?.course;

      if (updated) {
        setCourses((prev) => {
          const next = prev.map((c) =>
            c._id === course._id ? { ...c, isPublished: updated.isPublished } : c
          );
          const publishedCount = next.filter((c) => c.isPublished).length;
          setStats((s) => ({
            ...s,
            publishedCourses: publishedCount,
            draftCourses: next.length - publishedCount
          }));
          return next;
        });

        showToast(
          updated.isPublished
            ? `"${course.title}" is now Published!`
            : `"${course.title}" moved to Draft.`
        );
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Could not update course status.');
    } finally {
      setTogglingId(null);
    }
  };

  const filteredCourses = courses.filter((course) => {
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'published' && course.isPublished) ||
      (statusFilter === 'draft' && !course.isPublished);

    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      course.title?.toLowerCase().includes(q) ||
      course.category?.toLowerCase().includes(q);

    return matchesStatus && matchesSearch;
  });

  const statCards = [
    {
      label: 'Total Courses',
      value: stats.totalCourses,
      subtext: `${stats.publishedCourses} Published · ${stats.draftCourses} Draft`,
      icon: BookIcon,
      accent: 'bg-[#c3f53c] text-[#0f2d1e]'
    },
    {
      label: 'Active Students',
      value: stats.activeStudents,
      subtext: 'Across all enrolled courses',
      icon: UsersIcon,
      accent: 'bg-[#eaf4ec] text-[#164e33]'
    },
    {
      label: 'Total Revenue',
      value: `$${stats.totalRevenue.toLocaleString()}`,
      subtext: 'Estimated gross enrollments',
      icon: TrendingUpIcon,
      accent: 'bg-[#ede9fe] text-[#7c3aed]'
    }
  ];

  return (
    <InstructorLayout
      title="Your Courses"
      subtitle="Monitor course performance, manage draft status, and publish to learners."
      breadcrumb="Courses"
      headerAction={
        <Link
          to="/instructor/create"
          className="bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] font-bold text-xs sm:text-sm px-5 py-2.5 rounded-full inline-flex items-center gap-2 shadow-sm transition-all"
        >
          <span>+ Create Course</span>
          <ArrowRightIcon className="w-3.5 h-3.5" />
        </Link>
      }
    >
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#0f2d1e] text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-emerald-700/50 flex items-center gap-3">
          <div className="w-6 h-6 rounded-full bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center font-bold text-xs">
            ✓
          </div>
          <p className="text-sm font-medium">{toast}</p>
        </div>
      )}

      {/* Stats Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-3xl p-6 border border-[#e8efe6] shadow-xs flex items-start justify-between"
            >
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block mb-2">
                  {card.label}
                </span>
                <div className="text-3xl font-extrabold text-[#0f2317] tracking-tight mb-1">
                  {card.value}
                </div>
                <p className="text-xs text-[#55695b]">{card.subtext}</p>
              </div>
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${card.accent}`}
              >
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-3xl border border-[#e8efe6] shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-[#edf2ea] flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Status Tabs */}
          <div className="inline-flex items-center bg-[#f4f7f2] p-1 rounded-full self-start">
            {[
              { id: 'all', label: `All (${stats.totalCourses})` },
              { id: 'published', label: `Published (${stats.publishedCourses})` },
              { id: 'draft', label: `Drafts (${stats.draftCourses})` }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-[#0f2d1e] text-white shadow-2xs'
                    : 'text-[#55695b] hover:text-[#0f2317]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="w-full md:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search courses by title or category..."
              className="w-full rounded-full border border-[#dce4d9] bg-[#fbfcfb] px-4 py-2 text-xs sm:text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
            />
          </div>
        </div>

        {/* Table / States */}
        {loading ? (
          <div className="p-14 text-center">
            <div className="w-8 h-8 rounded-full border-3 border-[#0f2d1e] border-t-[#c3f53c] animate-spin mx-auto mb-3"></div>
            <p className="text-sm text-[#55695b] font-medium">Loading your courses...</p>
          </div>
        ) : error ? (
          <div className="p-10 text-center">
            <p className="text-sm text-red-600 font-semibold mb-3">{error}</p>
            <button
              onClick={fetchInstructorCourses}
              className="px-4 py-2 rounded-full bg-[#0f2d1e] text-white text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="p-14 text-center max-w-md mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-[#eaf4ec] text-[#164e33] flex items-center justify-center mx-auto mb-4">
              <SparkleIcon className="w-6 h-6 fill-[#164e33]" />
            </div>
            <h3 className="text-lg font-bold text-[#0f2317] mb-1">
              {courses.length === 0 ? 'No courses authored yet' : 'No matching courses'}
            </h3>
            <p className="text-xs sm:text-sm text-[#55695b] mb-6">
              {courses.length === 0
                ? 'Start building your first structured curriculum with chapters, video lessons, and quizzes.'
                : 'Try adjusting your status filter or search query.'}
            </p>
            {courses.length === 0 && (
              <Link
                to="/instructor/create"
                className="bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] font-bold text-xs sm:text-sm px-6 py-3 rounded-full inline-flex items-center gap-2 shadow-sm"
              >
                <span>Build your first course</span>
                <ArrowRightIcon className="w-4 h-4" />
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#edf2ea] bg-[#fbfcfb] text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  <th className="py-3.5 px-6">Course</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Curriculum</th>
                  <th className="py-3.5 px-4">Students</th>
                  <th className="py-3.5 px-4">Price</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ea] text-sm">
                {filteredCourses.map((course) => (
                  <tr
                    key={course._id}
                    className="hover:bg-[#f9fcf6] transition-colors"
                  >
                    <td className="py-4 px-6">
                      <div className="font-bold text-[#0f2317]">{course.title}</div>
                      <div className="text-xs text-gray-400 mt-0.5">
                        {course.level} · /{course.slug}
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <span className="text-xs font-semibold text-[#354d3e] bg-[#f4f7f2] px-2.5 py-1 rounded-full">
                        {course.category}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-xs text-[#55695b] font-medium">
                      <div className="flex items-center gap-1.5">
                        <LayersIcon className="w-3.5 h-3.5 text-gray-400" />
                        <span>
                          {course.chapterCount || 0} ch · {course.lessonCount || 0} lessons
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-4 font-semibold text-[#0f2317]">
                      {course.enrolledStudents || 0}
                    </td>
                    <td className="py-4 px-4 font-semibold text-[#0f2317]">
                      {course.price > 0 ? `$${course.price}` : 'Free'}
                    </td>
                    <td className="py-4 px-4">
                      {course.isPublished ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#eaf4ec] text-[#164e33]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]"></span>
                          Published
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200/70">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                          Draft
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setAnnounceCourse(course);
                            setAnnounceTitle('');
                            setAnnounceMsg('');
                            setAnnouncePriority('info');
                          }}
                          className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#fffbeb] hover:bg-amber-100 text-amber-800 border border-amber-200 transition-all cursor-pointer"
                        >
                          Announce
                        </button>
                        <Link
                          to={`/instructor/courses/${course._id}/curriculum`}
                          className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#f4faee] hover:bg-[#e2f3d2] text-[#164e33] border border-[#cde6b7] transition-all"
                        >
                          Curriculum
                        </Link>
                        <button
                          onClick={() => handleTogglePublish(course)}
                          disabled={togglingId === course._id}
                          className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                            course.isPublished
                              ? 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                              : 'bg-[#0f2d1e] text-white hover:bg-[#1a442e]'
                          }`}
                        >
                          {togglingId === course._id
                            ? 'Updating...'
                            : course.isPublished
                            ? 'Unpublish'
                            : 'Publish'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Broadcast Course Announcement Modal */}
      {announceCourse && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Broadcast Course Announcement"
        >
          <form
            onSubmit={handleBroadcastAnnouncement}
            className="bg-white rounded-3xl border border-[#e2e8e0] shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-6 py-4 bg-[#0f2d1e] text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#c3f53c] block">
                  Real-Time Course Broadcast
                </span>
                <h3 className="text-base font-extrabold truncate">{announceCourse.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setAnnounceCourse(null)}
                className="text-xs font-bold text-emerald-200 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
                  Announcement Title *
                </label>
                <input
                  type="text"
                  value={announceTitle}
                  onChange={(e) => setAnnounceTitle(e.target.value)}
                  placeholder="e.g., New bonus quiz added to Module 3!"
                  className="w-full rounded-xl border border-[#dce4d9] bg-[#fafcf9] px-3.5 py-2.5 text-sm text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
                  Priority
                </label>
                <select
                  value={announcePriority}
                  onChange={(e) => setAnnouncePriority(e.target.value)}
                  className="w-full rounded-xl border border-[#dce4d9] bg-white px-3.5 py-2 text-sm font-semibold text-[#0f2317]"
                >
                  <option value="info">General Info</option>
                  <option value="update">Course Update</option>
                  <option value="important">Important Alert</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
                  Message to Enrolled Students *
                </label>
                <textarea
                  rows={3}
                  value={announceMsg}
                  onChange={(e) => setAnnounceMsg(e.target.value)}
                  placeholder="Share updates, office hours, or quiz reminders..."
                  className="w-full rounded-xl border border-[#dce4d9] bg-[#fafcf9] px-3.5 py-2 text-sm text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAnnounceCourse(null)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingAnnounce}
                  className="px-5 py-2 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {sendingAnnounce ? 'Broadcasting...' : 'Send Live Broadcast'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </InstructorLayout>
  );
}
