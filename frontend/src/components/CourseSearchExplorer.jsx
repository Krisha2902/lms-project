import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import CourseReviewsPanel from './CourseReviewsPanel';
import {
  ArrowRightIcon,
  BookIcon,
  ClockIcon,
  SearchIcon,
  SlidersIcon,
  StarIcon,
  XIcon
} from './Icons';

const DURATION_OPTIONS = [
  { id: 'all', label: 'Any Duration', min: undefined, max: undefined },
  { id: 'short', label: 'Short (< 1 hour)', min: 0, max: 59 },
  { id: 'medium', label: 'Medium (1 - 5 hours)', min: 60, max: 300 },
  { id: 'long', label: 'Deep Dive (5+ hours)', min: 301, max: undefined }
];

export default function CourseSearchExplorer({
  enrolledCourseIds = new Set(),
  enrollingId = null,
  onEnroll,
  initialCategory = 'all',
  compactHeader = false
}) {
  const [searchText, setSearchText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [category, setCategory] = useState(initialCategory || 'all');
  const [level, setLevel] = useState('all');
  const [durationBucket, setDurationBucket] = useState('all');
  const [priceType, setPriceType] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  const [courses, setCourses] = useState([]);
  const [allCategories, setAllCategories] = useState([
    'Development',
    'Design',
    'Business & Strategy',
    'Data & AI'
  ]);
  const [loadedQueryKey, setLoadedQueryKey] = useState('');
  const [reviewCourse, setReviewCourse] = useState(null);
  const searchWrapRef = useRef(null);

  const activeQueryKey = `${debouncedQuery}|${category}|${level}|${durationBucket}|${priceType}|${sortBy}`;
  const loading = loadedQueryKey !== activeQueryKey;

  // Debounce search text (250ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchText.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  // Debounced live autocomplete suggestions
  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 2) {
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      api
        .get(`/courses/suggestions?q=${encodeURIComponent(q)}`)
        .then((res) => {
          if (active) setSuggestions(res.data?.data?.suggestions || []);
        })
        .catch(() => {
          if (active) setSuggestions([]);
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchText]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Fetch filtered courses from full-text search endpoint
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (category && category !== 'all') params.set('category', category);
    if (level && level !== 'all') params.set('level', level);
    if (priceType && priceType !== 'all') params.set('priceType', priceType);
    if (sortBy) params.set('sort', sortBy);

    const durCfg = DURATION_OPTIONS.find((d) => d.id === durationBucket);
    if (durCfg?.min !== undefined) params.set('minDuration', String(durCfg.min));
    if (durCfg?.max !== undefined) params.set('maxDuration', String(durCfg.max));

    api
      .get(`/courses?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        const fetched = res.data?.data?.courses || [];
        setCourses(fetched);
        const discoveredCats = Array.from(
          new Set([
            'Development',
            'Design',
            'Business & Strategy',
            'Data & AI',
            ...fetched.map((c) => c.category).filter(Boolean)
          ])
        );
        setAllCategories(discoveredCats);
      })
      .catch(() => {
        if (active) setCourses([]);
      })
      .finally(() => {
        if (active) setLoadedQueryKey(activeQueryKey);
      });

    return () => {
      active = false;
    };
  }, [activeQueryKey, debouncedQuery, category, level, durationBucket, priceType, sortBy]);

  const clearFilters = () => {
    setSearchText('');
    setDebouncedQuery('');
    setCategory('all');
    setLevel('all');
    setDurationBucket('all');
    setPriceType('all');
    setSortBy('newest');
  };

  return (
    <div className="space-y-6">
      {/* Top Instant Search & Sort Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div ref={searchWrapRef} className="relative flex-1 max-w-2xl">
          <label htmlFor="luma-course-search" className="sr-only">
            Search published courses
          </label>
          <div className="relative flex items-center">
            <SearchIcon className="w-4 h-4 text-[#55695b] absolute left-4 pointer-events-none" />
            <input
              id="luma-course-search"
              type="text"
              value={searchText}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                const next = e.target.value;
                setSearchText(next);
                if (next.trim().length < 2) setSuggestions([]);
                setShowSuggestions(true);
              }}
              placeholder="Search courses by title, skill, topic, or tag (e.g. React, Python, Design)..."
              className="w-full pl-11 pr-10 py-3 rounded-2xl bg-white border border-[#dce4d9] text-sm font-medium text-[#0f2317] shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]"
            />
            {searchText && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchText('');
                  setSuggestions([]);
                }}
                className="absolute right-3 p-1 rounded-full hover:bg-[#edf2ea] text-[#55695b] cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Debounced Live Autocomplete Suggestions */}
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-[#dce4d9] shadow-xl z-30 overflow-hidden">
              <div className="px-4 py-2 bg-[#f6faf4] border-b border-[#edf2ea] text-[10px] font-bold uppercase tracking-wider text-[#164e33]">
                Instant Suggestions
              </div>
              {suggestions.map((item) => (
                <button
                  key={item._id}
                  type="button"
                  onClick={() => {
                    setSearchText(item.title);
                    setDebouncedQuery(item.title);
                    setShowSuggestions(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[#f4f9f1] border-b border-[#f0f4ee] last:border-b-0 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0f2317] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[#55695b]">
                      {item.category} · {item.level}
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-[#164e33] shrink-0">
                    {item.price > 0 ? `$${item.price}` : 'Free'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <label htmlFor="catalog-sort" className="text-xs font-bold text-[#55695b]">
            Sort:
          </label>
          <select
            id="catalog-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-white border border-[#dce4d9] text-xs font-bold text-[#0f2317] focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]"
          >
            <option value="newest">Newest First</option>
            <option value="relevance">Best Match</option>
            <option value="rating">Highest Rated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="duration_asc">Shortest Duration</option>
          </select>
        </div>
      </div>

      {/* Multi-Faceted Sidebar + Course Results Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 bg-white rounded-3xl border border-[#e8efe6] p-5 space-y-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0f2317]">
              <SlidersIcon className="w-4 h-4 text-[#164e33]" />
              <span>Multi-Filters</span>
            </div>
            <button
              type="button"
              onClick={clearFilters}
              className="text-[11px] font-bold text-[#164e33] hover:underline cursor-pointer"
            >
              Reset
            </button>
          </div>

          {/* Category Filter */}
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#55695b] block mb-2">
              Category
            </span>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`w-full text-left px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  category === 'all'
                    ? 'bg-[#0f2d1e] text-[#c3f53c]'
                    : 'text-[#354d3e] hover:bg-[#f4f7f2]'
                }`}
              >
                All Categories
              </button>
              {allCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                    category === cat
                      ? 'bg-[#0f2d1e] text-[#c3f53c]'
                      : 'text-[#354d3e] hover:bg-[#f4f7f2]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty Level Filter */}
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#55695b] block mb-2">
              Difficulty
            </span>
            <div className="flex flex-wrap gap-1.5">
              {['all', 'Beginner', 'Intermediate', 'Advanced'].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevel(lvl)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                    level === lvl
                      ? 'bg-[#c3f53c] border-[#0f2d1e] text-[#0f2d1e]'
                      : 'bg-white border-[#dce4d9] text-[#354d3e] hover:bg-[#f4f7f2]'
                  }`}
                >
                  {lvl === 'all' ? 'All Levels' : lvl}
                </button>
              ))}
            </div>
          </div>

          {/* Duration Filter */}
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#55695b] block mb-2">
              Duration
            </span>
            <div className="space-y-1">
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDurationBucket(opt.id)}
                  className={`w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                    durationBucket === opt.id
                      ? 'bg-[#eaf4ec] text-[#0f2d1e] font-bold'
                      : 'text-[#55695b] hover:bg-[#f4f7f2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Price Filter */}
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#55695b] block mb-2">
              Price
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'all', label: 'All' },
                { id: 'free', label: 'Free' },
                { id: 'paid', label: 'Paid' }
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPriceType(p.id)}
                  className={`py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    priceType === p.id
                      ? 'bg-[#0f2d1e] border-[#0f2d1e] text-[#c3f53c]'
                      : 'bg-white border-[#dce4d9] text-[#354d3e] hover:bg-[#f4f7f2]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Results Column */}
        <div className="lg:col-span-9 space-y-4">
          {!compactHeader && (
            <div className="flex items-center justify-between text-xs font-semibold text-[#55695b]">
              <span>
                Showing <strong className="text-[#0f2317]">{courses.length}</strong>{' '}
                {courses.length === 1 ? 'course' : 'courses'}
                {debouncedQuery ? ` matching "${debouncedQuery}"` : ''}
              </span>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {[1, 2].map((skeleton) => (
                <div
                  key={skeleton}
                  className="bg-white rounded-3xl border border-[#e8efe6] p-6 h-56 animate-pulse"
                />
              ))}
            </div>
          ) : courses.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#e8efe6] p-10 text-center space-y-3">
              <p className="text-sm font-bold text-[#0f2317]">
                No courses matched your active search and filters.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 rounded-full bg-[#c3f53c] text-[#0f2d1e] text-xs font-bold cursor-pointer"
              >
                Clear All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {courses.map((course) => {
                const isEnrolled = enrolledCourseIds.has(course._id);
                const lessonTotal =
                  course.lessonCount ??
                  (course.chapters || []).reduce(
                    (sum, ch) => sum + (ch.lessons ? ch.lessons.length : 0),
                    0
                  );
                const durationTotal =
                  course.totalDurationMinutes ??
                  (course.chapters || []).reduce(
                    (sum, ch) =>
                      sum +
                      (ch.lessons || []).reduce(
                        (lSum, l) => lSum + Number(l.durationMinutes || 0),
                        0
                      ),
                    0
                  );

                return (
                  <div
                    key={course._id}
                    className="bg-white rounded-3xl border border-[#e8efe6] p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#164e33] bg-[#eaf4ec] px-2.5 py-1 rounded-full">
                            {course.category}
                          </span>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#354d3e] bg-[#f4f7f2] px-2.5 py-1 rounded-full">
                            {course.level}
                          </span>
                        </div>
                        <span className="text-xs font-extrabold text-[#0f2317]">
                          {course.price > 0 ? `$${course.price}` : 'Free'}
                        </span>
                      </div>

                      <h3 className="text-lg font-extrabold text-[#0f2317] mb-1">
                        {course.title}
                      </h3>
                      <p className="text-xs text-[#55695b] mb-3 line-clamp-2">
                        {course.subtitle ||
                          course.description ||
                          `${course.level} structured curriculum`}
                      </p>

                      {Array.isArray(course.tags) && course.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-3">
                          {course.tags.slice(0, 4).map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#f6faf4] border border-[#e2ece0] text-[#354d3e]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                        <span className="inline-flex items-center gap-1 font-bold text-[#0f2317]">
                          <StarIcon className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                          {course.ratingsCount > 0
                            ? `${Number(course.averageRating || 0).toFixed(1)} (${course.ratingsCount})`
                            : 'New'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <BookIcon className="w-3.5 h-3.5 text-gray-400" />
                          {lessonTotal} lessons
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <ClockIcon className="w-3.5 h-3.5 text-gray-400" />
                          {durationTotal}m
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-[#edf2ea]">
                      <button
                        type="button"
                        onClick={() => setReviewCourse(course)}
                        className="px-3.5 py-2 rounded-full border border-[#dce4d9] hover:bg-[#f4f7f2] text-xs font-bold text-[#0f2317] cursor-pointer"
                      >
                        Reviews ({course.ratingsCount || 0})
                      </button>

                      {isEnrolled ? (
                        <Link
                          to={`/learn/${course._id}`}
                          className="flex-1 bg-[#0f2d1e] hover:bg-[#1a442e] text-white font-bold text-xs py-2 px-4 rounded-full flex items-center justify-center gap-1.5"
                        >
                          <span>Open Classroom</span>
                          <ArrowRightIcon className="w-3.5 h-3.5" />
                        </Link>
                      ) : onEnroll ? (
                        <button
                          type="button"
                          disabled={enrollingId === course._id}
                          onClick={() => onEnroll(course)}
                          className="flex-1 bg-[#c3f53c] hover:bg-[#b0e828] disabled:opacity-60 text-[#0f2d1e] font-bold text-xs py-2 px-4 rounded-full flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span>{enrollingId === course._id ? 'Enrolling...' : 'Enroll Now'}</span>
                          <ArrowRightIcon className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <Link
                          to="/login"
                          className="flex-1 bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] font-bold text-xs py-2 px-4 rounded-full flex items-center justify-center gap-1.5"
                        >
                          <span>Sign in to Enroll</span>
                          <ArrowRightIcon className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Course Reviews & Social Proof Modal */}
      {reviewCourse && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#dce4d9] max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#0f2d1e] text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#c3f53c] block">
                  Verified Course Reviews
                </span>
                <h3 className="text-base font-extrabold">{reviewCourse.title}</h3>
              </div>
              <button
                type="button"
                aria-label="Close reviews modal"
                onClick={() => setReviewCourse(null)}
                className="p-1.5 rounded-full hover:bg-white/10 text-white cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              <CourseReviewsPanel
                courseId={reviewCourse._id}
                courseTitle={reviewCourse.title}
                onMetricsUpdated={({ courseId, averageRating, ratingsCount }) => {
                  setCourses((prev) =>
                    prev.map((c) =>
                      c._id === courseId ? { ...c, averageRating, ratingsCount } : c
                    )
                  );
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
