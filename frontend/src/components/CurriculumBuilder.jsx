import React, { useState, useEffect } from 'react';
import api from '../services/api';
import QuizBuilderModal from './QuizBuilderModal';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  TrashIcon,
  EditIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  PlayIcon,
  FileTextIcon,
  HelpCircleIcon,
  GripIcon,
  CheckIcon,
  ClockIcon,
  SparkleIcon
} from './Icons';

const createId = (prefix) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

const reindexChapters = (list) =>
  list.map((ch, idx) => ({
    ...ch,
    order: idx + 1,
    lessons: (ch.lessons || []).map((les, lIdx) => ({
      ...les,
      order: lIdx + 1
    }))
  }));

// 3-Chapter, 10-Lesson Sample Template for instant verification & quick-start
const SAMPLE_CURRICULUM = () =>
  reindexChapters([
    {
      chapterId: createId('ch'),
      title: 'Chapter 1: Foundations & Core Mental Models',
      summary: 'Build a rock-solid foundation before writing production code.',
      lessons: [
        {
          lessonId: createId('les'),
          title: 'Course Overview & Learning Roadmap',
          contentType: 'video',
          videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
          textContent: '',
          durationMinutes: 6,
          isFreePreview: true
        },
        {
          lessonId: createId('les'),
          title: 'Setting Up Your Workspace & Tooling',
          contentType: 'article',
          videoUrl: '',
          textContent: 'Step-by-step setup guide for Node.js, Vite, and VS Code extensions.',
          durationMinutes: 10,
          isFreePreview: true
        },
        {
          lessonId: createId('les'),
          title: 'Core Architecture Principles',
          contentType: 'video',
          videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
          textContent: '',
          durationMinutes: 14,
          isFreePreview: false
        },
        {
          lessonId: createId('les'),
          title: 'Module 1 Checkpoint Quiz',
          contentType: 'quiz',
          videoUrl: '',
          textContent: 'Checkpoint quiz covering core architecture and foundational tooling.',
          durationMinutes: 8,
          isFreePreview: false,
          quiz: {
            passingScorePercentage: 80,
            maxAttemptsAllowed: 3,
            questions: [
              {
                questionId: createId('q'),
                questionText: 'Which command builds a Vite React bundle for production?',
                options: ['npm run build', 'npm run dev', 'node server.js', 'git status'],
                correctOptionIndex: 0,
                explanation: 'npm run build invokes Vite production bundling.'
              },
              {
                questionId: createId('q'),
                questionText: 'What HTTP status code represents missing or invalid JWT authentication?',
                options: ['200', '401', '404', '500'],
                correctOptionIndex: 1,
                explanation: '401 Unauthorized is returned when authentication credentials fail.'
              }
            ]
          }
        }
      ]
    },
    {
      chapterId: createId('ch'),
      title: 'Chapter 2: Building Modular Components & State',
      summary: 'Master composition patterns, reactive state, and form validation.',
      lessons: [
        {
          lessonId: createId('les'),
          title: 'Designing Reusable Component APIs',
          contentType: 'video',
          videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
          textContent: '',
          durationMinutes: 18,
          isFreePreview: false
        },
        {
          lessonId: createId('les'),
          title: 'Managing Complex Nested State',
          contentType: 'video',
          videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
          textContent: '',
          durationMinutes: 22,
          isFreePreview: false
        },
        {
          lessonId: createId('les'),
          title: 'State Immutability Cheat Sheet',
          contentType: 'article',
          videoUrl: '',
          textContent: 'Reference notes on updating deeply nested arrays without mutating state.',
          durationMinutes: 7,
          isFreePreview: false
        }
      ]
    },
    {
      chapterId: createId('ch'),
      title: 'Chapter 3: Performance, Testing & Ship',
      summary: 'Optimize latency under 200ms and deploy with confidence.',
      lessons: [
        {
          lessonId: createId('les'),
          title: 'Profiling & Optimizing Render Cycles',
          contentType: 'video',
          videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
          textContent: '',
          durationMinutes: 16,
          isFreePreview: false
        },
        {
          lessonId: createId('les'),
          title: 'Writing End-to-End Verification Flows',
          contentType: 'article',
          videoUrl: '',
          textContent: 'Checklist for automated API and UI regression verification.',
          durationMinutes: 12,
          isFreePreview: false
        },
        {
          lessonId: createId('les'),
          title: 'Final Capstone Assessment',
          contentType: 'quiz',
          videoUrl: '',
          textContent: 'Final evaluation quiz required to unlock your completion certificate.',
          durationMinutes: 15,
          isFreePreview: false,
          quiz: {
            passingScorePercentage: 80,
            maxAttemptsAllowed: 3,
            questions: [
              {
                questionId: createId('q'),
                questionText: 'Which Mongoose feature ensures updates target a specific nested subdocument without modifying siblings?',
                options: ['arrayFilters with $set', 'dropCollection', 'findAndDelete', 'populate'],
                correctOptionIndex: 0,
                explanation: 'arrayFilters lets $set pinpoint an exact nested lesson inside chapters.'
              },
              {
                questionId: createId('q'),
                questionText: 'Why does ProgressService use $addToSet for completedLessons?',
                options: ['To delete old chapters', 'To prevent duplicate lesson completions', 'To bypass JWT checks', 'To sort courses alphabetically'],
                correctOptionIndex: 1,
                explanation: '$addToSet prevents duplicate completion entries even under concurrent calls.'
              }
            ]
          }
        }
      ]
    }
  ]);

