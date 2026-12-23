import React, { useState } from 'react';
import api from '../services/api';
import { CheckIcon, HelpCircleIcon, SparkleIcon, TrashIcon, XIcon } from './Icons';

const createQuestionId = () =>
  `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

const createEmptyQuestion = () => ({
  questionId: createQuestionId(),
  questionText: '',
  options: ['', ''],
  correctOptionIndex: 0,
  explanation: ''
});

function buildInitialQuizState(initialQuiz) {
  if (initialQuiz && Array.isArray(initialQuiz.questions) && initialQuiz.questions.length > 0) {
    return {
      passingScorePercentage: initialQuiz.passingScorePercentage ?? 80,
      maxAttemptsAllowed: initialQuiz.maxAttemptsAllowed ?? 3,
      questions: initialQuiz.questions.map((q) => ({
        questionId: q.questionId || createQuestionId(),
        questionText: q.questionText || '',
        options: Array.isArray(q.options) && q.options.length >= 2 ? [...q.options] : ['', ''],
        correctOptionIndex: Number.isInteger(q.correctOptionIndex) ? q.correctOptionIndex : 0,
        explanation: q.explanation || ''
      }))
    };
  }
  return {
    passingScorePercentage: initialQuiz?.passingScorePercentage ?? 80,
    maxAttemptsAllowed: initialQuiz?.maxAttemptsAllowed ?? 3,
    questions: [createEmptyQuestion()]
  };
}

export default function QuizBuilderModal({
  lessonTitle = 'Module Quiz',
  initialQuiz = null,
  saving = false,
  onSave,
  onClose
}) {
  const initial = buildInitialQuizState(initialQuiz);
  const [passingScorePercentage, setPassingScorePercentage] = useState(
    initial.passingScorePercentage
  );
  const [maxAttemptsAllowed, setMaxAttemptsAllowed] = useState(initial.maxAttemptsAllowed);
  const [questions, setQuestions] = useState(initial.questions);
  const [error, setError] = useState('');

  // Day 21: 1-Click AI Quiz Auto-Generator state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiSourceText, setAiSourceText] = useState('');
  const [aiCount, setAiCount] = useState(3);
  const [aiGenerating, setAiGenerating] = useState(false);

  const handleGenerateAiQuiz = async () => {
    setError('');
    if (aiSourceText.trim().length < 20) {
      setError('Paste at least 20 characters of lesson notes to auto-generate questions.');
      return;
    }

    setAiGenerating(true);
    try {
      const res = await api.post('/ai/generate-quiz', {
        lessonTitle,
        sourceText: aiSourceText.trim(),
        questionCount: Number(aiCount) || 3,
        passingScorePercentage: Number(passingScorePercentage) || 80,
        maxAttemptsAllowed: Number(maxAttemptsAllowed) || 3
      });
      const generated = res.data?.data?.quiz?.questions;
      if (Array.isArray(generated) && generated.length > 0) {
        setQuestions(generated);
        setAiOpen(false);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not auto-generate quiz questions.');
    } finally {
      setAiGenerating(false);
    }
  };

  const addQuestion = () => {
    setQuestions((prev) => [...prev, createEmptyQuestion()]);
    setError('');
  };

  const removeQuestion = (qIndex) => {
    if (questions.length <= 1) {
      setError('A quiz must have at least 1 question.');
      return;
    }
    setQuestions((prev) => prev.filter((_, idx) => idx !== qIndex));
    setError('');
  };

  const updateQuestionField = (qIndex, field, value) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === qIndex ? { ...q, [field]: value } : q))
    );
  };

  const updateOption = (qIndex, optIndex, value) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex) return q;
        const nextOpts = [...q.options];
        nextOpts[optIndex] = value;
        return { ...q, options: nextOpts };
      })
    );
  };

  const addOption = (qIndex) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex || q.options.length >= 6) return q;
        return { ...q, options: [...q.options, ''] };
      })
    );
  };

  const removeOption = (qIndex, optIndex) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex || q.options.length <= 2) return q;
        const nextOpts = q.options.filter((_, oIdx) => oIdx !== optIndex);
        let nextCorrect = q.correctOptionIndex;
        if (optIndex === q.correctOptionIndex) {
          nextCorrect = 0;
        } else if (optIndex < q.correctOptionIndex) {
          nextCorrect = Math.max(0, q.correctOptionIndex - 1);
        }
        return {
          ...q,
          options: nextOpts,
          correctOptionIndex: Math.min(nextCorrect, nextOpts.length - 1)
        };
      })
    );
  };

  const loadSampleQuestions = () => {
    setQuestions([
      {
        questionId: createQuestionId(),
        questionText: 'Which HTTP status code indicates an unauthenticated request?',
        options: ['200 OK', '401 Unauthorized', '404 Not Found', '500 Internal Server Error'],
        correctOptionIndex: 1,
        explanation: '401 Unauthorized means valid authentication credentials are missing or invalid.'
      },
      {
        questionId: createQuestionId(),
        questionText: 'Which MongoDB operator appends a unique value to an array only if not already present?',
        options: ['$set', '$push', '$addToSet', '$pull'],
        correctOptionIndex: 2,
        explanation: '$addToSet enforces set uniqueness inside array fields.'
      }
    ]);
    setError('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    const parsedPass = Number(passingScorePercentage);
    if (!Number.isFinite(parsedPass) || parsedPass < 1 || parsedPass > 100) {
      setError('Passing score percentage must be between 1 and 100.');
      return;
    }

    const parsedAttempts = Number(maxAttemptsAllowed);
    if (!Number.isInteger(parsedAttempts) || parsedAttempts < 1 || parsedAttempts > 20) {
      setError('Max attempts allowed must be an integer between 1 and 20.');
      return;
    }

    if (questions.length === 0) {
      setError('Please add at least 1 question.');
      return;
    }

    const normalizedQuestions = [];
    for (let i = 0; i < questions.length; i += 1) {
      const q = questions[i];
      const text = q.questionText.trim();
      if (!text) {
        setError(`Question ${i + 1}: Please enter question text.`);
        return;
      }

      const trimmedOpts = q.options.map((o) => o.trim());
      if (trimmedOpts.some((o) => !o)) {
        setError(`Question ${i + 1}: All answer option fields must be filled in.`);
        return;
      }

      if (trimmedOpts.length < 2 || trimmedOpts.length > 6) {
        setError(`Question ${i + 1}: Must have between 2 and 6 options.`);
        return;
      }

      const correctIdx = Number(q.correctOptionIndex);
      if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx >= trimmedOpts.length) {
        setError(`Question ${i + 1}: Please select a valid correct option.`);
        return;
      }

      normalizedQuestions.push({
        questionId: q.questionId || createQuestionId(),
        questionText: text,
        options: trimmedOpts,
        correctOptionIndex: correctIdx,
        explanation: (q.explanation || '').trim()
      });
    }

    onSave({
      passingScorePercentage: Math.round(parsedPass),
      maxAttemptsAllowed: parsedAttempts,
      questions: normalizedQuestions
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quiz Question Bank Builder"
    >
      <div className="bg-white rounded-3xl border border-[#e2e8e0] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-[#0f2d1e] text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center shrink-0">
              <HelpCircleIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200 block">
                Quiz Creation Engine
              </span>
              <h3 className="text-base sm:text-lg font-extrabold truncate">{lessonTitle}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            aria-label="Close quiz builder"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {error && (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 font-semibold">
              {error}
            </div>
          )}

          {/* Quiz Evaluation Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#f9fcf6] p-4 rounded-2xl border border-[#e2e8e0]">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
                Passing Score (%)
              </label>
              <input
                type="number"
                min="1"
                max="100"
                value={passingScorePercentage}
                onChange={(e) => setPassingScorePercentage(e.target.value)}
                className="w-full rounded-xl border border-[#dce4d9] bg-white px-3 py-2 text-sm font-bold text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
                Max Attempts
              </label>
              <input
                type="number"
                min="1"
                max="20"
                value={maxAttemptsAllowed}
                onChange={(e) => setMaxAttemptsAllowed(e.target.value)}
                className="w-full rounded-xl border border-[#dce4d9] bg-white px-3 py-2 text-sm font-bold text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
              />
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={loadSampleQuestions}
                className="flex-1 py-2 px-3 rounded-xl border border-[#dce4d9] bg-white hover:bg-[#eaf4ec] text-xs font-bold text-[#164e33] transition-colors cursor-pointer"
              >
                Sample
              </button>
              <button
                type="button"
                onClick={() => setAiOpen((prev) => !prev)}
                className="flex-1 py-2 px-3 rounded-xl bg-[#0f2d1e] hover:bg-[#1a442e] text-[#c3f53c] text-xs font-extrabold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <SparkleIcon className="w-3.5 h-3.5 fill-[#c3f53c]" />
                <span>AI Generate</span>
              </button>
            </div>
          </div>

          {/* Day 21: Collapsible 1-Click AI Quiz Auto-Generator */}
          {aiOpen && (
            <div className="rounded-2xl border border-[#cfe5c8] bg-[#f1faee] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SparkleIcon className="w-4 h-4 fill-[#0f2d1e]" />
                  <span className="text-xs font-extrabold text-[#0f2d1e]">
                    Luma AI Quiz Auto-Generator
                  </span>
                </div>
                <select
                  value={aiCount}
                  onChange={(e) => setAiCount(Number(e.target.value))}
                  className="rounded-lg border border-[#c5dcc0] bg-white px-2.5 py-1 text-xs font-bold text-[#0f2317]"
                >
                  {[2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} Questions
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={3}
                value={aiSourceText}
                onChange={(e) => setAiSourceText(e.target.value)}
                placeholder="Paste lesson notes, key definitions, or lecture transcript here..."
                className="w-full rounded-xl border border-[#cde0c8] bg-white px-3.5 py-2 text-xs text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAiOpen(false)}
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-gray-600 hover:bg-white/60 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={handleGenerateAiQuiz}
                  className="px-4 py-1.5 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {aiGenerating ? 'Generating MCQs...' : 'Auto-Generate MCQs'}
                </button>
              </div>
            </div>
          )}

          {/* Questions List */}
          <div className="space-y-4">
            {questions.map((q, qIdx) => (
              <div
                key={q.questionId}
                className="rounded-2xl border border-[#e2e8e0] bg-white p-4 sm:p-5 space-y-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-3 py-1 rounded-full bg-[#ede9fe] text-[#7c3aed] text-xs font-extrabold">
                    Question {qIdx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeQuestion(qIdx)}
                    className="p-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Delete question"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
                    Question Prompt *
                  </label>
                  <input
                    type="text"
                    value={q.questionText}
                    onChange={(e) => updateQuestionField(qIdx, 'questionText', e.target.value)}
                    placeholder="Enter a clear multiple-choice question..."
                    className="w-full rounded-xl border border-[#dce4d9] bg-[#fafcf9] px-3.5 py-2.5 text-sm text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e]">
                      Answer Options (Select the Correct Answer)
                    </label>
                    {q.options.length < 6 && (
                      <button
                        type="button"
                        onClick={() => addOption(qIdx)}
                        className="text-xs font-bold text-[#164e33] hover:underline cursor-pointer"
                      >
                        + Add Option
                      </button>
                    )}
                  </div>

                  {q.options.map((opt, optIdx) => {
                    const isCorrect = Number(q.correctOptionIndex) === optIdx;
                    return (
                      <div key={optIdx} className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name={`correct_q_${q.questionId}`}
                          checked={isCorrect}
                          onChange={() =>
                            updateQuestionField(qIdx, 'correctOptionIndex', optIdx)
                          }
                          title="Mark as correct answer"
                          className="accent-[#0f2d1e] w-4 h-4 shrink-0 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                          placeholder={`Option ${optIdx + 1}`}
                          className={`flex-1 rounded-xl border px-3 py-2 text-sm focus:outline-none ${
                            isCorrect
                              ? 'border-[#10b981] bg-[#f1faee] font-semibold text-[#0f2317]'
                              : 'border-[#dce4d9] bg-white text-[#0f2317]'
                          }`}
                        />
                        {isCorrect && (
                          <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full bg-[#10b981] text-white text-[10px] font-bold shrink-0">
                            Correct
                          </span>
                        )}
                        {q.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeOption(qIdx, optIdx)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Remove option"
                          >
                            <XIcon className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#354d3e] mb-1">
                    Answer Explanation (Shown on Review)
                  </label>
                  <input
                    type="text"
                    value={q.explanation}
                    onChange={(e) => updateQuestionField(qIdx, 'explanation', e.target.value)}
                    placeholder="Optional explanation to help students learn from mistakes..."
                    className="w-full rounded-xl border border-[#dce4d9] bg-[#fafcf9] px-3.5 py-2 text-xs sm:text-sm text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addQuestion}
            className="w-full py-3 rounded-2xl border-2 border-dashed border-[#cbd8c7] hover:border-[#0f2d1e] hover:bg-[#f4faee] text-xs sm:text-sm font-bold text-[#164e33] transition-colors cursor-pointer"
          >
            + Add Question ({questions.length} total)
          </button>

          {/* Footer Bar */}
          <div className="pt-3 border-t border-[#edf2ea] flex items-center justify-between gap-3 sticky bottom-0 bg-white pb-1">
            <span className="text-xs text-gray-500 font-medium">
              {questions.length} {questions.length === 1 ? 'question' : 'questions'} ·{' '}
              {passingScorePercentage}% to pass
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full text-xs font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-full bg-[#c3f53c] hover:bg-[#b5eb2a] text-[#0f2d1e] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <CheckIcon className="w-4 h-4" />
                <span>{saving ? 'Saving Quiz...' : 'Save Quiz Bank'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
