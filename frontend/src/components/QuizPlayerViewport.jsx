import React, { useState, useEffect } from 'react';
import api from '../services/api';
import {
  ArrowRightIcon,
  CheckIcon,
  HelpCircleIcon,
  LockIcon,
  XIcon
} from './Icons';

export default function QuizPlayerViewport({
  courseId,
  lessonId,
  title = 'Module Quiz',
  instructions = '',
  quiz = null,
  isAlreadyCompleted = false,
  hasNextLesson = false,
  onQuizPassed,
  onContinueNext
}) {
  const questions = quiz?.questions || [];
  const passingScore = quiz?.passingScorePercentage ?? 80;
  const maxAttempts = quiz?.maxAttemptsAllowed ?? 3;

  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusData, setStatusData] = useState(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState({}); // { [questionId]: optionIndex }
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [resultView, setResultView] = useState(null); // { submission, review, attemptsUsed, attemptsRemaining, maxAttemptsAllowed }

  useEffect(() => {
    if (!courseId || !lessonId || questions.length === 0) return;
    let active = true;

    api
      .get(`/quizzes/${courseId}/lessons/${lessonId}/status`)
      .then((res) => {
        if (!active) return;
        const data = res.data?.data || null;
        setStatusData(data);
        if (data?.hasPassed && data?.latestAttempt) {
          setResultView({
            submission: {
              ...data.latestAttempt,
              passingScorePercentage: data.passingScorePercentage ?? passingScore
            },
            review: data.latestReview || [],
            attemptsUsed: data.attemptsUsed,
            attemptsRemaining: data.attemptsRemaining,
            maxAttemptsAllowed: data.maxAttemptsAllowed
          });
        }
      })
      .catch(() => {
        if (active) setStatusData(null);
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });

    return () => {
      active = false;
    };
  }, [courseId, lessonId, questions.length, passingScore]);

  if (questions.length === 0) {
    return (
      <div className="p-8 sm:p-12 text-center bg-[#f9fcf6]">
        <div className="w-12 h-12 rounded-2xl bg-[#ede9fe] text-[#7c3aed] flex items-center justify-center mx-auto mb-4">
          <HelpCircleIcon className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-[#0f2317] mb-2">{title}</h3>
        <p className="text-sm text-[#55695b] max-w-md mx-auto">
          {instructions || 'No quiz questions have been configured for this assessment yet.'}
        </p>
      </div>
    );
  }

  const effectiveLoading = loadingStatus && statusData === null;
  const attemptsUsed = resultView?.attemptsUsed ?? statusData?.attemptsUsed ?? 0;
  const attemptsRemaining =
    resultView?.attemptsRemaining ??
    statusData?.attemptsRemaining ??
    Math.max(0, maxAttempts - attemptsUsed);
  const attemptsExhausted =
    !resultView?.submission?.passed &&
    !statusData?.hasPassed &&
    !isAlreadyCompleted &&
    attemptsRemaining <= 0;

  const answeredCount = questions.filter((q) => selectedAnswers[q.questionId] !== undefined).length;
  const activeQuestion = questions[Math.min(currentStep, questions.length - 1)];

  const handleSelectOption = (questionId, optionIndex) => {
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex
    }));
    setSubmitError('');
  };

  const handleSubmitQuiz = async () => {
    if (submitting || answeredCount < questions.length) return;
    setSubmitting(true);
    setSubmitError('');

    try {
      const payloadAnswers = questions.map((q) => ({
        questionId: q.questionId,
        selectedOptionIndex: selectedAnswers[q.questionId]
      }));

      const res = await api.post(`/quizzes/${courseId}/lessons/${lessonId}/submit`, {
        answers: payloadAnswers
      });

      const data = res.data?.data || {};
      setResultView({
        submission: data.submission,
        review: data.review || [],
        attemptsUsed: data.attemptsUsed,
        attemptsRemaining: data.attemptsRemaining,
        maxAttemptsAllowed: data.maxAttemptsAllowed
      });
      setStatusData((prev) => ({
        ...(prev || {}),
        attemptsUsed: data.attemptsUsed,
        attemptsRemaining: data.attemptsRemaining,
        hasPassed: Boolean(data.submission?.passed || prev?.hasPassed)
      }));

      if (data.submission?.passed && onQuizPassed) {
        onQuizPassed(data);
      }
    } catch (err) {
      setSubmitError(
        err.response?.data?.message || 'Could not evaluate your quiz submission. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = () => {
    setResultView(null);
    setSelectedAnswers({});
    setCurrentStep(0);
    setSubmitError('');
  };

  if (effectiveLoading) {
    return (
      <div className="p-12 flex items-center justify-center bg-[#f9fcf6]">
        <div className="text-center">
          <div className="w-8 h-8 rounded-full border-3 border-[#d8e6d4] border-t-[#0f2d1e] animate-spin mx-auto mb-3"></div>
          <p className="text-xs font-semibold text-[#55695b]">Loading assessment...</p>
        </div>
      </div>
    );
  }

  // Results Card + Explanation Review Mode
  if (resultView?.submission) {
    const { submission, review } = resultView;
    const passed = Boolean(submission.passed);

    return (
      <div className="p-6 sm:p-8 bg-[#fafcf9] space-y-6">
        {/* Top Score Summary Banner */}
        <div
          className={`rounded-3xl p-6 sm:p-8 border ${
            passed
              ? 'bg-[#0f2d1e] text-white border-[#1b4d33]'
              : 'bg-white text-[#0f2317] border-red-200'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${
                  passed
                    ? 'bg-[#c3f53c] text-[#0f2d1e]'
                    : 'bg-red-100 text-red-700'
                }`}
              >
                {passed ? <CheckIcon className="w-3.5 h-3.5" /> : <XIcon className="w-3.5 h-3.5" />}
                <span>{passed ? 'Assessment Passed' : 'Below Passing Score'}</span>
              </span>

              <h3 className="text-2xl sm:text-3xl font-extrabold">
                Score: {submission.scorePercentage}%{' '}
                <span
                  className={`text-sm font-semibold ${
                    passed ? 'text-emerald-200' : 'text-gray-500'
                  }`}
                >
                  ({submission.correctCount}/{submission.totalQuestions} correct)
                </span>
              </h3>

              <p className={`text-xs sm:text-sm ${passed ? 'text-emerald-100/85' : 'text-[#55695b]'}`}>
                {passed
                  ? 'Great work! Your course progress has been updated and the next lesson is unlocked.'
                  : `You need at least ${
                      submission.passingScorePercentage ?? passingScore
                    }% to unlock the next lesson. Review explanations below before retrying.`}
              </p>
            </div>

            <div className="flex flex-col sm:items-end gap-2 shrink-0">
              <span
                className={`text-xs font-bold ${
                  passed ? 'text-emerald-200' : 'text-gray-500'
                }`}
              >
                Attempt {submission.attemptNumber} of {resultView.maxAttemptsAllowed ?? maxAttempts}
              </span>

              {passed && hasNextLesson && onContinueNext && (
                <button
                  type="button"
                  onClick={onContinueNext}
                  className="px-5 py-2.5 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer shadow-md"
                >
                  <span>Continue to Next Lesson</span>
                  <ArrowRightIcon className="w-4 h-4" />
                </button>
              )}

              {!passed && attemptsRemaining > 0 && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="px-5 py-2.5 rounded-full bg-[#0f2d1e] hover:bg-[#1a442e] text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  Retry Quiz ({attemptsRemaining} left)
                </button>
              )}

              {!passed && attemptsRemaining <= 0 && (
                <span className="px-4 py-2 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-bold inline-flex items-center gap-1.5">
                  <LockIcon className="w-3.5 h-3.5" />
                  <span>No attempts remaining</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Question-by-Question Review */}
        {review.length > 0 && (
          <div className="space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#354d3e]">
              Attempt Review & Explanations
            </h4>
            {review.map((item, idx) => (
              <div
                key={item.questionId || idx}
                className={`rounded-2xl border p-4 sm:p-5 bg-white ${
                  item.isCorrect ? 'border-[#cde6c9]' : 'border-red-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-bold text-[#0f2317]">
                    {idx + 1}. {item.questionText}
                  </p>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                      item.isCorrect
                        ? 'bg-[#eaf7e2] text-[#14532d]'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {item.isCorrect ? 'Correct' : 'Incorrect'}
                  </span>
                </div>

                <p className="text-xs text-gray-600 mt-2">
                  Your answer: <span className="font-semibold text-[#0f2317]">{item.selectedOptionText}</span>
                </p>

                {!item.isCorrect && item.explanation && (
                  <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                    <span className="font-bold">Guidance: </span>
                    {item.explanation}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Max Attempts Exhausted Guard
  if (attemptsExhausted) {
    return (
      <div className="p-8 sm:p-12 text-center bg-[#fafcf9] space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto">
          <LockIcon className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-extrabold text-[#0f2317]">Maximum Attempts Reached</h3>
        <p className="text-sm text-[#55695b] max-w-md mx-auto">
          You have used all {maxAttempts} attempts for this assessment without reaching the{' '}
          {passingScore}% passing score.
        </p>
      </div>
    );
  }

  // Interactive Question Stepper UI with Radio Buttons
  return (
    <div className="p-6 sm:p-8 bg-[#fafcf9] space-y-6">
      {/* Quiz Top Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#e5ede2]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1 rounded-full bg-[#ede9fe] text-[#6d28d9] text-xs font-extrabold">
            Pass Threshold: {passingScore}%
          </span>
          <span className="px-3 py-1 rounded-full bg-white border border-[#dce4d9] text-xs font-bold text-[#354d3e]">
            Attempt {Math.min(maxAttempts, attemptsUsed + 1)} of {maxAttempts}
          </span>
        </div>

        <span className="text-xs font-bold text-[#164e33]">
          {answeredCount} of {questions.length} answered
        </span>
      </div>

      {instructions && (
        <p className="text-xs sm:text-sm text-[#55695b] bg-white rounded-2xl border border-[#edf2ea] px-4 py-3">
          {instructions}
        </p>
      )}

      {/* Question Stepper Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {questions.map((q, idx) => {
          const isCurrent = idx === currentStep;
          const isAnswered = selectedAnswers[q.questionId] !== undefined;
          return (
            <button
              key={q.questionId}
              type="button"
              onClick={() => setCurrentStep(idx)}
              className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-[#0f2d1e] text-[#c3f53c]'
                  : isAnswered
                  ? 'bg-[#eaf7e2] text-[#14532d] border border-[#c8e7b5]'
                  : 'bg-white text-gray-500 border border-[#dce4d9] hover:bg-gray-50'
              }`}
            >
              Q{idx + 1}
            </button>
          );
        })}
      </div>

      {submitError && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 font-semibold">
          {submitError}
        </div>
      )}

      {/* Active Question Card */}
      <div className="bg-white rounded-3xl border border-[#e2e8e0] p-5 sm:p-7 space-y-5 shadow-xs">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
            Question {currentStep + 1} of {questions.length}
          </span>
          <h3 className="text-lg sm:text-xl font-extrabold text-[#0f2317] leading-snug">
            {activeQuestion.questionText}
          </h3>
        </div>

        {/* Radio Options */}
        <div className="space-y-2.5" role="radiogroup" aria-label={activeQuestion.questionText}>
          {(activeQuestion.options || []).map((optionText, optIdx) => {
            const isSelected = selectedAnswers[activeQuestion.questionId] === optIdx;
            return (
              <label
                key={optIdx}
                className={`flex items-center gap-3.5 p-4 rounded-2xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#0f2d1e] bg-[#f1faee] shadow-xs'
                    : 'border-[#e5ede2] bg-[#fafcf9] hover:border-[#0f2d1e]/40'
                }`}
              >
                <input
                  type="radio"
                  name={`quiz_question_${activeQuestion.questionId}`}
                  checked={isSelected}
                  onChange={() => handleSelectOption(activeQuestion.questionId, optIdx)}
                  className="accent-[#0f2d1e] w-4 h-4 shrink-0 cursor-pointer"
                />
                <span
                  className={`text-sm ${
                    isSelected ? 'font-bold text-[#0f2317]' : 'font-medium text-[#354d3e]'
                  }`}
                >
                  {optionText}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Stepper Footer Navigation & Submit */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          disabled={currentStep === 0}
          onClick={() => setCurrentStep((prev) => Math.max(0, prev - 1))}
          className="px-4 py-2 rounded-full border border-[#dce4d9] bg-white text-xs sm:text-sm font-semibold text-[#0f2317] hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
        >
          ← Previous Question
        </button>

        <div className="flex items-center gap-2.5">
          {currentStep < questions.length - 1 && (
            <button
              type="button"
              onClick={() => setCurrentStep((prev) => Math.min(questions.length - 1, prev + 1))}
              className="px-5 py-2 rounded-full bg-[#0f2d1e] hover:bg-[#1a442e] text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              Next Question →
            </button>
          )}

          <button
            type="button"
            disabled={answeredCount < questions.length || submitting}
            onClick={handleSubmitQuiz}
            className="px-6 py-2.5 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shadow-xs"
          >
            <CheckIcon className="w-4 h-4" />
            <span>{submitting ? 'Grading Quiz...' : 'Submit Quiz'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
