import React from 'react';
import { Link } from 'react-router-dom';
import InstructorLayout from '../components/InstructorLayout';
import { SparkleIcon, ArrowRightIcon } from '../components/Icons';

export default function InstructorPlaceholderPage({
  title,
  subtitle,
  breadcrumb,
  dayTag,
  description
}) {
  return (
    <InstructorLayout
      title={title}
      subtitle={subtitle}
      breadcrumb={breadcrumb}
    >
      <div className="bg-white rounded-3xl border border-[#e8efe6] p-10 sm:p-14 text-center max-w-2xl mx-auto shadow-xs">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#f4faee] border border-[#e2e8e0] mb-5">
          <SparkleIcon className="w-3.5 h-3.5 fill-[#164e33]" />
          <span className="text-[11px] font-bold tracking-wider text-[#164e33] uppercase">
            {dayTag}
          </span>
        </div>

        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0f2317] mb-3">
          {title}
        </h2>
        <p className="text-sm sm:text-base text-[#55695b] leading-relaxed mb-8">
          {description}
        </p>

        <Link
          to="/instructor"
          className="bg-[#0f2d1e] hover:bg-[#1a442e] text-white font-semibold text-sm px-6 py-3 rounded-full inline-flex items-center gap-2 shadow-sm transition-all"
        >
          <span>Back to My Courses</span>
          <ArrowRightIcon className="w-4 h-4" />
        </Link>
      </div>
    </InstructorLayout>
  );
}
