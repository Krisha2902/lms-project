import React, { useState, useEffect } from 'react';
import api from '../services/api';
import {
  CheckIcon,
  ClockIcon,
  HelpCircleIcon,
  SparkleIcon,
  XIcon
} from './Icons';

function formatSeconds(sec) {
  if (sec === null || sec === undefined || Number.isNaN(Number(sec))) return '';
  const total = Math.max(0, Math.floor(Number(sec)));
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function LessonCompanionDrawer({
  isOpen,
  activeTab = 'qa',
  onTabChange,
  courseId,
  lessonId,
  lessonTitle = 'Current Lesson',
  currentVideoTime = 0,
  onSeekVideo,
  onClose
}) {
  // Q&A Discussion State
  const [threads, setThreads] = useState([]);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [sortBy, setSortBy] = useState('newest');
  const [qTitle, setQTitle] = useState('');
  const [qContent, setQContent] = useState('');
  const [includeTimestamp, setIncludeTimestamp] = useState(true);
  const [postingThread, setPostingThread] = useState(false);
  const [qaError, setQaError] = useState('');

  // Reply composer state per thread
  const [replyDrafts, setReplyDrafts] = useState({});
  const [postingReplyId, setPostingReplyId] = useState(null);

  // Ask Luma AI RAG Tutor state
  const [aiMessages, setAiMessages] = useState([]);
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    if (!isOpen || !courseId || !lessonId) return;
    let active = true;

    api
      .get(`/discussions/${courseId}/lessons/${lessonId}?sort=${sortBy}`)
      .then((res) => {
        if (active) setThreads(res.data?.data?.threads || []);
      })
      .catch(() => {
        if (active) setThreads([]);
      })
      .finally(() => {
        if (active) setLoadingThreads(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, courseId, lessonId, sortBy]);

  if (!isOpen) return null;

  const handleCreateThread = async (e) => {
    e.preventDefault();
    setQaError('');
    if (!qTitle.trim() || !qContent.trim()) {
      setQaError('Please enter both a question title and details.');
      return;
    }

    setPostingThread(true);
    try {
      const payload = {
        title: qTitle.trim(),
        content: qContent.trim(),
        ...(includeTimestamp ? { videoTimestamp: Math.floor(currentVideoTime || 0) } : {})
      };
      const res = await api.post(`/discussions/${courseId}/lessons/${lessonId}`, payload);
      const created = res.data?.data?.thread;
      if (created) {
        setThreads((prev) => [created, ...prev]);
      }
      setQTitle('');
      setQContent('');
    } catch (err) {
      setQaError(err.response?.data?.message || 'Could not post question.');
    } finally {
      setPostingThread(false);
    }
  };

  const handleToggleUpvote = async (threadId) => {
    try {
      const res = await api.post(`/discussions/${threadId}/upvote`);
      const updated = res.data?.data?.thread;
      if (updated) {
        setThreads((prev) => prev.map((t) => (t._id === threadId ? updated : t)));
      }
    } catch {
      // Ignore transient upvote error
    }
  };

  const handlePostReply = async (threadId) => {
    const text = (replyDrafts[threadId] || '').trim();
    if (!text) return;
    setPostingReplyId(threadId);
    try {
      const res = await api.post(`/discussions/${threadId}/replies`, { content: text });
      const updated = res.data?.data?.thread;
      if (updated) {
        setThreads((prev) => prev.map((t) => (t._id === threadId ? updated : t)));
      }
      setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }));
    } catch (err) {
      setQaError(err.response?.data?.message || 'Could not post reply.');
    } finally {
      setPostingReplyId(null);
    }
  };

  const handleAskTutor = async (customPrompt) => {
    const promptText = (typeof customPrompt === 'string' ? customPrompt : aiInput).trim();
    if (promptText.length < 3 || aiLoading) return;

    setAiError('');
    setAiLoading(true);
    setAiMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'student', text: promptText }
    ]);
    if (typeof customPrompt !== 'string') setAiInput('');

    try {
      const res = await api.post(`/ai/tutor/${courseId}/lessons/${lessonId}`, {
        question: promptText,
        videoTimestamp: Math.floor(currentVideoTime || 0)
      });
      const data = res.data?.data || {};
      setAiMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'tutor',
          text: data.answer || 'No response generated.',
          citations: data.citations || [],
          provider: data.provider || 'local-rag'
        }
      ]);
    } catch (err) {
      setAiError(err.response?.data?.message || 'Could not reach Ask Luma AI.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/40 backdrop-blur-xs"
        aria-hidden="true"
      />

      <aside
        aria-label="Lesson Q&A and Ask Luma AI"
        className="relative z-10 w-full max-w-md bg-[#fafcf9] h-full shadow-2xl border-l border-[#e2e8e0] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0f2d1e] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#c3f53c] block">
              Learning Companion
            </span>
            <h3 className="text-sm font-extrabold truncate">{lessonTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            aria-label="Close companion drawer"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="p-3 bg-white border-b border-[#e5ede2] grid grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onTabChange?.('qa')}
            className={`py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'qa'
                ? 'bg-[#0f2d1e] text-[#c3f53c]'
                : 'bg-[#f4f7f2] text-[#354d3e] hover:bg-[#e8f0e4]'
            }`}
          >
            <HelpCircleIcon className="w-3.5 h-3.5" />
            <span>Lesson Q&amp;A ({threads.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange?.('ai')}
            className={`py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'ai'
                ? 'bg-[#0f2d1e] text-[#c3f53c]'
                : 'bg-[#f4f7f2] text-[#354d3e] hover:bg-[#e8f0e4]'
            }`}
          >
            <SparkleIcon className="w-3.5 h-3.5" />
            <span>Ask Luma AI</span>
          </button>
        </div>

        {/* TAB 1: Timestamped Lesson Q&A Forum */}
        {activeTab === 'qa' ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Ask Question Form */}
            <form
              onSubmit={handleCreateThread}
              className="bg-white rounded-2xl border border-[#e2e8e0] p-4 space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#0f2317]">Ask a Doubt</span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#164e33] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeTimestamp}
                    onChange={(e) => setIncludeTimestamp(e.target.checked)}
                    className="accent-[#0f2d1e]"
                  />
                  <span>At {formatSeconds(currentVideoTime || 0)}</span>
                </label>
              </div>

              {qaError && <p className="text-xs text-red-600 font-semibold">{qaError}</p>}

              <input
                type="text"
                value={qTitle}
                onChange={(e) => setQTitle(e.target.value)}
                placeholder="Summary title (e.g., At 02:45, what does this hook do?)"
                className="w-full rounded-xl border border-[#dce4d9] bg-[#fafcf9] px-3 py-2 text-xs text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
              />
              <textarea
                rows={2}
                value={qContent}
                onChange={(e) => setQContent(e.target.value)}
                placeholder="Explain where you got stuck..."
                className="w-full rounded-xl border border-[#dce4d9] bg-[#fafcf9] px-3 py-2 text-xs text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
              />
              <button
                type="submit"
                disabled={postingThread}
                className="w-full py-2 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {postingThread ? 'Posting Question...' : 'Post Question'}
              </button>
            </form>

            {/* Sort Bar */}
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#354d3e]">Community Threads</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="rounded-lg border border-[#dce4d9] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0f2317]"
              >
                <option value="newest">Newest</option>
                <option value="top">Top &amp; Verified</option>
              </select>
            </div>

            {/* Thread List */}
            {loadingThreads ? (
              <p className="text-xs text-gray-500 text-center py-6">Loading Q&amp;A threads...</p>
            ) : threads.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-[#dce4d9] p-6 text-center text-xs text-gray-500">
                No questions asked on this lesson yet. Start the discussion above!
              </div>
            ) : (
              <div className="space-y-3">
                {threads.map((thread) => (
                  <div
                    key={thread._id}
                    className="bg-white rounded-2xl border border-[#e2e8e0] p-4 space-y-3 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {thread.videoTimestamp !== null && thread.videoTimestamp !== undefined && (
                            <button
                              type="button"
                              onClick={() => onSeekVideo?.(thread.videoTimestamp)}
                              title="Jump video to this timestamp"
                              className="px-2 py-0.5 rounded-full bg-[#eaf4ec] hover:bg-[#d5ebd9] text-[#164e33] text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ClockIcon className="w-3 h-3" />
                              <span>{formatSeconds(thread.videoTimestamp)}</span>
                            </button>
                          )}
                          {thread.hasVerifiedAnswer && (
                            <span className="px-2 py-0.5 rounded-full bg-[#0f2d1e] text-[#c3f53c] text-[10px] font-extrabold inline-flex items-center gap-1">
                              <CheckIcon className="w-3 h-3" />
                              <span>Verified Answer</span>
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-extrabold text-[#0f2317]">{thread.title}</h4>
                        <p className="text-[11px] text-gray-400">
                          {thread.authorName} · {thread.authorRole}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleUpvote(thread._id)}
                        className={`px-2.5 py-1 rounded-xl border text-[11px] font-extrabold shrink-0 cursor-pointer ${
                          thread.hasUpvoted
                            ? 'bg-[#0f2d1e] border-[#0f2d1e] text-[#c3f53c]'
                            : 'bg-[#fafcf9] border-[#dce4d9] text-[#354d3e] hover:bg-[#f0f7ed]'
                        }`}
                      >
                        ▲ {thread.upvoteCount || 0}
                      </button>
                    </div>

                    <p className="text-xs text-[#354d3e] leading-relaxed">{thread.content}</p>

                    {/* Replies */}
                    {(thread.replies || []).length > 0 && (
                      <div className="pl-3 border-l-2 border-[#e2ebe0] space-y-2">
                        {thread.replies.map((rep) => (
                          <div
                            key={rep.replyId}
                            className={`rounded-xl p-2.5 text-xs ${
                              rep.isVerifiedAnswer
                                ? 'bg-[#f1faee] border border-[#cde6c9]'
                                : 'bg-[#fafcf9]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-bold text-[#0f2317]">{rep.authorName}</span>
                              {rep.isVerifiedAnswer && (
                                <span className="text-[10px] font-extrabold text-[#164e33]">
                                  ✓ Instructor Verified
                                </span>
                              )}
                            </div>
                            <p className="text-[#354d3e]">{rep.content}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Inline Reply Box */}
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={replyDrafts[thread._id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [thread._id]: e.target.value }))
                        }
                        placeholder="Write a reply..."
                        className="flex-1 rounded-xl border border-[#dce4d9] bg-[#fafcf9] px-3 py-1.5 text-xs text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
                      />
                      <button
                        type="button"
                        disabled={postingReplyId === thread._id}
                        onClick={() => handlePostReply(thread._id)}
                        className="px-3 py-1.5 rounded-xl bg-[#0f2d1e] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        Reply
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* TAB 2: Context-Aware Ask Luma AI Tutor (RAG) */
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {aiMessages.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#e2e8e0] p-5 space-y-3">
                  <div className="flex items-center gap-2 text-[#0f2d1e]">
                    <SparkleIcon className="w-4 h-4 fill-[#c3f53c]" />
                    <span className="text-xs font-extrabold">Ask Luma AI (Lesson-Grounded)</span>
                  </div>
                  <p className="text-xs text-[#55695b] leading-relaxed">
                    I answer strictly from <strong>{lessonTitle}</strong> notes, examples, and
                    course modules. Pick a quick prompt or ask your own question below:
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      'Summarize the core concept here',
                      'Give a step-by-step debugging checklist',
                      'What mistake should I avoid in this module?'
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleAskTutor(preset)}
                        className="px-3 py-1.5 rounded-full bg-[#f1faee] hover:bg-[#e1f4d9] border border-[#cfe5c8] text-[11px] font-bold text-[#14532d] cursor-pointer text-left"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                aiMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                      msg.role === 'student'
                        ? 'bg-[#0f2d1e] text-white ml-8'
                        : 'bg-white border border-[#e2e8e0] text-[#0f2317] mr-4 space-y-2'
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.text}</p>
                    {msg.role === 'tutor' && msg.citations?.length > 0 && (
                      <div className="pt-2 border-t border-[#edf2ea] flex flex-wrap gap-1">
                        {msg.citations.map((cite, cIdx) => (
                          <span
                            key={cIdx}
                            className="px-2 py-0.5 rounded-full bg-[#f1faee] text-[#164e33] text-[10px] font-bold"
                          >
                            Source: {cite}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}

              {aiLoading && (
                <div className="rounded-2xl bg-white border border-[#e2e8e0] p-3 text-xs text-gray-500">
                  Searching lesson notes &amp; formulating grounded explanation...
                </div>
              )}

              {aiError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 font-semibold">
                  {aiError}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskTutor();
              }}
              className="p-3 bg-white border-t border-[#e5ede2] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder="Ask Luma AI about this lesson..."
                className="flex-1 rounded-xl border border-[#dce4d9] bg-[#fafcf9] px-3 py-2 text-xs text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
              />
              <button
                type="submit"
                disabled={aiLoading || aiInput.trim().length < 3}
                className="px-4 py-2 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                Ask
              </button>
            </form>
          </div>
        )}
      </aside>
    </div>
  );
}
