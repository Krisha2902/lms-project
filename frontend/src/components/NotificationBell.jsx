import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { AwardIcon, BellIcon, CheckIcon, HelpCircleIcon, SparkleIcon } from './Icons';

function getNotificationBadge(type) {
  if (type === 'certificate') {
    return { label: 'Certificate', Icon: AwardIcon, style: 'bg-[#eaf7e2] text-[#14532d]' };
  }
  if (type === 'quiz_result') {
    return { label: 'Quiz Grade', Icon: CheckIcon, style: 'bg-[#ede9fe] text-[#6d28d9]' };
  }
  if (type === 'qa_reply') {
    return { label: 'Q&A Reply', Icon: HelpCircleIcon, style: 'bg-sky-50 text-sky-700' };
  }
  return { label: 'Announcement', Icon: SparkleIcon, style: 'bg-amber-50 text-amber-800' };
}

export default function NotificationBell({
  darkSurface = false,
  courseId = null,
  lessonId = null,
  onRealtimeEvent
}) {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const onEventRef = useRef(onRealtimeEvent);

  useEffect(() => {
    onEventRef.current = onRealtimeEvent;
  }, [onRealtimeEvent]);

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Load initial notifications & subscribe to real-time SSE stream
  useEffect(() => {
    const token = localStorage.getItem('luma_token');
    if (!token) return undefined;

    let active = true;

    api
      .get('/notifications')
      .then((res) => {
        if (!active) return;
        const data = res.data?.data || {};
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      })
      .catch(() => {});

    let eventSource = null;
    if (typeof EventSource !== 'undefined') {
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
      const params = new URLSearchParams({ token });
      if (courseId) params.set('courseId', courseId);
      if (lessonId) params.set('lessonId', lessonId);

      eventSource = new EventSource(`${apiBase}/realtime/stream?${params.toString()}`);

      eventSource.addEventListener('notification:new', (evt) => {
        if (!active) return;
        try {
          const parsed = JSON.parse(evt.data);
          if (parsed?.notification) {
            setNotifications((prev) => [parsed.notification, ...prev].slice(0, 25));
            setUnreadCount((c) => c + 1);
            onEventRef.current?.('notification:new', parsed);
          }
        } catch {
          // Ignore malformed event payload
        }
      });

      eventSource.addEventListener('presence:update', (evt) => {
        if (!active) return;
        try {
          onEventRef.current?.('presence:update', JSON.parse(evt.data));
        } catch {
          // Ignore parse errors
        }
      });

      eventSource.addEventListener('qa:update', (evt) => {
        if (!active) return;
        try {
          onEventRef.current?.('qa:update', JSON.parse(evt.data));
        } catch {
          // Ignore parse errors
        }
      });

      eventSource.addEventListener('announcement:new', (evt) => {
        if (!active) return;
        try {
          onEventRef.current?.('announcement:new', JSON.parse(evt.data));
        } catch {
          // Ignore parse errors
        }
      });
    }

    return () => {
      active = false;
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [courseId, lessonId]);

  const handleMarkOneRead = async (notif) => {
    if (!notif.isRead) {
      setNotifications((prev) =>
        prev.map((n) => (n._id === notif._id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      api.patch(`/notifications/${notif._id}/read`).catch(() => {});
    }
    setOpen(false);
    if (notif.link) {
      navigate(notif.link);
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    api.patch('/notifications/read-all').catch(() => {});
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notifications"
        className={`relative p-2 rounded-full border transition-colors cursor-pointer ${
          darkSurface
            ? 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
            : 'bg-white hover:bg-[#f4f7f2] border-[#e2e8e0] text-[#0f2317]'
        }`}
      >
        <BellIcon className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-[#c3f53c] text-[#0f2d1e] border border-[#0f2d1e] text-[10px] font-extrabold flex items-center justify-center leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2.5 w-80 sm:w-96 bg-white rounded-3xl border border-[#e2e8e0] shadow-2xl z-50 overflow-hidden text-[#0f2317]">
          <div className="px-4 py-3 bg-[#0f2d1e] text-white flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-extrabold">Notifications</span>
              <span className="ml-2 text-[10px] font-bold text-[#c3f53c]">
                {unreadCount} unread
              </span>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-[11px] font-bold text-emerald-200 hover:text-white cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#f1f5ef]">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-500">
                No notifications yet. Announcements, quiz grades, and certificates appear here live.
              </div>
            ) : (
              notifications.map((notif) => {
                const badge = getNotificationBadge(notif.type);
                const BadgeIcon = badge.Icon;
                return (
                  <button
                    key={notif._id}
                    type="button"
                    onClick={() => handleMarkOneRead(notif)}
                    className={`w-full px-4 py-3 text-left flex items-start gap-3 hover:bg-[#f7fbf5] transition-colors cursor-pointer ${
                      notif.isRead ? 'opacity-75' : 'bg-[#f4faee]/50'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${badge.style}`}
                    >
                      <BadgeIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                          {badge.label}
                        </span>
                        {!notif.isRead && (
                          <span className="w-2 h-2 rounded-full bg-[#10b981] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs font-bold text-[#0f2317] leading-snug mt-0.5">
                        {notif.title}
                      </p>
                      <p className="text-[11px] text-[#55695b] line-clamp-2 mt-0.5">
                        {notif.message}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
