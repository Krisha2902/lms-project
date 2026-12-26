import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import VideoPlayerViewport from '../components/VideoPlayerViewport';
import ArticleReaderViewport from '../components/ArticleReaderViewport';
import QuizPlayerViewport from '../components/QuizPlayerViewport';
import CertificateModal from '../components/CertificateModal';
import LessonCompanionDrawer from '../components/LessonCompanionDrawer';
import NotificationBell from '../components/NotificationBell';
import CodePlaygroundPanel from '../components/CodePlaygroundPanel';
import CourseReviewsPanel from '../components/CourseReviewsPanel';
import ThemeToggle from '../components/ThemeToggle';
import ErrorBoundary from '../components/ErrorBoundary';
import {
  SparkleIcon,
  PlayIcon,
  CheckIcon,
  LockIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FileTextIcon,
  HelpCircleIcon,
  ClockIcon,
  PanelLeftIcon,
  XIcon,
  ArrowRightIcon,
  AwardIcon,
  TerminalIcon,
  KeyboardIcon,
  StarIcon
} from '../components/Icons';

async function syncLessonCompletionRequest(courseId, lessonId) {
  const startMs = performance.now();
  const res = await api.post('/progress/complete-lesson', { courseId, lessonId });
  const elapsed = Math.max(1, Math.round(performance.now() - startMs));
  return { payload: res.data?.data || {}, elapsed };
}