const EMPTY_LESSON_FORM = {
  title: '',
  contentType: 'video',
  videoUrl: '',
  textContent: '',
  durationMinutes: 10,
  isFreePreview: false,
  quiz: null
};

export default function CurriculumBuilder({
  courseId = 'draft',
  initialChapters = [],
  onChaptersChange
}) {
  const storageKey = `luma_curriculum_draft_${courseId}`;
  const isRemoteCourse = Boolean(courseId && courseId !== 'draft');

  const [chapters, setChapters] = useState(() => {
    if (initialChapters && initialChapters.length > 0) {
      return reindexChapters(initialChapters);
    }
    if (!isRemoteCourse) {
      try {
        const cached = localStorage.getItem(storageKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return reindexChapters(parsed);
          }
        }
      } catch {
        // Ignore invalid local draft cache
      }
    }
    return [];
  });

  const [syncState, setSyncState] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const [syncError, setSyncError] = useState('');

  // Track expanded chapter IDs
  const [expandedChapters, setExpandedChapters] = useState(() =>
    chapters.reduce((acc, ch) => ({ ...acc, [ch.chapterId]: true }), {})
  );

  // Add Chapter form state
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newChapterSummary, setNewChapterSummary] = useState('');
  const [chapterError, setChapterError] = useState('');

  // Inline Edit Chapter state
  const [editingChapterId, setEditingChapterId] = useState(null);
  const [editChapterTitle, setEditChapterTitle] = useState('');
  const [editChapterSummary, setEditChapterSummary] = useState('');

  // Lesson Drawer / Editor state (either adding to chapterId OR editing existing lessonId)
  const [lessonEditorTarget, setLessonEditorTarget] = useState(null); // { chapterId, lessonId: null | string }
  const [lessonForm, setLessonForm] = useState(EMPTY_LESSON_FORM);
  const [lessonError, setLessonError] = useState('');

  // Day 16 Quiz Creation Modal state
  const [quizModalTarget, setQuizModalTarget] = useState(null);
  const [savingQuiz, setSavingQuiz] = useState(false);

  // Drag-and-drop tracking
  const [draggedChapterIdx, setDraggedChapterIdx] = useState(null);
  const [draggedLesson, setDraggedLesson] = useState(null); // { chapterId, index }

  // Sync to parent and localStorage
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(chapters));
    } catch {
      // Ignore storage quota issues
    }
    if (onChaptersChange) {
      onChaptersChange(chapters);
    }
  }, [chapters, storageKey, onChaptersChange]);

  // Computed metrics
  const totalChapters = chapters.length;
  const allLessons = chapters.flatMap((c) => c.lessons || []);
  const totalLessons = allLessons.length;
  const totalMinutes = allLessons.reduce((sum, l) => sum + (Number(l.durationMinutes) || 0), 0);
  const videoCount = allLessons.filter((l) => l.contentType === 'video').length;
  const articleCount = allLessons.filter((l) => l.contentType === 'article').length;
  const quizCount = allLessons.filter((l) => l.contentType === 'quiz').length;

  const toggleChapter = (chapterId) => {
    setExpandedChapters((prev) => ({ ...prev, [chapterId]: !prev[chapterId] }));
  };

  const expandAll = (open) => {
    const next = {};
    chapters.forEach((c) => {
      next[c.chapterId] = open;
    });
    setExpandedChapters(next);
  };

  // --- Chapter Operations (Atomic Backend Sync when isRemoteCourse) ---
  const runRemoteMutation = async (requestFn) => {
    if (!isRemoteCourse) return null;
    setSyncState('saving');
    setSyncError('');
    try {
      const res = await requestFn();
      setSyncState('saved');
      return res;
    } catch (err) {
      setSyncState('error');
      setSyncError(err.response?.data?.message || 'Failed to save change to database.');
      return null;
    }
  };

  const handleAddChapter = async (e) => {
    e.preventDefault();
    setChapterError('');
    const cleanTitle = newChapterTitle.trim();
    if (!cleanTitle) {
      setChapterError('Chapter title cannot be empty.');
      return;
    }
    const cleanSummary = newChapterSummary.trim();

    if (isRemoteCourse) {
      const res = await runRemoteMutation(() =>
        api.post(`/courses/${courseId}/chapters`, {
          title: cleanTitle,
          summary: cleanSummary
        })
      );
      if (res?.data?.data?.chapters) {
        const nextChapters = reindexChapters(res.data.data.chapters);
        const createdId = res.data.data.chapter?.chapterId;
        setChapters(nextChapters);
        if (createdId) {
          setExpandedChapters((prev) => ({ ...prev, [createdId]: true }));
        }
        setNewChapterTitle('');
        setNewChapterSummary('');
      }
      return;
    }

    const newId = createId('ch');
    setChapters((prev) =>
      reindexChapters([
        ...prev,
        {
          chapterId: newId,
          title: cleanTitle,
          summary: cleanSummary,
          lessons: []
        }
      ])
    );
    setExpandedChapters((prev) => ({ ...prev, [newId]: true }));
    setNewChapterTitle('');
    setNewChapterSummary('');
  };

  const startEditChapter = (ch) => {
    setEditingChapterId(ch.chapterId);
    setEditChapterTitle(ch.title);
    setEditChapterSummary(ch.summary || '');
  };

  const saveEditChapter = async (chapterId) => {
    setChapterError('');
    const clean = editChapterTitle.trim();
    if (!clean) {
      setChapterError('Chapter title cannot be empty.');
      return;
    }
    const cleanSummary = editChapterSummary.trim();

    setChapters((prev) =>
      prev.map((ch) =>
        ch.chapterId === chapterId
          ? { ...ch, title: clean, summary: cleanSummary }
          : ch
      )
    );
    setEditingChapterId(null);

    if (isRemoteCourse) {
      const res = await runRemoteMutation(() =>
        api.put(`/courses/${courseId}/chapters/${chapterId}`, {
          title: clean,
          summary: cleanSummary
        })
      );
      if (res?.data?.data?.chapters) {
        setChapters(reindexChapters(res.data.data.chapters));
      }
    }
  };

  const deleteChapter = async (chapterId) => {
    setChapters((prev) => reindexChapters(prev.filter((ch) => ch.chapterId !== chapterId)));
    if (lessonEditorTarget?.chapterId === chapterId) {
      setLessonEditorTarget(null);
    }

    if (isRemoteCourse) {
      const res = await runRemoteMutation(() =>
        api.delete(`/courses/${courseId}/chapters/${chapterId}`)
      );
      if (res?.data?.data?.chapters) {
        setChapters(reindexChapters(res.data.data.chapters));
      }
    }
  };

  const persistOrder = async (nextChapters) => {
    if (!isRemoteCourse) return;
    await runRemoteMutation(() =>
      api.put(`/courses/${courseId}/curriculum/reorder`, { chapters: nextChapters })
    );
  };

  const moveChapter = (index, direction) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= chapters.length) return;
    const copy = [...chapters];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const next = reindexChapters(copy);
    setChapters(next);
    persistOrder(next);
  };

  const handleChapterDrop = (dropIdx) => {
    if (draggedChapterIdx === null || draggedChapterIdx === dropIdx) {
      setDraggedChapterIdx(null);
      return;
    }
    const copy = [...chapters];
    const [moved] = copy.splice(draggedChapterIdx, 1);
    copy.splice(dropIdx, 0, moved);
    const next = reindexChapters(copy);
    setChapters(next);
    setDraggedChapterIdx(null);
    persistOrder(next);
  };

  // --- Lesson Operations ---
  const openAddLesson = (chapterId) => {
    setExpandedChapters((prev) => ({ ...prev, [chapterId]: true }));
    setLessonEditorTarget({ chapterId, lessonId: null });
    setLessonForm(EMPTY_LESSON_FORM);
    setLessonError('');
  };

  const openEditLesson = (chapterId, lesson) => {
    setLessonEditorTarget({ chapterId, lessonId: lesson.lessonId });
    setLessonForm({
      title: lesson.title,
      contentType: lesson.contentType || 'video',
      videoUrl: lesson.videoUrl || '',
      textContent: lesson.textContent || '',
      durationMinutes: lesson.durationMinutes ?? 10,
      isFreePreview: Boolean(lesson.isFreePreview),
      quiz: lesson.quiz || null
    });
    setLessonError('');
  };

  const openLessonQuizModal = (chapterId, lesson) => {
    setQuizModalTarget({
      mode: 'lesson',
      chapterId,
      lessonId: lesson.lessonId,
      title: lesson.title,
      quiz: lesson.quiz || null
    });
  };

  const handleSaveQuizModal = async (quizPayload) => {
    if (!quizModalTarget) return;

    if (quizModalTarget.mode === 'form') {
      setLessonForm((prev) => ({
        ...prev,
        contentType: 'quiz',
        quiz: quizPayload
      }));
      setQuizModalTarget(null);
      return;
    }

    const { chapterId, lessonId } = quizModalTarget;
    if (isRemoteCourse) {
      setSavingQuiz(true);
      const res = await runRemoteMutation(() =>
        api.put(`/courses/${courseId}/chapters/${chapterId}/lessons/${lessonId}/quiz`, quizPayload)
      );
      setSavingQuiz(false);
      if (res?.data?.data?.chapters) {
        setChapters(reindexChapters(res.data.data.chapters));
        if (
          lessonEditorTarget?.chapterId === chapterId &&
          lessonEditorTarget?.lessonId === lessonId
        ) {
          setLessonForm((prev) => ({ ...prev, contentType: 'quiz', quiz: res.data.data.quiz || quizPayload }));
        }
        setQuizModalTarget(null);
      }
      return;
    }

    setChapters((prev) =>
      reindexChapters(
        prev.map((ch) =>
          ch.chapterId === chapterId
            ? {
                ...ch,
                lessons: (ch.lessons || []).map((les) =>
                  les.lessonId === lessonId
                    ? { ...les, contentType: 'quiz', quiz: quizPayload }
                    : les
                )
              }
            : ch
        )
      )
    );
    setQuizModalTarget(null);
  };

  const handleSaveLesson = async (e) => {
    e.preventDefault();
    if (!lessonEditorTarget) return;
    setLessonError('');

    const cleanTitle = lessonForm.title.trim();
    if (!cleanTitle) {
      setLessonError('Lesson title is required.');
      return;
    }

    const parsedDuration = Number(lessonForm.durationMinutes);
    if (Number.isNaN(parsedDuration) || parsedDuration < 1) {
      setLessonError('Duration must be at least 1 minute.');
      return;
    }

    if (
      lessonForm.contentType === 'video' &&
      lessonForm.videoUrl.trim() !== '' &&
      !/^https?:\/\/.+/i.test(lessonForm.videoUrl.trim())
    ) {
      setLessonError('Video URL must start with http:// or https://');
      return;
    }

    const { chapterId, lessonId } = lessonEditorTarget;
    const payload = {
      title: cleanTitle,
      contentType: lessonForm.contentType,
      videoUrl: lessonForm.contentType === 'video' ? lessonForm.videoUrl.trim() : '',
      textContent: lessonForm.contentType !== 'video' ? lessonForm.textContent.trim() : '',
      durationMinutes: parsedDuration,
      isFreePreview: Boolean(lessonForm.isFreePreview),
      ...(lessonForm.contentType === 'quiz' && lessonForm.quiz
        ? { quiz: lessonForm.quiz }
        : {})
    };

    if (isRemoteCourse) {
      const res = lessonId
        ? await runRemoteMutation(() =>
            api.put(`/courses/${courseId}/chapters/${chapterId}/lessons/${lessonId}`, payload)
          )
        : await runRemoteMutation(() =>
            api.post(`/courses/${courseId}/chapters/${chapterId}/lessons`, payload)
          );

      if (res?.data?.data?.chapters) {
        setChapters(reindexChapters(res.data.data.chapters));
        setLessonEditorTarget(null);
        setLessonForm(EMPTY_LESSON_FORM);
      }
      return;
    }

    setChapters((prev) =>
      reindexChapters(
        prev.map((ch) => {
          if (ch.chapterId !== chapterId) return ch;
          const existingLessons = ch.lessons || [];

          if (lessonId) {
            return {
              ...ch,
              lessons: existingLessons.map((les) =>
                les.lessonId === lessonId ? { ...les, ...payload } : les
              )
            };
          }

          return {
            ...ch,
            lessons: [
              ...existingLessons,
              {
                lessonId: createId('les'),
                ...payload
              }
            ]
          };
        })
      )
    );

    setLessonEditorTarget(null);
    setLessonForm(EMPTY_LESSON_FORM);
  };

  const deleteLesson = async (chapterId, lessonId) => {
    setChapters((prev) =>
      reindexChapters(
        prev.map((ch) =>
          ch.chapterId === chapterId
            ? { ...ch, lessons: (ch.lessons || []).filter((l) => l.lessonId !== lessonId) }
            : ch
        )
      )
    );
    if (lessonEditorTarget?.lessonId === lessonId) {
      setLessonEditorTarget(null);
    }

    if (isRemoteCourse) {
      const res = await runRemoteMutation(() =>
        api.delete(`/courses/${courseId}/chapters/${chapterId}/lessons/${lessonId}`)
      );
      if (res?.data?.data?.chapters) {
        setChapters(reindexChapters(res.data.data.chapters));
      }
    }
  };

  const moveLesson = (chapterId, index, direction) => {
    const next = reindexChapters(
      chapters.map((ch) => {
        if (ch.chapterId !== chapterId) return ch;
        const list = [...(ch.lessons || [])];
        const targetIdx = index + direction;
        if (targetIdx < 0 || targetIdx >= list.length) return ch;
        const [moved] = list.splice(index, 1);
        list.splice(targetIdx, 0, moved);
        return { ...ch, lessons: list };
      })
    );
    setChapters(next);
    persistOrder(next);
  };

  const handleLessonDrop = (chapterId, dropIdx) => {
    if (!draggedLesson || draggedLesson.chapterId !== chapterId || draggedLesson.index === dropIdx) {
      setDraggedLesson(null);
      return;
    }
    const next = reindexChapters(
      chapters.map((ch) => {
        if (ch.chapterId !== chapterId) return ch;
        const list = [...(ch.lessons || [])];
        const [moved] = list.splice(draggedLesson.index, 1);
        list.splice(dropIdx, 0, moved);
        return { ...ch, lessons: list };
      })
    );
    setChapters(next);
    setDraggedLesson(null);
    persistOrder(next);
  };

  const loadSampleCurriculum = async () => {
    const sample = SAMPLE_CURRICULUM();
    setChapters(sample);
    const expanded = {};
    sample.forEach((c) => {
      expanded[c.chapterId] = true;
    });
    setExpandedChapters(expanded);
    setLessonEditorTarget(null);
    if (isRemoteCourse) {
      await persistOrder(sample);
    }
  };

  const getLessonBadge = (type) => {
    if (type === 'article') {
      return {
        label: 'Article',
        Icon: FileTextIcon,
        style: 'bg-sky-50 text-sky-700 border-sky-200'
      };
    }
    if (type === 'quiz') {
      return {
        label: 'Quiz',
        Icon: HelpCircleIcon,
        style: 'bg-[#ede9fe] text-[#7c3aed] border-purple-200'
      };
    }
    return {
      label: 'Video',
      Icon: PlayIcon,
      style: 'bg-[#eaf4ec] text-[#164e33] border-[#d2e8d6]'
    };
  };

  return (
    <div className="space-y-6">
      {syncError && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 font-medium">
          {syncError}
        </div>
      )}

      {/* Top Curriculum Telemetry & Quick Actions Bar */}
      <div className="bg-white rounded-3xl border border-[#e8efe6] p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          {isRemoteCourse && syncState !== 'idle' && (
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                syncState === 'saving'
                  ? 'bg-amber-50 text-amber-700'
                  : syncState === 'error'
                  ? 'bg-red-50 text-red-700'
                  : 'bg-[#eaf4ec] text-[#164e33]'
              }`}
            >
              {syncState === 'saving'
                ? 'Saving atomically...'
                : syncState === 'error'
                ? 'Sync error'
                : '✓ Saved to DB'}
            </span>
          )}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0f2d1e] text-[#c3f53c] flex items-center justify-center font-extrabold text-sm">
              {totalChapters}
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                Chapters
              </span>
              <span className="text-xs font-bold text-[#0f2317]">Structured Modules</span>
            </div>
          </div>

          <div className="h-7 w-px bg-[#edf2ea] hidden sm:block" />

          <div className="flex items-center gap-2 text-xs font-semibold text-[#354d3e]">
            <span className="px-2.5 py-1 rounded-full bg-[#f4f7f2] text-[#0f2317] font-bold">
              {totalLessons} Lessons
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#eaf4ec] text-[#164e33]">
              {videoCount} Video
            </span>
            <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700">
              {articleCount} Article
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#ede9fe] text-[#7c3aed]">
              {quizCount} Quiz
            </span>
            <span className="inline-flex items-center gap-1 text-gray-500 ml-1">
              <ClockIcon className="w-3.5 h-3.5" />
              {totalMinutes}m total
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {chapters.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => expandAll(true)}
                className="px-3 py-1.5 rounded-full border border-[#dce4d9] text-xs font-semibold text-[#354d3e] hover:bg-[#f4f7f2] cursor-pointer"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={() => expandAll(false)}
                className="px-3 py-1.5 rounded-full border border-[#dce4d9] text-xs font-semibold text-[#354d3e] hover:bg-[#f4f7f2] cursor-pointer"
              >
                Collapse all
              </button>
            </>
          )}
          <button
            type="button"
            onClick={loadSampleCurriculum}
            className="px-3.5 py-1.5 rounded-full bg-[#f4faee] hover:bg-[#e5f5d6] border border-[#cde6b7] text-xs font-bold text-[#164e33] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <SparkleIcon className="w-3 h-3 fill-[#164e33]" />
            <span>Load 3-Chapter (10-Lesson) Sample</span>
          </button>
        </div>
      </div>

      {/* Add New Chapter Form */}
      <form
        onSubmit={handleAddChapter}
        className="bg-white rounded-3xl border border-[#e8efe6] p-5 sm:p-6 shadow-xs"
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#0f2317]">
            + Add New Chapter
          </h3>
          <span className="text-[11px] text-gray-400">
            Drag handles or use ↑ / ↓ arrows to reorder
          </span>
        </div>

        {chapterError && (
          <p className="text-xs text-red-600 font-medium mb-3">{chapterError}</p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={newChapterTitle}
            onChange={(e) => setNewChapterTitle(e.target.value)}
            placeholder="Chapter title (e.g., Chapter 1: Getting Started)"
            className="md:col-span-5 rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-2.5 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
          />
          <input
            type="text"
            value={newChapterSummary}
            onChange={(e) => setNewChapterSummary(e.target.value)}
            placeholder="Optional chapter summary or learning outcome"
            className="md:col-span-5 rounded-2xl border border-[#dce4d9] bg-[#fbfcfb] px-4 py-2.5 text-sm text-[#0f2317] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]/20 focus:border-[#0f2d1e]"
          />
          <button
            type="submit"
            className="md:col-span-2 bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] font-bold text-xs sm:text-sm px-4 py-2.5 rounded-2xl shadow-2xs transition-colors cursor-pointer"
          >
            Add Chapter
          </button>
        </div>
      </form>

      {/* Deeply Nested Chapter Accordion Tree */}
      {chapters.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-[#cfd9cc] p-12 text-center">
          <p className="text-base font-bold text-[#0f2317] mb-1">
            Your curriculum tree is empty
          </p>
          <p className="text-xs sm:text-sm text-[#55695b] max-w-md mx-auto mb-5">
            Add your first chapter above, or load the 3-chapter (10-lesson) sample template to
            preview nested lessons, reordering, and inline editing.
          </p>
          <button
            type="button"
            onClick={loadSampleCurriculum}
            className="bg-[#0f2d1e] hover:bg-[#1a442e] text-white text-xs sm:text-sm font-semibold px-5 py-2.5 rounded-full cursor-pointer"
          >
            Generate 3-Chapter Sample Curriculum
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {chapters.map((chapter, cIdx) => {
            const isExpanded = Boolean(expandedChapters[chapter.chapterId]);
            const isEditingChapter = editingChapterId === chapter.chapterId;
            const lessons = chapter.lessons || [];
            const isAddingLessonHere =
              lessonEditorTarget?.chapterId === chapter.chapterId && !lessonEditorTarget?.lessonId;

            return (
              <div
                key={chapter.chapterId}
                draggable={!isEditingChapter}
                onDragStart={() => setDraggedChapterIdx(cIdx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleChapterDrop(cIdx)}
                className={`bg-white rounded-3xl border transition-all shadow-xs overflow-hidden ${
                  draggedChapterIdx === cIdx
                    ? 'border-[#0f2d1e] ring-2 ring-[#c3f53c]'
                    : 'border-[#e8efe6]'
                }`}
              >
                {/* Chapter Accordion Header */}
                <div className="p-4 sm:p-5 bg-[#fbfcfb] border-b border-[#edf2ea] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3 flex-1 min-w-0">
                    <span
                      title="Drag to reorder chapter"
                      className="text-gray-400 hover:text-[#0f2d1e] cursor-grab pt-1 sm:pt-0 shrink-0"
                    >
                      <GripIcon className="w-4 h-4" />
                    </span>

                    <button
                      type="button"
                      onClick={() => toggleChapter(chapter.chapterId)}
                      className="w-7 h-7 rounded-xl bg-white border border-[#dce4d9] flex items-center justify-center text-[#0f2d1e] shrink-0 cursor-pointer hover:bg-[#f4f7f2]"
                      aria-label={isExpanded ? 'Collapse chapter' : 'Expand chapter'}
                    >
                      {isExpanded ? (
                        <ChevronDownIcon className="w-4 h-4" />
                      ) : (
                        <ChevronRightIcon className="w-4 h-4" />
                      )}
                    </button>

                    {isEditingChapter ? (
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editChapterTitle}
                          onChange={(e) => setEditChapterTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              saveEditChapter(chapter.chapterId);
                            } else if (e.key === 'Escape') {
                              setEditingChapterId(null);
                            }
                          }}
                          autoFocus
                          className="rounded-xl border border-[#0f2d1e] bg-white px-3 py-1.5 text-sm font-bold text-[#0f2317] focus:outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editChapterSummary}
                            onChange={(e) => setEditChapterSummary(e.target.value)}
                            placeholder="Summary..."
                            className="flex-1 rounded-xl border border-[#dce4d9] bg-white px-3 py-1.5 text-xs text-[#55695b] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => saveEditChapter(chapter.chapterId)}
                            className="px-3 py-1.5 rounded-xl bg-[#0f2d1e] text-white text-xs font-bold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingChapterId(null)}
                            className="px-2.5 py-1.5 rounded-xl bg-gray-100 text-gray-600 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#0f2d1e] text-[#c3f53c]">
                            Ch {chapter.order}
                          </span>
                          <h4 className="text-sm sm:text-base font-bold text-[#0f2317] truncate">
                            {chapter.title}
                          </h4>
                          <span className="text-xs text-gray-400 font-medium">
                            ({lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'})
                          </span>
                        </div>
                        {chapter.summary && (
                          <p className="text-xs text-[#55695b] mt-0.5 truncate">
                            {chapter.summary}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Chapter Controls */}
                  {!isEditingChapter && (
                    <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => moveChapter(cIdx, -1)}
                        disabled={cIdx === 0}
                        title="Move chapter up"
                        className="p-1.5 rounded-xl border border-[#dce4d9] bg-white text-[#354d3e] hover:bg-[#f4f7f2] disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUpIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveChapter(cIdx, 1)}
                        disabled={cIdx === chapters.length - 1}
                        title="Move chapter down"
                        className="p-1.5 rounded-xl border border-[#dce4d9] bg-white text-[#354d3e] hover:bg-[#f4f7f2] disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDownIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditChapter(chapter)}
                        title="Inline edit chapter"
                        className="p-1.5 rounded-xl border border-[#dce4d9] bg-white text-[#354d3e] hover:bg-[#f4f7f2] cursor-pointer"
                      >
                        <EditIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteChapter(chapter.chapterId)}
                        title="Delete chapter"
                        className="p-1.5 rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddLesson(chapter.chapterId)}
                        className="ml-1 px-3 py-1.5 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-bold cursor-pointer"
                      >
                        + Add Lesson
                      </button>
                    </div>
                  )}
                </div>

                {/* Sub-Accordion Nested Lessons List */}
                {isExpanded && (
                  <div className="p-4 sm:p-5 space-y-3 bg-white">
                    {lessons.length === 0 && !isAddingLessonHere ? (
                      <div className="rounded-2xl border border-dashed border-[#e2e8e0] py-6 px-4 text-center">
                        <p className="text-xs text-gray-500 mb-2">
                          No lessons in this chapter yet.
                        </p>
                        <button
                          type="button"
                          onClick={() => openAddLesson(chapter.chapterId)}
                          className="text-xs font-bold text-[#164e33] hover:underline cursor-pointer"
                        >
                          + Add first lesson (Video, Article, or Quiz)
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {lessons.map((lesson, lIdx) => {
                          const badge = getLessonBadge(lesson.contentType);
                          const BadgeIcon = badge.Icon;
                          const isEditingThisLesson =
                            lessonEditorTarget?.chapterId === chapter.chapterId &&
                            lessonEditorTarget?.lessonId === lesson.lessonId;

                          return (
                            <div key={lesson.lessonId} className="space-y-2">
                              <div
                                draggable
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  setDraggedLesson({ chapterId: chapter.chapterId, index: lIdx });
                                }}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => {
                                  e.stopPropagation();
                                  handleLessonDrop(chapter.chapterId, lIdx);
                                }}
                                className="rounded-2xl border border-[#edf2ea] bg-[#fafcf9] hover:bg-[#f4faee]/60 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span
                                    title="Drag to reorder lesson"
                                    className="text-gray-300 hover:text-gray-600 cursor-grab shrink-0"
                                  >
                                    <GripIcon className="w-3.5 h-3.5" />
                                  </span>

                                  <span className="text-[11px] font-bold text-gray-400 w-9 shrink-0">
                                    {chapter.order}.{lesson.order}
                                  </span>

                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${badge.style}`}
                                  >
                                    <BadgeIcon className="w-3 h-3" />
                                    {badge.label}
                                  </span>

                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-xs sm:text-sm font-bold text-[#0f2317] truncate">
                                        {lesson.title}
                                      </span>
                                      {lesson.isFreePreview && (
                                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#c3f53c]/70 text-[#0f2d1e]">
                                          Free Preview
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[11px] text-gray-400">
                                      {lesson.durationMinutes} min
                                      {lesson.videoUrl ? ` · ${lesson.videoUrl}` : ''}
                                      {lesson.contentType === 'quiz'
                                        ? lesson.quiz?.questions?.length
                                          ? ` · ${lesson.quiz.questions.length} Questions (${
                                              lesson.quiz.passingScorePercentage ?? 80
                                            }% pass)`
                                          : ' · Quiz bank empty'
                                        : ''}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                                  {lesson.contentType === 'quiz' && (
                                    <button
                                      type="button"
                                      onClick={() => openLessonQuizModal(chapter.chapterId, lesson)}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#ede9fe] hover:bg-[#ddd6fe] text-[#6d28d9] text-[11px] font-bold mr-1 cursor-pointer transition-colors"
                                    >
                                      {lesson.quiz?.questions?.length
                                        ? 'Edit Questions'
                                        : '+ Build Quiz'}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => moveLesson(chapter.chapterId, lIdx, -1)}
                                    disabled={lIdx === 0}
                                    title="Move lesson up"
                                    className="p-1.5 rounded-lg bg-white border border-[#e2e8e0] text-gray-600 hover:bg-gray-50 disabled:opacity-35 cursor-pointer"
                                  >
                                    <ArrowUpIcon className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveLesson(chapter.chapterId, lIdx, 1)}
                                    disabled={lIdx === lessons.length - 1}
                                    title="Move lesson down"
                                    className="p-1.5 rounded-lg bg-white border border-[#e2e8e0] text-gray-600 hover:bg-gray-50 disabled:opacity-35 cursor-pointer"
                                  >
                                    <ArrowDownIcon className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditLesson(chapter.chapterId, lesson)}
                                    title="Edit lesson"
                                    className="p-1.5 rounded-lg bg-white border border-[#e2e8e0] text-gray-600 hover:bg-gray-50 cursor-pointer"
                                  >
                                    <EditIcon className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteLesson(chapter.chapterId, lesson.lessonId)}
                                    title="Delete lesson"
                                    className="p-1.5 rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                  >
                                    <TrashIcon className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              {/* Inline Edit Lesson Panel */}
                              {isEditingThisLesson && (
                                <LessonEditorForm
                                  isEditing
                                  lessonForm={lessonForm}
                                  setLessonForm={setLessonForm}
                                  lessonError={lessonError}
                                  onSubmit={handleSaveLesson}
                                  onCancel={() => setLessonEditorTarget(null)}
                                  onOpenQuizModal={() =>
                                    setQuizModalTarget({
                                      mode: 'form',
                                      title: lessonForm.title || 'Quiz Lesson',
                                      quiz: lessonForm.quiz
                                    })
                                  }
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Inline Add New Lesson Panel */}
                    {isAddingLessonHere && (
                      <LessonEditorForm
                        isEditing={false}
                        lessonForm={lessonForm}
                        setLessonForm={setLessonForm}
                        lessonError={lessonError}
                        onSubmit={handleSaveLesson}
                        onCancel={() => setLessonEditorTarget(null)}
                        onOpenQuizModal={() =>
                          setQuizModalTarget({
                            mode: 'form',
                            title: lessonForm.title || 'New Module Quiz',
                            quiz: lessonForm.quiz
                          })
                        }
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {quizModalTarget && (
        <QuizBuilderModal
          lessonTitle={quizModalTarget.title}
          initialQuiz={quizModalTarget.quiz}
          saving={savingQuiz}
          onSave={handleSaveQuizModal}
          onClose={() => setQuizModalTarget(null)}
        />
      )}
    </div>
  );
}

function LessonEditorForm({
  isEditing,
  lessonForm,
  setLessonForm,
  lessonError,
  onSubmit,
  onCancel,
  onOpenQuizModal
}) {
  return (
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border-2 border-[#0f2d1e]/20 bg-[#f9fcf6] p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h5 className="text-xs font-extrabold uppercase tracking-wider text-[#0f2d1e]">
          {isEditing ? 'Edit Lesson Details' : 'New Nested Lesson'}
        </h5>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs font-semibold text-gray-500 hover:text-gray-800 cursor-pointer"
        >
          Cancel
        </button>
      </div>

      {lessonError && <p className="text-xs text-red-600 font-medium">{lessonError}</p>}

      {/* Content Type Selector */}
      <div>
        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1.5">
          Lesson Type
        </label>
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'video', label: 'Video Lesson', Icon: PlayIcon },
            { id: 'article', label: 'Article / Text', Icon: FileTextIcon },
            { id: 'quiz', label: 'Module Quiz', Icon: HelpCircleIcon }
          ].map((opt) => {
            const Icon = opt.Icon;
            const selected = lessonForm.contentType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLessonForm((prev) => ({ ...prev, contentType: opt.id }))}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  selected
                    ? 'bg-[#0f2d1e] border-[#0f2d1e] text-[#c3f53c]'
                    : 'bg-white border-[#dce4d9] text-[#55695b] hover:border-[#0f2d1e]/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-8">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
            Lesson Title *
          </label>
          <input
            type="text"
            value={lessonForm.title}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, title: e.target.value }))}
            placeholder="e.g., Understanding React State Updates"
            className="w-full rounded-xl border border-[#dce4d9] bg-white px-3.5 py-2 text-sm text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
            required
          />
        </div>

        <div className="sm:col-span-4">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
            Duration (mins)
          </label>
          <input
            type="number"
            min="1"
            value={lessonForm.durationMinutes}
            onChange={(e) =>
              setLessonForm((prev) => ({ ...prev, durationMinutes: e.target.value }))
            }
            className="w-full rounded-xl border border-[#dce4d9] bg-white px-3.5 py-2 text-sm text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
          />
        </div>
      </div>

      {lessonForm.contentType === 'video' ? (
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
            Video URL / Embed Link
          </label>
          <input
            type="url"
            value={lessonForm.videoUrl}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, videoUrl: e.target.value }))}
            placeholder="https://www.w3schools.com/html/mov_bbb.mp4"
            className="w-full rounded-xl border border-[#dce4d9] bg-white px-3.5 py-2 text-sm text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
          />
        </div>
      ) : (
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
            {lessonForm.contentType === 'quiz'
              ? 'Quiz Instructions & Passing Criteria'
              : 'Article Markdown Content'}
          </label>
          <textarea
            rows={3}
            value={lessonForm.textContent}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, textContent: e.target.value }))}
            placeholder={
              lessonForm.contentType === 'quiz'
                ? 'Describe quiz instructions and passing criteria...'
                : 'Write lesson notes, code snippets, or summary...'
            }
            className="w-full rounded-xl border border-[#dce4d9] bg-white px-3.5 py-2 text-sm text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
          />

          {lessonForm.contentType === 'quiz' && onOpenQuizModal && (
            <div className="mt-3 rounded-2xl border border-purple-200 bg-[#f6f3ff] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-[#5b21b6]">
                  Quiz Question Bank ({lessonForm.quiz?.questions?.length || 0} Questions)
                </p>
                <p className="text-[11px] text-purple-700/80">
                  {lessonForm.quiz?.questions?.length
                    ? `Passing score: ${lessonForm.quiz.passingScorePercentage ?? 80}% · Max attempts: ${
                        lessonForm.quiz.maxAttemptsAllowed ?? 3
                      }`
                    : 'Add multiple-choice questions, answer options, and explanations.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenQuizModal}
                className="px-4 py-2 rounded-full bg-[#6d28d9] hover:bg-[#5b21b6] text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
              >
                {lessonForm.quiz?.questions?.length
                  ? 'Edit Question Bank'
                  : '+ Open Quiz Builder'}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#354d3e] cursor-pointer">
          <input
            type="checkbox"
            checked={lessonForm.isFreePreview}
            onChange={(e) =>
              setLessonForm((prev) => ({ ...prev, isFreePreview: e.target.checked }))
            }
            className="accent-[#0f2d1e] w-4 h-4"
          />
          <span>Allow Free Preview (accessible without enrollment)</span>
        </label>

        <div className="flex items-center gap-2 self-end">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-full text-xs font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-full bg-[#0f2d1e] hover:bg-[#1a442e] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckIcon className="w-3.5 h-3.5 text-[#c3f53c]" />
            <span>{isEditing ? 'Update Lesson' : 'Save Lesson'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
