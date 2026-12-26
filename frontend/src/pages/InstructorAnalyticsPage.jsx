import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import InstructorLayout from '../components/InstructorLayout';
import {
  UsersIcon,
  TrendingUpIcon,
  CheckIcon,
  BookIcon,
  PlayIcon,
  FileTextIcon,
  HelpCircleIcon,
  ArrowRightIcon
} from '../components/Icons';

export default function InstructorAnalyticsPage() {
  const [analytics, setAnalytics] = useState(null);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nudgingKey, setNudgingKey] = useState('');
  const [nudgeToast, setNudgeToast] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const fetchInitial = async () => {
      try {
        const res = await api.get('/analytics/instructor/courses');
        if (!active) return;
        const payload = res.data?.data;
        setAnalytics(payload);
        if (payload?.courses?.length > 0) {
          setSelectedCourseId(payload.courses[0]._id);
        }
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load analytics data.');
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchInitial();
    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError('');
    try {
      const res = await api.get('/analytics/instructor/courses');
      const payload = res.data?.data;
      setAnalytics(payload);
      if (
        payload?.courses?.length > 0 &&
        !payload.courses.some((c) => c._id === selectedCourseId)
      ) {
        setSelectedCourseId(payload.courses[0]._id);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to refresh analytics.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSendNudge = async (learner) => {
    const key = `${learner.courseId}:${learner.studentId}`;
    setNudgingKey(key);
    try {
      await api.post('/analytics/instructor/nudge', {
        studentId: learner.studentId,
        courseId: learner.courseId,
        message: learner.suggestedNudge
      });
      setNudgeToast(`Live nudge sent to ${learner.studentName}!`);
      setTimeout(() => setNudgeToast(''), 3000);
    } catch {
      setNudgeToast('Could not send nudge right now.');
      setTimeout(() => setNudgeToast(''), 3000);
    } finally {
      setNudgingKey('');
    }
  };

  const overview = analytics?.overview || {
    totalCourses: 0,
    publishedCourses: 0,
    totalEnrollments: 0,
    activeLearners: 0,
    completedLearners: 0,
    avgCompletionRate: 0,
    totalRevenue: 0
  };

  const distribution = analytics?.completionDistribution || [];
  const courses = analytics?.courses || [];
  const selectedCourse = courses.find((c) => c._id === selectedCourseId) || courses[0] || null;
  const maxCourseEnrollments = Math.max(1, ...courses.map((c) => c.totalEnrollments || 0));

  const getTypeBadge = (type) => {
    if (type === 'article') {
      return { label: 'Article', Icon: FileTextIcon, cls: 'bg-sky-50 text-sky-700' };
    }
    if (type === 'quiz') {
      return { label: 'Quiz', Icon: HelpCircleIcon, cls: 'bg-[#ede9fe] text-[#7c3aed]' };
    }
    return { label: 'Video', Icon: PlayIcon, cls: 'bg-[#eaf4ec] text-[#164e33]' };
  };

  return (
    <InstructorLayout
      title="Course Analytics"
      subtitle="Track student enrollment velocity, completion distribution, and lesson engagement."
      breadcrumb="Analytics"
      headerAction={
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing || loading}
          className="px-5 py-2.5 rounded-full bg-[#0f2d1e] hover:bg-[#1a442e] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer"
        >
          {refreshing ? 'Refreshing...' : '↻ Refresh Metrics'}
        </button>
      }
    >
      {loading ? (
        <div className="bg-white rounded-3xl border border-[#e8efe6] p-14 text-center">
          <div className="w-8 h-8 rounded-full border-3 border-[#0f2d1e] border-t-[#c3f53c] animate-spin mx-auto mb-3"></div>
          <p className="text-sm text-[#55695b] font-medium">Aggregating enrollment metrics...</p>
        </div>
      ) : error ? (
        <div className="bg-white rounded-3xl border border-[#e8efe6] p-12 text-center max-w-lg mx-auto">
          <p className="text-sm text-red-600 font-semibold mb-4">{error}</p>
          <button
            type="button"
            onClick={handleRefresh}
            className="bg-[#0f2d1e] text-white text-xs sm:text-sm font-semibold px-5 py-2.5 rounded-full cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div className="space-y-7">
          {nudgeToast && (
            <div className="fixed bottom-6 right-6 z-50 bg-[#0f2d1e] text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-emerald-700/50 text-xs sm:text-sm font-semibold">
              {nudgeToast}
            </div>
          )}

          {/* 1. Top KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white rounded-3xl p-6 border border-[#e8efe6] shadow-xs flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block mb-2">
                  Total Enrollments
                </span>
                <div className="text-3xl font-extrabold text-[#0f2317]">
                  {overview.totalEnrollments}
                </div>
                <p className="text-xs text-[#55695b] mt-1">
                  Across {overview.totalCourses} authored courses
                </p>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center shrink-0">
                <UsersIcon className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-[#e8efe6] shadow-xs flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block mb-2">
                  Active Learners
                </span>
                <div className="text-3xl font-extrabold text-[#0f2317]">
                  {overview.activeLearners}
                </div>
                <p className="text-xs text-[#55695b] mt-1">
                  {overview.completedLearners} graduated (100%)
                </p>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-[#eaf4ec] text-[#164e33] flex items-center justify-center shrink-0">
                <BookIcon className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-[#e8efe6] shadow-xs flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block mb-2">
                  Avg Completion Rate
                </span>
                <div className="text-3xl font-extrabold text-[#0f2317]">
                  {overview.avgCompletionRate}%
                </div>
                <p className="text-xs text-[#55695b] mt-1">
                  Linear progression index
                </p>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-[#0f2d1e] text-[#c3f53c] flex items-center justify-center shrink-0">
                <CheckIcon className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-[#e8efe6] shadow-xs flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block mb-2">
                  Gross Revenue
                </span>
                <div className="text-3xl font-extrabold text-[#0f2317]">
                  ${overview.totalRevenue.toLocaleString()}
                </div>
                <p className="text-xs text-[#55695b] mt-1">
                  {overview.publishedCourses} live published courses
                </p>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-[#ede9fe] text-[#7c3aed] flex items-center justify-center shrink-0">
                <TrendingUpIcon className="w-5 h-5" />
              </div>
            </div>
          </div>

          {courses.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#e8efe6] p-12 text-center max-w-xl mx-auto">
              <h3 className="text-lg font-bold text-[#0f2317] mb-2">No course data to analyze yet</h3>
              <p className="text-sm text-[#55695b] mb-6">
                Create and publish your first course to start tracking student enrollments and
                completion distribution.
              </p>
              <Link
                to="/instructor/create"
                className="bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] font-bold text-sm px-6 py-3 rounded-full inline-flex items-center gap-2"
              >
                <span>Create First Course</span>
                <ArrowRightIcon className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            <>
              {/* 2. Charts Row: Completion Distribution & Per-Course Enrollment Bar Chart */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Visual Completion Distribution Chart */}
                <div className="lg:col-span-5 bg-white rounded-3xl border border-[#e8efe6] p-6 shadow-xs flex flex-col justify-between">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                      Learner Funnel
                    </span>
                    <h2 className="text-lg font-extrabold text-[#0f2317] mb-5">
                      Completion Distribution
                    </h2>

                    {/* Stacked Horizontal Bar */}
                    <div className="w-full h-4 rounded-full bg-[#f4f7f2] overflow-hidden flex mb-6">
                      {distribution.map((item) =>
                        item.percentage > 0 ? (
                          <div
                            key={item.bucket}
                            style={{
                              width: `${item.percentage}%`,
                              backgroundColor: item.color
                            }}
                            title={`${item.bucket}: ${item.count} learners (${item.percentage}%)`}
                            className="h-full transition-all duration-500"
                          />
                        ) : null
                      )}
                    </div>

                    {/* Bucket Breakdown Bars */}
                    <div className="space-y-4">
                      {distribution.map((item) => (
                        <div key={item.bucket}>
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <div className="flex items-center gap-2 font-semibold text-[#0f2317]">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span>{item.bucket}</span>
                            </div>
                            <span className="font-bold text-[#354d3e]">
                              {item.count} ({item.percentage}%)
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-[#f4f7f2] overflow-hidden">
                            <div
                              style={{
                                width: `${item.percentage}%`,
                                backgroundColor: item.color
                              }}
                              className="h-full rounded-full transition-all duration-500"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <p className="text-[11px] text-gray-400 mt-6 pt-4 border-t border-[#edf2ea]">
                    Distribution dynamically reflects live student enrollments and progression
                    milestones.
                  </p>
                </div>

                {/* Per-Course Enrollment Comparison Chart */}
                <div className="lg:col-span-7 bg-white rounded-3xl border border-[#e8efe6] p-6 shadow-xs">
                  <div className="flex items-center justify-between mb-5">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                        Portfolio Reach
                      </span>
                      <h2 className="text-lg font-extrabold text-[#0f2317]">
                        Enrollments by Course
                      </h2>
                    </div>
                    <span className="text-xs font-semibold text-[#164e33] bg-[#eaf4ec] px-3 py-1 rounded-full">
                      Click a course to inspect lessons
                    </span>
                  </div>

                  <div className="space-y-4">
                    {courses.map((course) => {
                      const barPct = Math.round(
                        ((course.totalEnrollments || 0) / maxCourseEnrollments) * 100
                      );
                      const isSelected = selectedCourse?._id === course._id;

                      return (
                        <button
                          key={course._id}
                          type="button"
                          onClick={() => setSelectedCourseId(course._id)}
                          className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                            isSelected
                              ? 'border-[#0f2d1e] bg-[#f4faee]/70 shadow-2xs'
                              : 'border-[#edf2ea] bg-[#fbfcfb] hover:bg-[#f4faee]/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm text-[#0f2317] truncate">
                                  {course.title}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                    course.isPublished
                                      ? 'bg-[#eaf4ec] text-[#164e33]'
                                      : 'bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {course.isPublished ? 'Published' : 'Draft'}
                                </span>
                              </div>
                              <span className="text-[11px] text-gray-400">
                                {course.chapterCount} ch · {course.lessonCount} lessons · $
                                {course.revenue.toLocaleString()} revenue
                              </span>
                            </div>

                            <div className="text-right shrink-0">
                              <div className="text-sm font-extrabold text-[#0f2d1e]">
                                {course.totalEnrollments} students
                              </div>
                              <div className="text-[11px] font-semibold text-[#164e33]">
                                {course.completionRate}% avg completion
                              </div>
                            </div>
                          </div>

                          <div className="w-full h-2.5 rounded-full bg-[#e8efe6] overflow-hidden">
                            <div
                              style={{ width: `${course.totalEnrollments > 0 ? Math.max(6, barPct) : 0}%` }}
                              className="h-full rounded-full bg-gradient-to-r from-[#0f2d1e] to-[#10b981] transition-all duration-500"
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 3. Lesson Completion Breakdown for Selected Course */}
              {selectedCourse && (
                <div className="bg-white rounded-3xl border border-[#e8efe6] shadow-xs overflow-hidden">
                  <div className="p-6 border-b border-[#edf2ea] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                        Lesson Completion Breakdown
                      </span>
                      <h2 className="text-lg font-extrabold text-[#0f2317]">
                        {selectedCourse.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-semibold">
                      <span className="px-3 py-1 rounded-full bg-[#f4f7f2] text-[#0f2317]">
                        {selectedCourse.activeStudents} Active
                      </span>
                      <span className="px-3 py-1 rounded-full bg-[#eaf4ec] text-[#164e33]">
                        {selectedCourse.completedStudents} Completed
                      </span>
                      <Link
                        to={`/instructor/courses/${selectedCourse._id}/curriculum`}
                        className="px-3.5 py-1.5 rounded-full bg-[#0f2d1e] text-white font-bold hover:bg-[#1a442e]"
                      >
                        Edit Curriculum →
                      </Link>
                    </div>
                  </div>

                  {selectedCourse.lessonBreakdown.length === 0 ? (
                    <div className="p-10 text-center text-sm text-gray-500">
                      This course has no lessons yet. Add chapters and lessons in the Curriculum
                      Builder to monitor per-lesson engagement.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#edf2ea] bg-[#fbfcfb] text-[11px] font-bold uppercase tracking-wider text-gray-500">
                            <th className="py-3 px-6">Lesson</th>
                            <th className="py-3 px-4">Module</th>
                            <th className="py-3 px-4">Type</th>
                            <th className="py-3 px-4">Completions</th>
                            <th className="py-3 px-6 w-56">Completion Rate</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#edf2ea] text-sm">
                          {selectedCourse.lessonBreakdown.map((les) => {
                            const badge = getTypeBadge(les.contentType);
                            const BadgeIcon = badge.Icon;
                            return (
                              <tr key={les.lessonId} className="hover:bg-[#f9fcf6]">
                                <td className="py-3.5 px-6 font-bold text-[#0f2317]">
                                  {les.chapterOrder}.{les.order} {les.title}
                                </td>
                                <td className="py-3.5 px-4 text-xs text-[#55695b]">
                                  {les.chapterTitle}
                                </td>
                                <td className="py-3.5 px-4">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${badge.cls}`}
                                  >
                                    <BadgeIcon className="w-3 h-3" />
                                    {badge.label}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-xs font-bold text-[#0f2317]">
                                  {les.completions} / {selectedCourse.totalEnrollments}
                                </td>
                                <td className="py-3.5 px-6">
                                  <div className="flex items-center gap-2.5">
                                    <div className="flex-1 h-2 rounded-full bg-[#edf2ea] overflow-hidden">
                                      <div
                                        style={{ width: `${les.completionRate}%` }}
                                        className="h-full rounded-full bg-[#10b981] transition-all duration-500"
                                      />
                                    </div>
                                    <span className="text-xs font-bold text-[#164e33] w-9 text-right">
                                      {les.completionRate}%
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* 4. Day 24: Chapter Drop-off Retention Funnel & Quiz Difficulty Index */}
              {selectedCourse && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Chapter Drop-off Funnel */}
                  <div className="lg:col-span-6 bg-white rounded-3xl p-6 sm:p-7 border border-[#e8efe6] shadow-xs space-y-5">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e33] block mb-1">
                        Retention &amp; Time-Spent Telemetry
                      </span>
                      <h2 className="text-lg font-extrabold text-[#0f2317]">
                        Chapter Drop-off Funnel
                      </h2>
                    </div>

                    {(selectedCourse.chapterFunnel || []).length === 0 ? (
                      <p className="text-xs text-gray-500">
                        Add chapters to inspect student retention across modules.
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {selectedCourse.chapterFunnel.map((ch) => (
                          <div key={ch.chapterId} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-[#0f2317] truncate">
                                Ch {ch.chapterOrder}: {ch.title}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                {ch.dropOffRate > 0 && (
                                  <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[10px] font-bold">
                                    -{ch.dropOffRate}% drop
                                  </span>
                                )}
                                <span className="text-[11px] font-semibold text-gray-500">
                                  ~{ch.avgTimeSpentMinutes}m avg
                                </span>
                                <span className="font-extrabold text-[#0f2d1e] w-9 text-right">
                                  {ch.retentionRate}%
                                </span>
                              </div>
                            </div>
                            <div className="w-full h-3 rounded-full bg-[#edf2ea] overflow-hidden">
                              <div
                                style={{ width: `${ch.retentionRate}%` }}
                                className="h-full rounded-full bg-gradient-to-r from-[#0f2d1e] to-[#c3f53c] transition-all duration-500"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Quiz Difficulty Index (> 50% Fail Rate Highlights) */}
                  <div className="lg:col-span-6 bg-white rounded-3xl p-6 sm:p-7 border border-[#e8efe6] shadow-xs space-y-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#6d28d9] block mb-1">
                          Assessment Telemetry
                        </span>
                        <h2 className="text-lg font-extrabold text-[#0f2317]">
                          Quiz Difficulty Index
                        </h2>
                      </div>
                      {(selectedCourse.quizMetrics?.hardQuestionCount || 0) > 0 && (
                        <span className="px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-extrabold">
                          {selectedCourse.quizMetrics.hardQuestionCount} Hard (&gt;50% Fail)
                        </span>
                      )}
                    </div>

                    {(selectedCourse.quizMetrics?.questionDifficulty || []).length === 0 ? (
                      <p className="text-xs text-gray-500">
                        No quiz questions configured or attempted yet for this course.
                      </p>
                    ) : (
                      <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                        {selectedCourse.quizMetrics.questionDifficulty.map((q) => (
                          <div
                            key={`${q.lessonId}_${q.questionId}`}
                            className={`rounded-2xl border p-3.5 space-y-2 ${
                              q.hardFlagged
                                ? 'border-red-200 bg-red-50/40'
                                : 'border-[#edf2ea] bg-[#fbfcfb]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                                  {q.lessonTitle} · Q{q.questionOrder}
                                </span>
                                <p className="text-xs font-bold text-[#0f2317] line-clamp-2">
                                  {q.questionText}
                                </p>
                              </div>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                                  q.hardFlagged
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-[#eaf4ec] text-[#164e33]'
                                }`}
                              >
                                {q.failureRate}% fail
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-gray-200 overflow-hidden">
                              <div
                                style={{ width: `${q.failureRate}%` }}
                                className={`h-full rounded-full ${
                                  q.hardFlagged ? 'bg-red-500' : 'bg-[#10b981]'
                                }`}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 5. Day 24 ML Student Dropout Risk Predictor */}
              <div className="bg-white rounded-3xl border border-[#e8efe6] shadow-xs overflow-hidden">
                <div className="p-6 border-b border-[#edf2ea] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e33] block mb-1">
                      ML Dropout Risk Predictor (Logistic Telemetry Model)
                    </span>
                    <h2 className="text-lg font-extrabold text-[#0f2317]">
                      At-Risk Learners &amp; Recommended Nudges
                    </h2>
                  </div>
                  <span className="px-3.5 py-1.5 rounded-full bg-[#fffbeb] border border-amber-200 text-amber-800 text-xs font-extrabold">
                    {overview.highRiskLearners || 0} High Risk Learners
                  </span>
                </div>

                {(analytics?.atRiskLearners || []).length === 0 ? (
                  <div className="p-8 text-center text-xs sm:text-sm text-gray-500">
                    No active at-risk learners flagged right now. Predictions update from inactivity
                    gaps, completion velocity, and quiz attempt scores.
                  </div>
                ) : (
                  <div className="divide-y divide-[#edf2ea]">
                    {analytics.atRiskLearners.map((learner) => {
                      const key = `${learner.courseId}:${learner.studentId}`;
                      return (
                        <div
                          key={key}
                          className="p-5 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f9fcf6]"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold text-[#0f2317]">
                                {learner.studentName}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                                  learner.riskLevel === 'High'
                                    ? 'bg-red-100 text-red-700'
                                    : learner.riskLevel === 'Medium'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-[#eaf4ec] text-[#164e33]'
                                }`}
                              >
                                {learner.riskLevel} Risk · {learner.riskScore}%
                              </span>
                              <span className="text-xs font-semibold text-gray-500">
                                {learner.courseTitle} ({learner.progressPercentage}% done)
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {learner.riskFactors.map((factor, fIdx) => (
                                <span
                                  key={fIdx}
                                  className="px-2 py-0.5 rounded-full bg-[#f4f7f2] text-[#354d3e] text-[10px] font-bold"
                                >
                                  {factor}
                                </span>
                              ))}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={nudgingKey === key}
                            onClick={() => handleSendNudge(learner)}
                            className="px-4 py-2 rounded-full bg-[#0f2d1e] hover:bg-[#1a442e] text-[#c3f53c] text-xs font-extrabold shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {nudgingKey === key ? 'Sending Nudge...' : 'Send Live Nudge →'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </InstructorLayout>
  );
}
