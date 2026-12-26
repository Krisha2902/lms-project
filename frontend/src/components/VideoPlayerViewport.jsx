import React, { useState, useRef, useEffect } from 'react';
import {
  PlayIcon,
  PauseIcon,
  RewindIcon,
  ForwardIcon,
  VolumeIcon,
  MaximizeIcon,
  TheaterIcon
} from './Icons';

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function buildSignedStreamUrl(streamPath) {
  if (!streamPath || typeof streamPath !== 'string') return '';
  if (streamPath.startsWith('http://') || streamPath.startsWith('https://')) {
    return streamPath;
  }
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
  const serverOrigin = apiBase.replace(/\/api\/?$/, '');
  return `${serverOrigin}${streamPath}`;
}

// Convert YouTube / Vimeo links into responsive embed URLs when applicable
function getEmbedUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const url = rawUrl.trim();

  // YouTube standard or short link
  const ytMatch = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/
  );
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
  }

  // Vimeo link
  const vimeoMatch = url.match(/(?:vimeo\.com\/|player\.vimeo\.com\/video\/)(\d+)/);
  if (vimeoMatch && vimeoMatch[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }

  return null;
}

function formatTime(seconds) {
  if (!seconds || Number.isNaN(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function VideoPlayerViewport({
  videoUrl = '',
  playback = null,
  title = 'Lesson Video',
  theaterMode = false,
  onToggleTheater,
  onTimeUpdateSeconds,
  seekToRequest = null,
  pauseRequest = null,
  controlSignal = null
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [embedResolution, setEmbedResolution] = useState({
    forUrl: '',
    url: null,
    failed: false
  });

  const signedFullUrl = playback?.streamUrl ? buildSignedStreamUrl(playback.streamUrl) : '';
  const needsEmbedResolve = Boolean(playback?.isEmbed && signedFullUrl);
  const resolvingEmbed = needsEmbedResolve && embedResolution.forUrl !== signedFullUrl;

  useEffect(() => {
    if (!seekToRequest || seekToRequest.seconds === undefined || !videoRef.current) return;
    const targetSec = Math.max(0, Number(seekToRequest.seconds) || 0);
    videoRef.current.currentTime = targetSec;
  }, [seekToRequest]);

  useEffect(() => {
    if (!pauseRequest || !videoRef.current) return;
    if (!videoRef.current.paused) {
      videoRef.current.pause();
    }
  }, [pauseRequest]);

  useEffect(() => {
    if (!controlSignal || !videoRef.current) return;
    const vid = videoRef.current;
    if (controlSignal.action === 'togglePlay') {
      if (vid.paused) vid.play().catch(() => {});
      else vid.pause();
    } else if (controlSignal.action === 'rewind') {
      vid.currentTime = Math.max(0, vid.currentTime - 10);
    } else if (controlSignal.action === 'forward') {
      vid.currentTime = Math.min(vid.duration || vid.currentTime + 10, vid.currentTime + 10);
    } else if (controlSignal.action === 'toggleMute') {
      vid.muted = !vid.muted;
    }
  }, [controlSignal]);

  useEffect(() => {
    if (!needsEmbedResolve) return;
    let active = true;

    const separator = signedFullUrl.includes('?') ? '&' : '?';
    fetch(`${signedFullUrl}${separator}resolve=1`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        if (ok && json?.data?.streamSource) {
          setEmbedResolution({
            forUrl: signedFullUrl,
            url: json.data.streamSource,
            failed: false
          });
        } else {
          setEmbedResolution({ forUrl: signedFullUrl, url: null, failed: true });
        }
      })
      .catch(() => {
        if (active) {
          setEmbedResolution({ forUrl: signedFullUrl, url: null, failed: true });
        }
      });

    return () => {
      active = false;
    };
  }, [needsEmbedResolve, signedFullUrl]);

  const directEmbedUrl = getEmbedUrl(videoUrl);
  const embedUrl = needsEmbedResolve
    ? embedResolution.forUrl === signedFullUrl
      ? embedResolution.url
      : null
    : directEmbedUrl;
  const hasStreamError =
    videoError ||
    (needsEmbedResolve && embedResolution.forUrl === signedFullUrl && embedResolution.failed);
  const effectiveSrc =
    signedFullUrl || videoUrl || 'https://www.w3schools.com/html/mov_bbb.mp4';

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const skipSeconds = (delta) => {
    const vid = videoRef.current;
    if (!vid) return;
    const next = Math.max(0, Math.min(vid.duration || 0, vid.currentTime + delta));
    vid.currentTime = next;
    setCurrentTime(next);
  };

  const handleSpeedChange = (speed) => {
    setPlaybackRate(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const nextMuted = !isMuted;
    videoRef.current.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  const handleSeek = (e) => {
    const vid = videoRef.current;
    if (!vid || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = clickRatio * duration;
    vid.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  if (playback?.isEmbed && resolvingEmbed) {
    return (
      <div ref={containerRef} className="bg-[#0c251b] flex flex-col">
        <div className="aspect-video w-full bg-black flex items-center justify-center text-white">
          <div className="text-center">
            <div className="w-8 h-8 rounded-full border-3 border-white/20 border-t-[#c3f53c] animate-spin mx-auto mb-3"></div>
            <p className="text-xs text-emerald-200">Authorizing signed stream...</p>
          </div>
        </div>
      </div>
    );
  }

  // Responsive Iframe Embed Mode (YouTube / Vimeo)
  if (embedUrl) {
    return (
      <div ref={containerRef} className="bg-[#0c251b] flex flex-col">
        <div className="aspect-video w-full bg-black">
          <iframe
            src={embedUrl}
            title={title}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
        <div className="px-4 py-2.5 bg-[#0a2016] text-white flex items-center justify-between text-xs border-t border-white/10">
          <span className="text-emerald-200/80 font-medium truncate">
            {playback?.signedToken ? 'Signed Stream · ' : 'Embedded Stream · '}
            {title}
          </span>
          {onToggleTheater && (
            <button
              type="button"
              onClick={onToggleTheater}
              className={`px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                theaterMode
                  ? 'bg-[#c3f53c] text-[#0f2d1e]'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <TheaterIcon className="w-3.5 h-3.5" />
              <span>{theaterMode ? 'Exit Theater' : 'Theater Mode'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Custom HTML5 Video Player with 0.75x-2x Speed, 10s Skip, and Theater Mode
  return (
    <div ref={containerRef} className="bg-[#0c251b] flex flex-col select-none">
      {/* Video Surface */}
      <div
        onClick={togglePlay}
        className="aspect-video w-full bg-black relative flex items-center justify-center cursor-pointer group overflow-hidden"
      >
        {hasStreamError ? (
          <div className="text-center p-6 text-white space-y-3">
            <p className="text-sm font-bold">Video stream unavailable in offline preview</p>
            <p className="text-xs text-emerald-200/70 max-w-md mx-auto">
              {playback?.signedToken
                ? 'Protected signed stream could not reach media server in offline preview.'
                : `Source: ${effectiveSrc}`}
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setVideoError(false);
              }}
              className="px-4 py-2 rounded-full bg-[#c3f53c] text-[#0f2d1e] text-xs font-bold cursor-pointer"
            >
              Retry Video
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              src={effectiveSrc}
              onTimeUpdate={() => {
                if (videoRef.current) {
                  const sec = videoRef.current.currentTime;
                  setCurrentTime(sec);
                  onTimeUpdateSeconds?.(Math.floor(sec));
                }
              }}
              onLoadedMetadata={() => {
                if (videoRef.current) {
                  setDuration(videoRef.current.duration || 0);
                  videoRef.current.playbackRate = playbackRate;
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onVolumeChange={() => {
                if (videoRef.current) setIsMuted(videoRef.current.muted);
              }}
              onError={() => setVideoError(true)}
              className="w-full h-full object-contain"
            />

            {/* Center Play Overlay when Paused */}
            {!isPlaying && (
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center transition-opacity">
                <div className="w-16 h-16 rounded-full bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center shadow-2xl transform group-hover:scale-110 transition-transform">
                  <PlayIcon className="w-7 h-7 fill-current ml-1" />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Custom Control Bar */}
      <div className="bg-[#0a2016] text-white px-4 py-3 space-y-2.5 border-t border-white/10">
        {/* Interactive Scrubber Bar */}
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Seek video progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          className="w-full h-2 bg-white/15 rounded-full cursor-pointer overflow-hidden group"
        >
          <div
            style={{ width: `${progressPercent}%` }}
            className="h-full bg-[#c3f53c] rounded-full transition-all duration-100"
          />
        </div>

        {/* Buttons Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left Transport Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={togglePlay}
              className="w-8 h-8 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] flex items-center justify-center cursor-pointer transition-colors"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <PauseIcon className="w-4 h-4 fill-current" />
              ) : (
                <PlayIcon className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => skipSeconds(-10)}
              title="Rewind 10 seconds"
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RewindIcon className="w-3.5 h-3.5" />
              <span>10s</span>
            </button>

            <button
              type="button"
              onClick={() => skipSeconds(10)}
              title="Forward 10 seconds"
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>10s</span>
              <ForwardIcon className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={toggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-100 cursor-pointer"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              <VolumeIcon className="w-4 h-4" muted={isMuted} />
            </button>

            <span className="text-xs font-mono text-emerald-200/80 ml-1">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          {/* Right Speed, Theater Mode, Fullscreen */}
          <div className="flex items-center gap-2">
            {/* Speed Selector (0.75x to 2x) */}
            <div className="inline-flex items-center bg-white/10 rounded-full p-0.5">
              {PLAYBACK_SPEEDS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => handleSpeedChange(spd)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                    playbackRate === spd
                      ? 'bg-[#c3f53c] text-[#0f2d1e]'
                      : 'text-emerald-100/80 hover:text-white'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            {onToggleTheater && (
              <button
                type="button"
                onClick={onToggleTheater}
                title="Toggle Theater Mode"
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  theaterMode
                    ? 'bg-[#c3f53c] text-[#0f2d1e]'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <TheaterIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {theaterMode ? 'Exit Theater' : 'Theater'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleFullscreen}
              title="Fullscreen"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="Toggle fullscreen"
            >
              <MaximizeIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
