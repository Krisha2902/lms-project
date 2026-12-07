import React, { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api';
import InstructorLayout from '../components/InstructorLayout';
import CurriculumBuilder from '../components/CurriculumBuilder';
import { ArrowRightIcon } from '../components/Icons';

export default function CourseCurriculumPage() {
  const { courseId } = useParams();
  const [course, setCourse] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toggling, setToggling] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  useEffect(() => {
    let active = true;
    const loadCourse = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await api.get(`/courses/instructor/${courseId}`);
        if (!active) return;
        const fetched = res.data?.data?.course;
        setCourse(fetched);
        setChapters(fetched?.chapters || []);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load course curriculum.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadCourse();
    return () => {
      active = false;
    };
  }, [courseId]);

  const handleTogglePublish = async () => {
    if (!course) return;
    setToggling(true);
    try {
      const res = await api.put(`/courses/${course._id}/publish`);
      const updated = res.data?.data?.course;
      if (updated) {
        setCourse((prev) => ({ ...prev, isPublished: updated.isPublished }));
        showToast(
          updated.isPublished
            ? 'Course published!'
            : 'Course moved back to draft.'
        );
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update publish status.');
    } finally {
      setToggling(false);
    }
  };

  return (
    <InstructorLayout
      title={course ? course.title : 'Curriculum Builder'}
      subtitle={
        course
          ? `${course.category} · ${course.level} · /${course.slug}`
          : 'Organize chapters, video lessons, articles, and quizzes.'
      }
      breadcrumb="Curriculum Tree"
      headerAction={
        <div className="flex items-center gap-2.5">
          {course && (
            <button
              type="button"
              onClick={handleTogglePublish}
              disabled={toggling}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer disabled:opacity-50 ${
                course.isPublished
                  ? 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                  : 'bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e]'
              }`}
            >
              {toggling
                ? 'Updating...'
                : course.isPublished
                ? 'Unpublish Course'
                : 'Publish Course'}
            </button>
          )}
          <Link
            to="/instructor"
            className="px-4 py-2 rounded-full border border-[#dce4d9] bg-white hover:bg-[#f4f7f2] text-xs sm:text-sm font-semibold text-[#0f2317]"
          >
            ← Back to Courses
          </Link>
        </div>
      }
    >
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#0f2d1e] text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-emerald-700/50 flex items-center gap-3">
          <div className="w-6 h-6 rounded-full bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center font-bold text-xs">
            ✓
          </div>
          <p className="text-sm font-medium">{toast}</p>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-[#e8efe6] p-14 text-center">
          <div className="w-8 h-8 rounded-full border-3 border-[#0f2d1e] border-t-[#c3f53c] animate-spin mx-auto mb-3"></div>
          <p className="text-sm text-[#55695b] font-medium">Loading course curriculum...</p>
        </div>
      ) : error ? (
        <div className="bg-white rounded-3xl border border-[#e8efe6] p-12 text-center max-w-lg mx-auto">
          <p className="text-sm text-red-600 font-semibold mb-4">{error}</p>
          <Link
            to="/instructor"
            className="bg-[#0f2d1e] text-white text-xs sm:text-sm font-semibold px-5 py-2.5 rounded-full inline-flex items-center gap-2"
          >
            <span>Return to My Courses</span>
            <ArrowRightIcon className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-[#f4faee] border border-[#cde6b7] rounded-2xl px-4 py-3 text-xs text-[#164e33] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              <strong>Atomic Database Sync Active:</strong> Every chapter &amp; lesson mutation
              persists directly via granular MongoDB{' '}
              <code className="font-mono font-semibold">$push</code> /{' '}
              <code className="font-mono font-semibold">$set</code> /{' '}
              <code className="font-mono font-semibold">$pull</code> endpoints.
            </span>
            <span className="font-bold shrink-0">
              {chapters.length} {chapters.length === 1 ? 'Chapter' : 'Chapters'} active
            </span>
          </div>

          <CurriculumBuilder
            courseId={courseId}
            initialChapters={course?.chapters || []}
            onChaptersChange={setChapters}
          />
        </div>
      )}
    </InstructorLayout>
  );
}
