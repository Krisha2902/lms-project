import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import InstructorLayout from '../components/InstructorLayout';
import CurriculumBuilder from '../components/CurriculumBuilder';
import {
  SparkleIcon,
  ArrowRightIcon,
  CheckIcon,
  BookIcon,
  ClockIcon,
  GlobeIcon
} from '../components/Icons';

const CATEGORIES = [
  'Business & Strategy',
  'Technology',
  'Design & Creative',
  'Personal Growth',
  'Development',
  'Data & AI'
];

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

const LANGUAGES = ['English', 'Hindi', 'Spanish', 'French', 'German'];

const SAMPLE_THUMBNAILS = [
  {
    label: 'Strategy Lime',
    url: 'https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=900&q=80'
  },
  {
    label: 'Frontend Code',
    url: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=900&q=80'
  },
  {
    label: 'Design Studio',
    url: 'https://images.unsplash.com/photo-1561070791-2526d30994b5?auto=format&fit=crop&w=900&q=80'
  }
];

export default function CourseCreatorPage() {
  const navigate = useNavigate();

  // Wizard step state (Step 1 is Meta Creation, Step 2 is Curriculum Builder, Step 3 is Review)
  const [currentStep, setCurrentStep] = useState(1);
  const [createdCourse, setCreatedCourse] = useState(null);
  const [wizardChapters, setWizardChapters] = useState([]);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');

  // Step 1 Form Fields
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [level, setLevel] = useState('Beginner');
  const [language, setLanguage] = useState('English');
  const [isFree, setIsFree] = useState(false);
  const [price, setPrice] = useState('49');

  // Thumbnail state (URL or Local Image Upload preview)
  const [thumbnailMode, setThumbnailMode] = useState('url'); // 'url' | 'upload'
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [thumbnailError, setThumbnailError] = useState('');
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  // Submission state
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const previewSlug =
    (title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '') || 'your-course-slug') + '-xxxx';

  const effectivePrice = isFree ? 0 : Number(price || 0);

  const handleFileUpload = (e) => {
    setThumbnailError('');
    setImageLoadFailed(false);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setThumbnailError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }

    if (file.size > 1024 * 1024) {
      setThumbnailError('Image size must be under 1 MB for fast course loading.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setThumbnailUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUrlChange = (val) => {
    setThumbnailUrl(val);
    setThumbnailError('');
    setImageLoadFailed(false);
    if (val.trim() && !/^https?:\/\/.+/i.test(val.trim())) {
      setThumbnailError('URL must start with http:// or https://');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanTitle = title.trim();
    const cleanDesc = description.trim();

    if (cleanTitle.length < 3) {
      setFormError('Course title must be at least 3 characters long.');
      return;
    }

    if (cleanDesc.length < 10) {
      setFormError('Please write a description of at least 10 characters.');
      return;
    }

    if (!isFree && (Number.isNaN(Number(price)) || Number(price) < 0)) {
      setFormError('Price must be 0 or a positive number.');
      return;
    }

    if (thumbnailError) {
      setFormError('Please resolve the thumbnail error before continuing.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/courses', {
        title: cleanTitle,
        subtitle: subtitle.trim(),
        description: cleanDesc,
        category,
        level,
        language,
        price: effectivePrice,
        thumbnailUrl: thumbnailUrl.trim()
      });

      const course = res.data?.data?.course;
      setCreatedCourse(course);
      setCurrentStep(2);
    } catch (err) {
      setFormError(
        err.response?.data?.message || 'Failed to create course draft. Please check your inputs.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const steps = [
    { num: 1, label: 'Course Basics & Meta' },
    { num: 2, label: 'Curriculum Builder' },
    { num: 3, label: 'Review & Publish' }
  ];

  return (
    <InstructorLayout
      title="Create a New Course"
      subtitle="Set up your course metadata, pricing, and cover preview before building chapters."
      breadcrumb="Course Builder"
      headerAction={
        <Link
          to="/instructor"
          className="px-4 py-2 rounded-full border border-[#dce4d9] bg-white hover:bg-[#f4f7f2] text-xs sm:text-sm font-semibold text-[#0f2317] transition-colors"
        >
          ← Back to My Courses
        </Link>
      }
    >
      {/* Multi-Step Wizard Progress Stepper */}
      <div className="bg-white rounded-3xl border border-[#e8efe6] p-4 sm:p-5 mb-7 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {steps.map((step, idx) => {
            const isCompleted = currentStep > step.num;
            const isActive = currentStep === step.num;
            return (
              <div key={step.num} className="flex items-center gap-3 flex-1">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 transition-all ${
                    isCompleted
                      ? 'bg-[#10b981] text-white'
                      : isActive
                      ? 'bg-[#0f2d1e] text-[#c3f53c]'
                      : 'bg-[#f4f7f2] text-gray-400'
                  }`}
                >
                  {isCompleted ? <CheckIcon className="w-4 h-4 text-white" /> : step.num}
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                    Step {step.num}
                  </span>
                  <span
                    className={`text-xs sm:text-sm font-bold truncate block ${
                      isActive || isCompleted ? 'text-[#0f2317]' : 'text-gray-400'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {idx < steps.length - 1 && (
                  <div className="hidden sm:block flex-1 h-px bg-[#edf2ea] mx-2" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Step 2: Interactive Nested Curriculum Builder */}
      {currentStep === 2 && createdCourse ? (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-[#e8efe6] p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#eaf4ec] text-[#164e33] text-[10px] font-bold uppercase tracking-wider">
                  Draft Created
                </span>
                <code className="text-xs font-mono text-gray-500">
                  /courses/{createdCourse.slug}
                </code>
              </div>
              <h2 className="text-xl font-extrabold text-[#0f2317]">
                {createdCourse.title} — Curriculum Tree
              </h2>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCurrentStep(3)}
                className="bg-[#0f2d1e] hover:bg-[#1a442e] text-white font-semibold text-xs sm:text-sm px-5 py-2.5 rounded-full inline-flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <span>Review &amp; Finish</span>
                <ArrowRightIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          <CurriculumBuilder
            courseId={createdCourse._id}
            initialChapters={createdCourse.chapters || []}
            onChaptersChange={setWizardChapters}
          />
        </div>
      ) : currentStep === 3 && createdCourse ? (
        /* Step 3: Review & Publish Summary */
        <div className="bg-white rounded-3xl border border-[#e8efe6] p-8 sm:p-12 shadow-xs max-w-3xl mx-auto text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center mx-auto mb-5 shadow-sm">
            <CheckIcon className="w-7 h-7" />
          </div>

          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold uppercase tracking-wider mb-3">
            {createdCourse.isPublished ? 'Published Live' : 'Ready to Publish'}
          </span>

          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0f2317] mb-2">
            {createdCourse.title}
          </h2>
          <p className="text-xs sm:text-sm text-[#55695b] mb-6">
            Unique Slug:{' '}
            <code className="bg-[#f4f7f2] px-2.5 py-1 rounded-lg font-mono text-[#164e33] font-semibold">
              /courses/{createdCourse.slug}
            </code>
          </p>

          <div className="bg-[#fafcf9] rounded-2xl border border-[#edf2ea] p-5 text-left mb-8 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-gray-400 uppercase font-bold block mb-0.5">Category</span>
              <span className="font-bold text-[#0f2317]">{createdCourse.category}</span>
            </div>
            <div>
              <span className="text-gray-400 uppercase font-bold block mb-0.5">Difficulty</span>
              <span className="font-bold text-[#0f2317]">{createdCourse.level}</span>
            </div>
            <div>
              <span className="text-gray-400 uppercase font-bold block mb-0.5">Chapters</span>
              <span className="font-bold text-[#0f2317]">{wizardChapters.length}</span>
            </div>
            <div>
              <span className="text-gray-400 uppercase font-bold block mb-0.5">Lessons</span>
              <span className="font-bold text-[#0f2317]">
                {wizardChapters.reduce((sum, ch) => sum + (ch.lessons?.length || 0), 0)}
              </span>
            </div>
          </div>

          {publishError && (
            <div className="mb-6 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 font-medium text-left">
              {publishError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setPublishError('');
                setCurrentStep(2);
              }}
              className="bg-white hover:bg-[#f4f7f2] border border-[#dce4d9] text-[#0f2317] font-semibold text-sm px-5 py-3 rounded-full cursor-pointer"
            >
              ← Back to Curriculum
            </button>
            {!createdCourse.isPublished && (
              <button
                type="button"
                disabled={publishing}
                onClick={async () => {
                  setPublishing(true);
                  setPublishError('');
                  try {
                    const res = await api.put(`/courses/${createdCourse._id}/publish`);
                    const updated = res.data?.data?.course;
                    if (updated) {
                      setCreatedCourse((prev) => ({ ...prev, isPublished: updated.isPublished }));
                    }
                  } catch (err) {
                    setPublishError(
                      err.response?.data?.message || 'Unable to publish course yet.'
                    );
                  } finally {
                    setPublishing(false);
                  }
                }}
                className="bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] font-bold text-sm px-6 py-3 rounded-full cursor-pointer disabled:opacity-50"
              >
                {publishing ? 'Publishing...' : 'Publish Course Now'}
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/instructor')}
              className="bg-[#0f2d1e] hover:bg-[#1a442e] text-white font-semibold text-sm px-6 py-3 rounded-full inline-flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <span>Go to My Courses</span>
              <ArrowRightIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        /* Step 1 Form + Live Card Preview */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Step 1 Course Meta Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 bg-white rounded-3xl border border-[#e8efe6] p-6 sm:p-8 shadow-xs space-y-6"
          >
            {formError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 font-medium">
                {formError}
              </div>
            )}

            {/* Course Title & Auto Slug Preview */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-[#354d3e]">
                  Course Title *
                </label>
                <span className="text-[11px] text-gray-400 font-medium">
                  {title.length}/120
                </span>
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="e.g., Modern Frontend Foundations"
                className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-3 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
                required
              />
              <p className="text-[11px] text-gray-400 mt-1.5">
                Auto-generated URL preview:{' '}
                <span className="font-mono text-[#164e33]">/courses/{previewSlug}</span>
              </p>
            </div>

            {/* Subtitle */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#354d3e] mb-1.5">
                Course Subtitle
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                maxLength={160}
                placeholder="A short compelling hook explaining what students will master"
                className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-3 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
              />
            </div>

            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-[#354d3e]">
                  Course Description *
                </label>
                <span className="text-[11px] text-gray-400 font-medium">
                  Min 10 characters ({description.trim().length})
                </span>
              </div>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe key outcomes, target audience, and practical projects included..."
                className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-3 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
                required
              />
            </div>

            {/* Category & Language Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#354d3e] mb-1.5">
                  Category *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-3 text-sm text-[#0f2317] focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#354d3e] mb-1.5">
                  Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-3 text-sm text-[#0f2317] focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Difficulty Level & Pricing Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#354d3e] mb-2">
                  Difficulty Level
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setLevel(lvl)}
                      className={`py-2.5 px-2 rounded-2xl border text-xs font-bold transition-all cursor-pointer ${
                        level === lvl
                          ? 'bg-[#c3f53c] border-[#0f2d1e] text-[#0f2d1e] shadow-2xs'
                          : 'bg-[#fbfcfb] border-[#dce4d9] text-[#55695b] hover:border-[#0f2d1e]/40'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#354d3e]">
                    Price (USD)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#164e33] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isFree}
                      onChange={(e) => setIsFree(e.target.checked)}
                      className="accent-[#0f2d1e] w-3.5 h-3.5"
                    />
                    <span>Free course</span>
                  </label>
                </div>
                <input
                  type="number"
                  min="0"
                  step="1"
                  disabled={isFree}
                  value={isFree ? '0' : price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] disabled:opacity-50 px-4 py-2.5 text-sm text-[#0f2317] focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
                />
              </div>
            </div>

            {/* Thumbnail Uploader / URL Previewer */}
            <div className="pt-2 border-t border-[#edf2ea]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <label className="text-xs font-bold uppercase tracking-wider text-[#354d3e]">
                  Course Thumbnail
                </label>
                <div className="inline-flex bg-[#f4f7f2] p-1 rounded-full self-start">
                  <button
                    type="button"
                    onClick={() => setThumbnailMode('url')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                      thumbnailMode === 'url'
                        ? 'bg-[#0f2d1e] text-white'
                        : 'text-[#55695b]'
                    }`}
                  >
                    Image URL
                  </button>
                  <button
                    type="button"
                    onClick={() => setThumbnailMode('upload')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                      thumbnailMode === 'upload'
                        ? 'bg-[#0f2d1e] text-white'
                        : 'text-[#55695b]'
                    }`}
                  >
                    Upload File
                  </button>
                </div>
              </div>

              {thumbnailMode === 'url' ? (
                <div className="space-y-2.5">
                  <input
                    type="url"
                    value={thumbnailUrl.startsWith('data:') ? '' : thumbnailUrl}
                    onChange={(e) => handleUrlChange(e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    className="w-full rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-2.5 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-gray-400 font-medium">Quick covers:</span>
                    {SAMPLE_THUMBNAILS.map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        onClick={() => handleUrlChange(sample.url)}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#eaf4ec] hover:bg-[#d7ecd9] text-[#164e33] transition-colors cursor-pointer"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <label className="block border-2 border-dashed border-[#dce4d9] hover:border-[#0f2d1e] rounded-2xl p-5 text-center cursor-pointer bg-[#fbfcfb] transition-colors">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <p className="text-xs sm:text-sm font-semibold text-[#0f2317]">
                    Click to select a cover image (PNG, JPG, WebP)
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1">Recommended 16:9 · Max 1 MB</p>
                </label>
              )}

              {thumbnailError && (
                <p className="text-xs text-red-600 font-medium mt-2">{thumbnailError}</p>
              )}
            </div>

            {/* Submit Bar */}
            <div className="pt-4 border-t border-[#edf2ea] flex items-center justify-end gap-3">
              <Link
                to="/instructor"
                className="px-5 py-2.5 rounded-full text-sm font-semibold text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="bg-[#0f2d1e] hover:bg-[#1a442e] disabled:opacity-60 text-white font-semibold text-sm px-6 py-3 rounded-full inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <span>{submitting ? 'Saving Draft...' : 'Save & Continue'}</span>
                {!submitting && <ArrowRightIcon className="w-4 h-4 text-white" />}
              </button>
            </div>
          </form>

          {/* Right: Live Luma Card Preview */}
          <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-28">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                Live Catalog Preview
              </span>
              <span className="text-[11px] font-bold text-[#164e33] bg-[#eaf4ec] px-2.5 py-0.5 rounded-full">
                Draft
              </span>
            </div>

            <div className="bg-white rounded-3xl overflow-hidden border border-[#e8efe6] shadow-lg">
              {/* Thumbnail Banner */}
              <div className="h-44 bg-gradient-to-br from-[#cbf55c] via-[#b8eb49] to-[#a4e132] relative flex items-center justify-center overflow-hidden">
                {thumbnailUrl && !imageLoadFailed ? (
                  <img
                    src={thumbnailUrl}
                    alt={title || 'Course thumbnail preview'}
                    onError={() => setImageLoadFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-white/95 shadow-md flex items-center justify-center">
                    <SparkleIcon className="w-6 h-6 fill-[#0f2d1e]" />
                  </div>
                )}

                <span className="absolute top-3.5 left-3.5 bg-white/95 text-[#0f2317] text-xs font-semibold px-3 py-1 rounded-full shadow-2xs">
                  {level}
                </span>
              </div>

              {/* Card Body */}
              <div className="p-5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#164e33] block mb-1">
                  {category}
                </span>
                <h3 className="text-lg font-bold text-[#0f2317] leading-snug mb-1.5 line-clamp-2">
                  {title.trim() || 'Your Course Title Appears Here'}
                </h3>
                <p className="text-xs text-[#55695b] line-clamp-2 mb-5">
                  {subtitle.trim() ||
                    description.trim() ||
                    'Write a clear subtitle or description to attract learners.'}
                </p>

                <div className="flex items-center justify-between pt-3.5 border-t border-gray-100 text-xs text-gray-500 font-medium">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <BookIcon className="w-3.5 h-3.5 text-gray-400" />0 lessons
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <GlobeIcon className="w-3.5 h-3.5 text-gray-400" />
                      {language}
                    </span>
                  </div>
                  <span className="text-sm font-extrabold text-[#0f2d1e]">
                    {effectivePrice > 0 ? `$${effectivePrice}` : 'Free'}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-[#f4faee] border border-[#dce8d4] rounded-2xl p-4 text-xs text-[#354d3e] flex items-start gap-2.5">
              <ClockIcon className="w-4 h-4 text-[#164e33] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Courses are saved as <strong>Draft</strong> first so you can build chapters and
                lessons before publishing to students.
              </p>
            </div>
          </div>
        </div>
      )}
    </InstructorLayout>
  );
}
