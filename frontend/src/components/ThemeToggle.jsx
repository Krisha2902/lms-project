import React from 'react';
import { useTheme } from '../context/useTheme';
import { MoonIcon, SunIcon } from './Icons';

export default function ThemeToggle({ darkSurface = false }) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer border ${
        darkSurface
          ? 'bg-white/10 hover:bg-white/20 border-white/15 text-[#c3f53c]'
          : 'bg-white hover:bg-[#f2f7f0] border-[#e2e8e0] text-[#0f2d1e]'
      }`}
    >
      {isDark ? <SunIcon className="w-4 h-4" /> : <MoonIcon className="w-4 h-4" />}
    </button>
  );
}
