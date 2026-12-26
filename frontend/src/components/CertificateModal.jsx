import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import QrCodeMatrix from './QrCodeMatrix';
import { AwardIcon, CheckIcon, DownloadIcon, GlobeIcon, PrinterIcon, SparkleIcon, XIcon } from './Icons';

export default function CertificateModal({
  certificate = null,
  loading = false,
  error = '',
  onClose
}) {
  const [copiedId, setCopiedId] = useState(false);

  const formattedDate = certificate?.completionDate
    ? new Date(certificate.completionDate).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : '';

  const handleCopyVerification = () => {
    if (!certificate?.certificateId) return;
    navigator.clipboard
      ?.writeText(certificate.certificateId)
      .then(() => {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 2000);
      })
      .catch(() => {});
  };

  const handlePrintOrDownloadPdf = () => {
    const prevTitle = document.title;
    if (certificate?.courseTitle) {
      document.title = `Certificate - ${certificate.courseTitle}`;
    }
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Certificate of Completion"
    >
      <div className="w-full max-w-4xl space-y-4 my-auto">
        {/* Top Action Toolbar (Hidden during Print/PDF Export) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-[#0f2d1e] text-white px-5 py-3.5 rounded-2xl shadow-xl">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#c3f53c] text-[#0f2d1e] flex items-center justify-center">
              <AwardIcon className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#c3f53c]">
                Verified Credential
              </p>
              <p className="text-xs text-emerald-100/80">
                Ready to print or save as high-resolution PDF
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {certificate && (
              <>
                <Link
                  to={`/verify-certificate/${certificate.certificateId}`}
                  onClick={onClose}
                  className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <GlobeIcon className="w-3.5 h-3.5 text-[#c3f53c]" />
                  <span>Verify Portal</span>
                </Link>
                <button
                  type="button"
                  onClick={handlePrintOrDownloadPdf}
                  className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PrinterIcon className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintOrDownloadPdf}
                  className="px-4 py-2 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <DownloadIcon className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="Close certificate viewer"
            >
              <XIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Certificate Sheet */}
        {loading ? (
          <div className="bg-white rounded-3xl p-16 text-center shadow-2xl">
            <div className="w-9 h-9 rounded-full border-3 border-[#d8e6d4] border-t-[#0f2d1e] animate-spin mx-auto mb-3"></div>
            <p className="text-sm font-semibold text-[#55695b]">
              Generating verified certificate...
            </p>
          </div>
        ) : error ? (
          <div className="bg-white rounded-3xl p-10 text-center shadow-2xl space-y-3">
            <p className="text-base font-bold text-red-700">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-full bg-[#0f2d1e] text-white text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : certificate ? (
          <div className="certificate-print-sheet bg-white rounded-3xl p-4 sm:p-6 shadow-2xl border border-[#d9e5d6]">
            <div className="rounded-2xl border-4 border-[#0f2d1e] p-6 sm:p-10 relative overflow-hidden bg-gradient-to-br from-[#fafcf9] via-white to-[#f1f9eb]">
              {/* Subtle Corner Seals */}
              <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-[#c3f53c]/25 pointer-events-none" />
              <div className="absolute -bottom-12 -left-12 w-40 h-40 rounded-full bg-[#0f2d1e]/5 pointer-events-none" />

              {/* Brand & Seal Top Row */}
              <div className="flex items-center justify-between gap-4 border-b border-[#e2ebe0] pb-5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#0f2d1e] text-[#c3f53c] flex items-center justify-center">
                    <SparkleIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-lg font-extrabold tracking-tight text-[#0f2317] block leading-none">
                      luma.
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#164e33]">
                      Axlero Learning Systems
                    </span>
                  </div>
                </div>

                <div className="px-3.5 py-1.5 rounded-full bg-[#0f2d1e] text-[#c3f53c] text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                  <AwardIcon className="w-3.5 h-3.5" />
                  <span>Official Credential</span>
                </div>
              </div>

              {/* Main Diploma Typography */}
              <div className="py-8 sm:py-10 text-center space-y-4">
                <p className="text-xs font-extrabold uppercase tracking-[0.25em] text-[#164e33]">
                  Certificate of Completion
                </p>

                <p className="text-xs sm:text-sm text-[#55695b]">
                  This certifies that
                </p>

                <h2 className="font-editorial text-3xl sm:text-5xl text-[#0f2d1e] tracking-tight">
                  {certificate.studentName}
                </h2>

                <p className="text-xs sm:text-sm text-[#55695b] max-w-xl mx-auto">
                  has successfully completed all required curriculum modules, assessments, and
                  proficiency milestones for the course
                </p>

                <div className="inline-block px-6 py-3 rounded-2xl bg-[#eaf4ec] border border-[#cfe4d3]">
                  <h3 className="text-lg sm:text-2xl font-extrabold text-[#0f2317]">
                    {certificate.courseTitle}
                  </h3>
                </div>
              </div>

              {/* Signature & Verification Metadata Footer */}
              <div className="pt-6 border-t border-[#e2ebe0] grid grid-cols-1 sm:grid-cols-3 gap-5 items-end text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                    Lead Instructor
                  </span>
                  <p className="font-editorial text-lg text-[#0f2d1e] leading-tight">
                    {certificate.instructorName || 'Axlero LMS Faculty'}
                  </p>
                  <div className="h-px bg-[#cdd8ca] w-36 mt-1" />
                </div>

                <div className="sm:text-center">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                    Completion Date
                  </span>
                  <p className="font-bold text-[#0f2317] text-sm">{formattedDate}</p>
                </div>

                <div className="sm:text-right flex flex-col sm:items-end gap-2">
                  <QrCodeMatrix
                    value={
                      typeof window !== 'undefined'
                        ? `${window.location.origin}/verify-certificate/${certificate.certificateId}`
                        : `/verify-certificate/${certificate.certificateId}`
                    }
                    size={72}
                    label={`Verify ${certificate.certificateId}`}
                  />
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                      Credential ID &amp; Hash
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyVerification}
                      title="Click to copy Certificate ID"
                      className="font-mono text-xs font-extrabold text-[#0f2d1e] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{certificate.certificateId}</span>
                      {copiedId && <CheckIcon className="w-3.5 h-3.5 text-[#10b981]" />}
                    </button>
                    <p className="font-mono text-[10px] text-gray-400 break-all">
                      SHA256: {certificate.verificationHash}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