export default function ClassroomPage() {
  const { courseId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedLessonRef = useRef(searchParams.get('lesson'));
  const pendingCompleteRef = useRef(new Set());

  const [course, setCourse] = useState(null);
  const [progress, setProgress] = useState({
    completedLessonIds: [],
    currentLessonId: null,
    percentage: 0,
    isCompleted: false
  });
  const [activeLessonId, setActiveLessonId] = useState(null);
  const [activeLessonContent, setActiveLessonContent] = useState(null);
  const [contentLoading, setContentLoading] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [expandedChapters, setExpandedChapters] = useState({});

  const handleToggleTheater = () => {
    setTheaterMode((prev) => {
      const next = !prev;
      setDrawerOpen(!next);
      return next;
    });
  };

  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error'
  const [lastSyncMs, setLastSyncMs] = useState(null);
  const [resumedBanner, setResumedBanner] = useState('');
  const [certificate, setCertificate] = useState(null);
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [certLoading, setCertLoading] = useState(false);
  const [certError, setCertError] = useState('');
  const [companionOpen, setCompanionOpen] = useState(false);
  const [companionTab, setCompanionTab] = useState('qa');
  const [currentVideoTime, setCurrentVideoTime] = useState(0);
  const [capturedNoteTimestamp, setCapturedNoteTimestamp] = useState(null);
  const [seekToRequest, setSeekToRequest] = useState(null);
  const [pauseRequest, setPauseRequest] = useState(null);
  const [activeLearners, setActiveLearners] = useState(1);
  const [codeLabOpen, setCodeLabOpen] = useState(false);
  const [reviewsModalOpen, setReviewsModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [videoControlSignal, setVideoControlSignal] = useState(null);
  const nextShortcutHandlerRef = useRef(null);
  const qaRealtimeHandlerRef = useRef(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const syncCurrentLessonCursor = (lessonId) => {
    if (!courseId || !lessonId) return;
    setSearchParams({ lesson: lessonId }, { replace: true });
    setProgress((prev) => ({ ...prev, currentLessonId: lessonId }));
    api.patch('/progress/current-lesson', { courseId, lessonId }).catch(() => {});
  };

  const handleTakeNoteClick = () => {
    setPauseRequest({ nonce: Date.now() });
    setCapturedNoteTimestamp(Math.floor(currentVideoTime || 0));
    setCompanionTab('notes');
    setCompanionOpen(true);
  };

  const handleQuizPassed = (quizPayload) => {
    if (quizPayload?.progress) {
      setProgress({
        completedLessonIds: quizPayload.progress.completedLessonIds || [],
        currentLessonId: quizPayload.progress.currentLessonId || activeLessonId,
        resumeLessonId: quizPayload.progress.currentLessonId || activeLessonId,
        percentage: quizPayload.progress.percentage ?? 0,
        isCompleted: Boolean(quizPayload.progress.isCompleted)
      });
      setSyncStatus('synced');
    }
    if (quizPayload?.certificate) {
      setCertificate(quizPayload.certificate);
    }
    showToast(
      quizPayload?.progress?.isCompleted
        ? 'Quiz passed! Course 100% completed!'
        : 'Quiz passed! Next lesson unlocked.'
    );
  };

  const handleClaimCertificate = async () => {
    setCertModalOpen(true);
    setCertError('');
    if (certificate) return;

    setCertLoading(true);
    try {
      const res = await api.post(`/certificates/claim/${courseId}`);
      setCertificate(res.data?.data?.certificate || null);
    } catch (err) {
      setCertError(
        err.response?.data?.message || 'Could not claim certificate. Ensure progress is 100%.'
      );
    } finally {
      setCertLoading(false);
    }
  };

  // Client-side Optimistic UI + Background Real-Time Sync (< 150ms target)
  const handleCompleteLesson = async () => {
    const targetLessonId = activeLessonId;
    if (!courseId || !targetLessonId || pendingCompleteRef.current.has(targetLessonId)) {
      return;
    }

    pendingCompleteRef.current.add(targetLessonId);
    const prevProgress = progress;
    const prevActiveLessonId = activeLessonId;

    // 1. Instant Optimistic Update (0ms UI response)
    const optimisticSet = new Set(progress.completedLessonIds || []);
    optimisticSet.add(targetLessonId);
    const optimisticIds = Array.from(optimisticSet);
    const totalCount = flatLessons.length || 1;
    const optimisticPct = Math.min(100, Math.round((optimisticIds.length / totalCount) * 100));
    const optimisticDone = optimisticIds.length >= totalCount;
    const optimisticNext = flatLessons.find((l) => !optimisticSet.has(l.lessonId)) || null;
    const optimisticCursor = optimisticNext ? optimisticNext.lessonId : targetLessonId;

    setProgress({
      ...progress,
      completedLessonIds: optimisticIds,
      currentLessonId: optimisticCursor,
      resumeLessonId: optimisticCursor,
      percentage: optimisticPct,
      isCompleted: optimisticDone
    });
    setSyncStatus('syncing');
    setResumedBanner('');

    if (optimisticDone) {
      showToast('Course 100% completed! Syncing progress...');
    } else if (optimisticNext) {
      setActiveLessonId(optimisticNext.lessonId);
      setSearchParams({ lesson: optimisticNext.lessonId }, { replace: true });
    }

    // 2. Background Server Sync & Latency Measurement
    try {
      const { payload, elapsed } = await syncLessonCompletionRequest(
        courseId,
        targetLessonId
      );
      setLastSyncMs(elapsed);

      if (payload.progress) {
        setProgress({
          completedLessonIds: payload.progress.completedLessonIds || optimisticIds,
          currentLessonId: payload.progress.currentLessonId || optimisticCursor,
          resumeLessonId: payload.progress.currentLessonId || optimisticCursor,
          percentage: payload.progress.percentage ?? optimisticPct,
          isCompleted: Boolean(payload.progress.isCompleted)
        });
      }
      if (payload.certificate) {
        setCertificate(payload.certificate);
      }
      setSyncStatus('synced');
    } catch (err) {
      // Roll back optimistic state if prerequisite or server validation rejects completion
      setProgress(prevProgress);
      setActiveLessonId(prevActiveLessonId);
      setSearchParams({ lesson: prevActiveLessonId }, { replace: true });
      setSyncStatus('error');
      showToast(err.response?.data?.message || 'Could not sync completion; reverted change.');
    } finally {
      pendingCompleteRef.current.delete(targetLessonId);
    }
  };

  // Load classroom syllabus & state
  useEffect(() => {
    let active = true;
    const loadClassroom = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await api.get(`/enrollments/classroom/${courseId}`);
        if (!active) return;

        const data = res.data?.data || {};
        const fetchedCourse = data.course;
        const prog = data.progress || {
          completedLessonIds: [],
          currentLessonId: null,
          percentage: 0,
          isCompleted: false
        };

        setCourse(fetchedCourse);
        setProgress(prog);

        // Expand all chapters initially
        const expanded = {};
        const orderedLessons = [];
        (fetchedCourse?.chapters || []).forEach((ch) => {
          expanded[ch.chapterId] = true;
          (ch.lessons || []).forEach((les) => orderedLessons.push(les));
        });
        setExpandedChapters(expanded);

        // Auto-resume: prioritize unlocked URL param -> last incomplete lesson -> first lesson
        const completedSet = new Set(prog.completedLessonIds || []);
        const firstIncompleteIdx = orderedLessons.findIndex(
          (l) => !completedSet.has(l.lessonId)
        );
        const reqId = requestedLessonRef.current;
        const reqIdx = reqId ? orderedLessons.findIndex((l) => l.lessonId === reqId) : -1;
        const isReqUnlocked =
          reqIdx !== -1 &&
          (completedSet.has(reqId) ||
            firstIncompleteIdx === -1 ||
            reqIdx <= firstIncompleteIdx ||
            Boolean(orderedLessons[reqIdx]?.isFreePreview));

        const initialLesson =
          (isReqUnlocked ? orderedLessons[reqIdx] : null) ||
          (prog.resumeLessonId
            ? orderedLessons.find((l) => l.lessonId === prog.resumeLessonId)
            : null) ||
          (firstIncompleteIdx !== -1 ? orderedLessons[firstIncompleteIdx] : null) ||
          orderedLessons.find((l) => l.lessonId === prog.currentLessonId) ||
          orderedLessons[0] ||
          null;

        if (initialLesson) {
          setActiveLessonId(initialLesson.lessonId);
          setSearchParams({ lesson: initialLesson.lessonId }, { replace: true });
          if (completedSet.size > 0 && !prog.isCompleted) {
            setResumedBanner(`Auto-resumed: ${initialLesson.title}`);
          }
        }
      } catch (err) {
        if (!active) return;
        setError(
          err.response?.data?.message || 'Could not open classroom. Make sure you are enrolled.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    loadClassroom();
    return () => {
      active = false;
    };
  }, [courseId, setSearchParams]);

  // Fetch active lesson content securely via enrollment-gated endpoint
  useEffect(() => {
    if (!courseId || !activeLessonId) return;
    let active = true;

    const loadLessonAsset = async () => {
      setContentLoading(true);
      try {
        const res = await api.get(`/courses/${courseId}/lessons/${activeLessonId}/content`);
        if (!active) return;
        setActiveLessonContent(res.data?.data || null);
      } catch {
        if (!active) return;
        setActiveLessonContent(null);
      } finally {
        if (active) setContentLoading(false);
      }
    };

    loadLessonAsset();
    return () => {
      active = false;
    };
  }, [courseId, activeLessonId]);

  // Day 23: Broadcast active module presence heartbeat every 25s
  useEffect(() => {
    if (!courseId || !activeLessonId) return undefined;
    let active = true;

    const sendHeartbeat = () => {
      api
        .post('/realtime/presence/heartbeat', { courseId, lessonId: activeLessonId })
        .then((res) => {
          if (active && typeof res.data?.data?.activeLearners === 'number') {
            setActiveLearners(Math.max(1, res.data.data.activeLearners));
          }
        })
        .catch(() => {});
    };

    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 25000);

    return () => {
      active = false;
      clearInterval(timer);
      api.post('/realtime/presence/leave', { courseId, lessonId: activeLessonId }).catch(() => {});
    };
  }, [courseId, activeLessonId]);

  // Build ordered flat list for linear state checks
  const chapters = course?.chapters || [];
  const flatLessons = [];
  chapters.forEach((ch) => {
    (ch.lessons || []).forEach((les) => {
      flatLessons.push({
        ...les,
        chapterId: ch.chapterId,
        chapterTitle: ch.title,
        chapterOrder: ch.order
      });
    });
  });

  const completedSet = new Set(progress.completedLessonIds || []);

  // Determine linear frontier: first non-completed lesson index is unlocked
  let firstIncompleteIdx = flatLessons.findIndex((l) => !completedSet.has(l.lessonId));
  if (firstIncompleteIdx === -1) {
    firstIncompleteIdx = flatLessons.length;
  }

  const getLessonStatus = (lesson, flatIndex) => {
    if (completedSet.has(lesson.lessonId)) return 'completed';
    if (lesson.lessonId === activeLessonId) return 'active';
    if (flatIndex <= firstIncompleteIdx || lesson.isFreePreview) return 'unlocked';
    return 'locked';
  };

  const handleSelectLesson = (lesson, flatIndex) => {
    const status = getLessonStatus(lesson, flatIndex);
    if (status === 'locked') {
      showToast('Locked: Complete previous lessons first to unlock this module.');
      return;
    }
    setActiveLessonId(lesson.lessonId);
    setResumedBanner('');
    setMobileDrawerOpen(false);
    syncCurrentLessonCursor(lesson.lessonId);
  };

  const activeIndex = flatLessons.findIndex((l) => l.lessonId === activeLessonId);
  const activeLessonMeta = activeIndex >= 0 ? flatLessons[activeIndex] : null;
  const prevLesson = activeIndex > 0 ? flatLessons[activeIndex - 1] : null;
  const nextLesson =
    activeIndex >= 0 && activeIndex < flatLessons.length - 1 ? flatLessons[activeIndex + 1] : null;
  const isNextLocked =
    nextLesson !== null && getLessonStatus(nextLesson, activeIndex + 1) === 'locked';

  useEffect(() => {
    nextShortcutHandlerRef.current = () => {
      if (!nextLesson) return;
      if (isNextLocked) {
        showToast('Locked: Complete this lesson first to unlock the next lesson.');
        return;
      }
      setActiveLessonId(nextLesson.lessonId);
      setResumedBanner('');
      setSearchParams({ lesson: nextLesson.lessonId }, { replace: true });
      setProgress((prev) => ({ ...prev, currentLessonId: nextLesson.lessonId }));
      api.patch('/progress/current-lesson', { courseId, lessonId: nextLesson.lessonId }).catch(() => {});
    };
  }, [courseId, isNextLocked, nextLesson, setSearchParams]);

  // Day 28: Global Classroom Accessibility Keyboard Shortcuts (Space, J, L, M, N, ?)
  useEffect(() => {
    const onKeyDown = (e) => {
      const target = e.target;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setVideoControlSignal({ action: 'togglePlay', nonce: Date.now() });
      } else if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        setVideoControlSignal({ action: 'rewind', nonce: Date.now() });
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        setVideoControlSignal({ action: 'forward', nonce: Date.now() });
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setVideoControlSignal({ action: 'toggleMute', nonce: Date.now() });
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        nextShortcutHandlerRef.current?.();
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShortcutsOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const getTypeIcon = (type) => {
    if (type === 'article') return FileTextIcon;
    if (type === 'quiz') return HelpCircleIcon;
    return PlayIcon;
  };

  const renderCurriculumTree = () => (
    <div className="h-full flex flex-col bg-white">
      <div className="p-4 border-b border-[#edf2ea] flex items-center justify-between">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
            Course Curriculum
          </span>
          <span className="text-xs font-bold text-[#0f2317]">
            {chapters.length} Chapters · {flatLessons.length} Lessons
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
          aria-label="Close curriculum drawer"
        >
          <XIcon className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {chapters.length === 0 ? (
          <div className="p-6 text-center text-xs text-gray-400">
            No chapters published in this course yet.
          </div>
        ) : (
          chapters.map((chapter) => {
            const isOpen = Boolean(expandedChapters[chapter.chapterId]);
            return (
              <div
                key={chapter.chapterId}
                className="rounded-2xl border border-[#edf2ea] overflow-hidden bg-[#fafcf9]"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedChapters((prev) => ({
                      ...prev,
                      [chapter.chapterId]: !prev[chapter.chapterId]
                    }))
                  }
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#f4faee] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#164e33] block">
                      Chapter {chapter.order}
                    </span>
                    <span className="text-xs font-bold text-[#0f2317] line-clamp-1">
                      {chapter.title}
                    </span>
                  </div>
                  {isOpen ? (
                    <ChevronDownIcon className="w-4 h-4 text-gray-500 shrink-0" />
                  ) : (
                    <ChevronRightIcon className="w-4 h-4 text-gray-500 shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="bg-white border-t border-[#edf2ea] divide-y divide-[#f3f6f1]">
                    {(chapter.lessons || []).map((les) => {
                      const flatIdx = flatLessons.findIndex((f) => f.lessonId === les.lessonId);
                      const status = getLessonStatus(les, flatIdx);
                      const isActive = les.lessonId === activeLessonId;
                      const TypeIcon = getTypeIcon(les.contentType);

                      return (
                        <button
                          key={les.lessonId}
                          type="button"
                          onClick={() => handleSelectLesson(les, flatIdx)}
                          className={`w-full px-3.5 py-3 flex items-start gap-3 text-left transition-all cursor-pointer ${
                            isActive
                              ? 'bg-[#0f2d1e] text-white'
                              : status === 'locked'
                              ? 'opacity-60 hover:bg-gray-50'
                              : 'hover:bg-[#f4faee]/70'
                          }`}
                        >
                          {/* Status Badge Icon (Completed / Active Play / Lock) */}
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              status === 'completed'
                                ? 'bg-[#10b981] text-white'
                                : isActive
                                ? 'bg-[#c3f53c] text-[#0f2d1e]'
                                : status === 'locked'
                                ? 'bg-gray-100 text-gray-400'
                                : 'bg-[#eaf4ec] text-[#164e33]'
                            }`}
                          >
                            {status === 'completed' ? (
                              <CheckIcon className="w-3.5 h-3.5" />
                            ) : status === 'locked' ? (
                              <LockIcon className="w-3 h-3" />
                            ) : (
                              <PlayIcon className="w-3 h-3 fill-current ml-0.5" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-xs font-bold leading-snug ${
                                isActive ? 'text-white' : 'text-[#0f2317]'
                              }`}
                            >
                              {les.title}
                            </div>
                            <div
                              className={`text-[10px] mt-1 flex items-center gap-2 ${
                                isActive ? 'text-emerald-200' : 'text-gray-400'
                              }`}
                            >
                              <span className="inline-flex items-center gap-1 capitalize">
                                <TypeIcon className="w-3 h-3" />
                                {les.contentType}
                              </span>
                              <span>·</span>
                              <span>{les.durationMinutes}m</span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[#fafcf9] flex items-center justify-center">
        <div className="text-center">
          <div className="w-9 h-9 rounded-full border-3 border-[#0f2d1e] border-t-[#c3f53c] animate-spin mx-auto mb-3"></div>
          <p className="text-sm font-semibold text-[#354d3e]">Opening classroom...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#fafcf9] flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl border border-[#e8efe6] p-8 sm:p-10 max-w-md w-full text-center shadow-lg">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
            <LockIcon className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-extrabold text-[#0f2317] mb-2">Classroom Locked</h2>
          <p className="text-sm text-[#55695b] mb-6">{error}</p>
          <Link
            to="/dashboard"
            className="bg-[#0f2d1e] hover:bg-[#1a442e] text-white text-sm font-semibold px-6 py-3 rounded-full inline-flex items-center gap-2"
          >
            <span>Back to My Learning</span>
            <ArrowRightIcon className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fafcf9] text-[#0f2317] flex flex-col">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#0f2d1e] text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-emerald-700/50 flex items-center gap-3">
          {toast.startsWith('Locked') || toast.startsWith('Prerequisite') || toast.startsWith('Could not') ? (
            <LockIcon className="w-4 h-4 text-[#c3f53c]" />
          ) : (
            <CheckIcon className="w-4 h-4 text-[#c3f53c]" />
          )}
          <p className="text-xs sm:text-sm font-medium">{toast}</p>
        </div>
      )}

      {/* Distraction-Free Top Classroom Header */}
      <header className="sticky top-0 z-40 h-16 bg-[#0f2d1e] text-white px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/dashboard"
            className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors shrink-0"
          >
            ← Exit
          </Link>

          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className="hidden lg:inline-flex p-1.5 rounded-lg hover:bg-white/10 text-emerald-200 cursor-pointer"
            title={drawerOpen ? 'Hide curriculum drawer' : 'Show curriculum drawer'}
            aria-label="Toggle desktop curriculum drawer"
          >
            <PanelLeftIcon className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="lg:hidden inline-flex p-1.5 rounded-lg hover:bg-white/10 text-emerald-200 cursor-pointer"
            aria-label="Open mobile curriculum drawer"
          >
            <PanelLeftIcon className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SparkleIcon className="w-3.5 h-3.5 fill-[#c3f53c] shrink-0 hidden sm:block" />
              <h1 className="text-sm sm:text-base font-bold truncate">{course?.title}</h1>
            </div>
          </div>
        </div>

        {/* Total Course Progress Bar & Sync State */}
        <div className="flex items-center gap-3 shrink-0">
          {resumedBanner && (
            <span className="hidden xl:inline-flex px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold text-[#c3f53c] max-w-52 truncate">
              {resumedBanner}
            </span>
          )}
          {syncStatus === 'syncing' && (
            <span className="hidden md:inline-flex px-2.5 py-1 rounded-full bg-white/10 text-[10px] font-bold text-emerald-200">
              Syncing...
            </span>
          )}
          {syncStatus === 'synced' && (
            <span className="hidden md:inline-flex px-2.5 py-1 rounded-full bg-[#164e33] text-[10px] font-bold text-[#c3f53c]">
              Synced{lastSyncMs !== null ? ` · ${lastSyncMs}ms` : ''}
            </span>
          )}
          <div className="hidden sm:block w-36 md:w-48">
            <div className="flex items-center justify-between text-[10px] font-bold text-emerald-200 mb-1">
              <span>
                {completedSet.size}/{flatLessons.length} lessons
              </span>
              <span className="text-[#c3f53c]">{progress.percentage || 0}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                style={{ width: `${progress.percentage || 0}%` }}
                className="h-full bg-[#c3f53c] rounded-full transition-all duration-500"
              />
            </div>
          </div>
          <span className="sm:hidden text-xs font-bold text-[#c3f53c]">
            {progress.percentage || 0}%
          </span>
          <span
            title="Live active learners in this lesson module"
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-bold text-emerald-100"
          >
            <span className="w-2 h-2 rounded-full bg-[#c3f53c] animate-pulse" />
            <span>{activeLearners} studying</span>
          </span>
          <button
            type="button"
            onClick={() => setReviewsModalOpen(true)}
            aria-label="Open course ratings and reviews"
            className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <StarIcon className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
            <span className="hidden lg:inline">Reviews</span>
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts guide"
            title="Keyboard Shortcuts (?)"
            className="hidden sm:inline-flex p-2 rounded-full bg-white/10 hover:bg-white/20 text-emerald-100 cursor-pointer transition-colors"
          >
            <KeyboardIcon className="w-4 h-4" />
          </button>
          <ThemeToggle darkSurface />
          <button
            type="button"
            onClick={() => {
              setCompanionTab('qa');
              setCompanionOpen(true);
            }}
            className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <HelpCircleIcon className="w-3.5 h-3.5 text-[#c3f53c]" />
            <span className="hidden md:inline">Q&amp;A · Ask AI</span>
          </button>
          <NotificationBell
            darkSurface
            courseId={courseId}
            lessonId={activeLessonId}
            onRealtimeEvent={(eventName, payload) => {
              if (
                eventName === 'presence:update' &&
                payload?.lessonId === activeLessonId &&
                typeof payload?.activeLearners === 'number'
              ) {
                setActiveLearners(Math.max(1, payload.activeLearners));
              } else if (eventName === 'qa:update' && payload?.lessonId === activeLessonId) {
                qaRealtimeHandlerRef.current?.(payload);
              } else if (eventName === 'announcement:new' && payload?.announcement?.title) {
                showToast(`Announcement: ${payload.announcement.title}`);
              } else if (eventName === 'notification:new' && payload?.notification?.title) {
                showToast(payload.notification.title);
              }
            }}
          />
          {(progress.isCompleted || progress.percentage === 100) && (
            <button
              type="button"
              onClick={handleClaimCertificate}
              className="px-3.5 py-1.5 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
            >
              <AwardIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {certificate ? 'View Certificate' : 'Claim Certificate'}
              </span>
              <span className="sm:hidden">Cert</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex relative overflow-hidden">
        {/* Desktop Collapsible Curriculum Drawer */}
        {drawerOpen && (
          <aside className="hidden lg:block w-80 xl:w-96 border-r border-[#edf2ea] shrink-0 h-[calc(100vh-4rem)] sticky top-16">
            {renderCurriculumTree()}
          </aside>
        )}

        {/* Mobile Slide-Over Curriculum Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />
            <aside className="relative z-10 w-80 max-w-[85vw] h-full shadow-2xl">
              {renderCurriculumTree()}
            </aside>
          </div>
        )}

        {/* Center Dynamic Content Viewport */}
        <main className="flex-1 overflow-y-auto p-5 sm:p-8 lg:p-10">
          <div className={`${theaterMode ? 'max-w-6xl' : 'max-w-4xl'} mx-auto space-y-6 transition-all duration-300`}>
            {!activeLessonMeta ? (
              <div className="bg-white rounded-3xl border border-[#e8efe6] p-12 text-center">
                <h2 className="text-xl font-bold text-[#0f2317] mb-2">
                  Curriculum Coming Soon
                </h2>
                <p className="text-sm text-[#55695b]">
                  This course does not have any lessons published yet.
                </p>
              </div>
            ) : (
              <>
                {(progress.isCompleted || progress.percentage === 100) && (
                  <div className="rounded-3xl bg-[#0f2d1e] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md border border-emerald-700/40">
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-2xl bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center shrink-0">
                        <AwardIcon className="w-6 h-6" />
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#c3f53c] block">
                          100% Course Completed
                        </span>
                        <h3 className="text-sm sm:text-base font-extrabold">
                          Your verified Certificate of Completion is ready to claim.
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClaimCertificate}
                      className="px-5 py-2.5 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shrink-0 cursor-pointer"
                    >
                      <AwardIcon className="w-4 h-4" />
                      <span>{certificate ? 'View Certificate' : 'Claim Certificate'}</span>
                    </button>
                  </div>
                )}

                {/* Lesson Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e33] block mb-1">
                      Chapter {activeLessonMeta.chapterOrder}: {activeLessonMeta.chapterTitle}
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0f2317] tracking-tight">
                      {activeLessonMeta.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-3 py-1 rounded-full bg-[#eaf4ec] text-[#164e33] text-xs font-bold capitalize">
                      {activeLessonMeta.contentType}
                    </span>
                    <span className="px-3 py-1 rounded-full bg-white border border-[#e2e8e0] text-xs font-semibold text-gray-600 inline-flex items-center gap-1">
                      <ClockIcon className="w-3.5 h-3.5" />
                      {activeLessonMeta.durationMinutes}m
                    </span>
                    {activeLessonContent?.lesson?.assetProtected && (
                      <span
                        title={
                          activeLessonContent?.lesson?.playback?.expiresAt
                            ? `Signed link expires at ${new Date(
                                activeLessonContent.lesson.playback.expiresAt
                              ).toLocaleTimeString()}`
                            : 'Enrollment-gated asset'
                        }
                        className="px-3 py-1 rounded-full bg-[#f1f8ed] border border-[#cde3c3] text-[11px] font-bold text-[#14532d]"
                      >
                        Signed Stream
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setCodeLabOpen((prev) => !prev)}
                      className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors border ${
                        codeLabOpen
                          ? 'bg-[#c3f53c] border-[#0f2d1e] text-[#0f2d1e]'
                          : 'bg-white border-[#dce4d9] text-[#0f2317] hover:bg-[#f4f7f2]'
                      }`}
                    >
                      <TerminalIcon className="w-3 h-3" />
                      <span>{codeLabOpen ? 'Hide Code Lab' : 'Code Lab'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTakeNoteClick}
                      className="px-3 py-1 rounded-full bg-[#eaf4ec] hover:bg-[#d8ecd9] border border-[#cde3c3] text-[#0f2d1e] text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <FileTextIcon className="w-3 h-3" />
                      <span>Take Note</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCompanionTab('ai');
                        setCompanionOpen(true);
                      }}
                      className="px-3 py-1 rounded-full bg-[#0f2d1e] hover:bg-[#1a442e] text-[#c3f53c] text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <SparkleIcon className="w-3 h-3 fill-[#c3f53c]" />
                      <span>Ask Luma AI</span>
                    </button>
                  </div>
                </div>

                {/* Dynamic Content Stage Protected by ErrorBoundary */}
                <div className="bg-white rounded-3xl border border-[#e8efe6] overflow-hidden shadow-sm">
                  <ErrorBoundary
                    compact
                    resetKey={activeLessonId}
                    fallbackTitle="Content Viewport Error"
                    fallbackMessage="This lesson viewport encountered an unexpected error. Switch lessons or click Try Again."
                  >
                    {contentLoading ? (
                      <div className="h-72 sm:h-96 flex items-center justify-center bg-[#0c251b] text-white">
                        <div className="text-center">
                          <div className="w-8 h-8 rounded-full border-3 border-white/20 border-t-[#c3f53c] animate-spin mx-auto mb-3"></div>
                          <p className="text-xs text-emerald-200">Loading lesson content...</p>
                        </div>
                      </div>
                    ) : activeLessonMeta.contentType === 'video' ? (
                      <VideoPlayerViewport
                        key={activeLessonId}
                        videoUrl={activeLessonContent?.lesson?.videoUrl || ''}
                        playback={activeLessonContent?.lesson?.playback || null}
                        title={activeLessonMeta.title}
                        theaterMode={theaterMode}
                        onToggleTheater={handleToggleTheater}
                        onTimeUpdateSeconds={setCurrentVideoTime}
                        seekToRequest={seekToRequest}
                        pauseRequest={pauseRequest}
                        controlSignal={videoControlSignal}
                      />
                    ) : activeLessonMeta.contentType === 'article' ? (
                      <ArticleReaderViewport
                        key={activeLessonId}
                        title={activeLessonMeta.title}
                        content={activeLessonContent?.lesson?.textContent || ''}
                        durationMinutes={activeLessonMeta.durationMinutes}
                      />
                    ) : (
                      <QuizPlayerViewport
                        key={activeLessonId}
                        courseId={courseId}
                        lessonId={activeLessonId}
                        title={activeLessonMeta.title}
                        instructions={activeLessonContent?.lesson?.textContent || ''}
                        quiz={activeLessonContent?.lesson?.quiz || null}
                        isAlreadyCompleted={completedSet.has(activeLessonId)}
                        hasNextLesson={Boolean(nextLesson)}
                        onQuizPassed={handleQuizPassed}
                        onContinueNext={() => {
                          if (!nextLesson) return;
                          setActiveLessonId(nextLesson.lessonId);
                          setResumedBanner('');
                          syncCurrentLessonCursor(nextLesson.lessonId);
                        }}
                      />
                    )}
                  </ErrorBoundary>
                </div>

                {/* Day 28: Zero-Server-Risk In-Browser Code Playground */}
                {(codeLabOpen || activeLessonContent?.lesson?.codePlayground?.enabled) && (
                  <CodePlaygroundPanel
                    key={activeLessonId}
                    playgroundConfig={activeLessonContent?.lesson?.codePlayground || null}
                    lessonTitle={activeLessonMeta.title}
                  />
                )}

                {/* Bottom Lesson Stepper Bar */}
                <div className="bg-white rounded-2xl border border-[#e8efe6] p-4 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={!prevLesson}
                    onClick={() => {
                      if (!prevLesson) return;
                      setActiveLessonId(prevLesson.lessonId);
                      setResumedBanner('');
                      syncCurrentLessonCursor(prevLesson.lessonId);
                    }}
                    className="px-4 py-2 rounded-full border border-[#dce4d9] text-xs sm:text-sm font-semibold text-[#0f2317] hover:bg-[#f4f7f2] disabled:opacity-40 cursor-pointer"
                  >
                    ← Previous Lesson
                  </button>

                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-gray-500">
                      Lesson {activeIndex + 1} of {flatLessons.length}
                    </span>

                    {completedSet.has(activeLessonId) ? (
                      <span className="px-4 py-2 rounded-full bg-[#eaf7e2] border border-[#c8e7b5] text-[#14532d] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5">
                        <CheckIcon className="w-4 h-4" />
                        <span>Completed</span>
                      </span>
                    ) : activeLessonMeta.contentType === 'quiz' &&
                      (activeLessonContent?.lesson?.quiz?.questions?.length || 0) > 0 ? (
                      <span className="px-4 py-2 rounded-full bg-[#ede9fe] text-[#6d28d9] text-xs font-bold">
                        Pass Quiz to Complete
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleCompleteLesson}
                        className="px-5 py-2 rounded-full bg-[#c3f53c] hover:bg-[#b5eb2a] text-[#0f2d1e] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <CheckIcon className="w-4 h-4" />
                        <span>
                          {nextLesson ? 'Mark Complete & Continue' : 'Complete Course'}
                        </span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!nextLesson}
                    onClick={() => {
                      if (!nextLesson) return;
                      if (isNextLocked) {
                        showToast('Locked: Complete this lesson first to unlock the next lesson.');
                        return;
                      }
                      setActiveLessonId(nextLesson.lessonId);
                      setResumedBanner('');
                      syncCurrentLessonCursor(nextLesson.lessonId);
                    }}
                    className={`px-5 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-40 ${
                      isNextLocked
                        ? 'bg-gray-100 text-gray-500'
                        : 'bg-[#0f2d1e] hover:bg-[#1a442e] text-white'
                    }`}
                  >
                    {isNextLocked && <LockIcon className="w-3.5 h-3.5" />}
                    <span>Next Lesson →</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </main>
      </div>

      {certModalOpen && (
        <CertificateModal
          certificate={certificate}
          loading={certLoading}
          error={certError}
          onClose={() => setCertModalOpen(false)}
        />
      )}

      {activeLessonId && (
        <LessonCompanionDrawer
          isOpen={companionOpen}
          activeTab={companionTab}
          onTabChange={setCompanionTab}
          courseId={courseId}
          lessonId={activeLessonId}
          lessonTitle={activeLessonMeta?.title || 'Current Lesson'}
          currentVideoTime={currentVideoTime}
          capturedTimestamp={capturedNoteTimestamp}
          registerQaListener={(fn) => {
            qaRealtimeHandlerRef.current = fn;
          }}
          onSeekVideo={(seconds) => {
            setSeekToRequest({ seconds, nonce: Date.now() });
            showToast(`Jumped to ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
          }}
          onClose={() => setCompanionOpen(false)}
        />
      )}

      {/* Day 27: Course Reviews & Verified Rating Modal */}
      {reviewsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#dce4d9] max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#0f2d1e] text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#c3f53c] block">
                  Verified Reviews &amp; Ratings
                </span>
                <h3 className="text-base font-extrabold">{course?.title || 'Course Reviews'}</h3>
              </div>
              <button
                type="button"
                aria-label="Close reviews modal"
                onClick={() => setReviewsModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-white cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              <CourseReviewsPanel courseId={courseId} courseTitle={course?.title} />
            </div>
          </div>
        </div>
      )}

      {/* Day 28: Accessibility Keyboard Shortcuts Cheat-Sheet */}
      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Classroom Keyboard Shortcuts"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl border border-[#dce4d9] max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#0f2d1e] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyboardIcon className="w-4 h-4 text-[#c3f53c]" />
                <h3 className="text-sm font-extrabold">Classroom Keyboard Shortcuts</h3>
              </div>
              <button
                type="button"
                aria-label="Close shortcuts guide"
                onClick={() => setShortcutsOpen(false)}
                className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-2.5 text-xs">
              {[
                ['Space', 'Play / Pause video player'],
                ['J', 'Rewind 10 seconds'],
                ['L', 'Fast-forward 10 seconds'],
                ['M', 'Mute / Unmute audio'],
                ['N', 'Go to Next unlocked lesson'],
                ['?', 'Toggle this shortcuts panel']
              ].map(([keyLabel, desc]) => (
                <div
                  key={keyLabel}
                  className="flex items-center justify-between py-1.5 border-b border-[#edf2ea] last:border-b-0"
                >
                  <span className="text-[#4b5f51] font-medium">{desc}</span>
                  <kbd className="px-2.5 py-1 rounded-lg bg-[#eaf4ec] border border-[#cde3c3] font-mono font-bold text-[#0f2d1e]">
                    {keyLabel}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
