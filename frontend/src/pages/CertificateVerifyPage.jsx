import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';
import QrCodeMatrix from '../components/QrCodeMatrix';
import {
  ArrowRightIcon,
  AwardIcon,
  CheckIcon,
  GlobeIcon,
  SparkleIcon,
  XIcon
} from '../components/Icons';

function upsertMetaTag(attrName, attrValue, content) {
  let el = document.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export default function CertificateVerifyPage() {
  const { certificateId } = useParams();
  const navigate = useNavigate();

  const [lookupInput, setLookupInput] = useState(certificateId || '');
  const [loading, setLoading] = useState(Boolean(certificateId));
  const [certificate, setCertificate] = useState(null);
  const [error, setError] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!certificateId) return undefined;
    let active = true;

    api
      .get(`/certificates/verify/${encodeURIComponent(certificateId)}`)
      .then((res) => {
        if (!active) return;
        const cert = res.data?.data?.certificate || null;
        setCertificate(cert);
        setError('');

        if (cert) {
          const shareTitle = `${cert.studentName} earned a Verified Certificate — ${cert.courseTitle}`;
          const shareDesc = `Official Luma LMS credential ${cert.certificateId} issued ${new Date(
            cert.completionDate
          ).toLocaleDateString()}. Hash: ${cert.verificationHash}`;
          document.title = shareTitle;
          upsertMetaTag('property', 'og:type', 'website');
          upsertMetaTag('property', 'og:title', shareTitle);
          upsertMetaTag('property', 'og:description', shareDesc);
          upsertMetaTag('property', 'og:url', window.location.href);
          upsertMetaTag('name', 'twitter:card', 'summary_large_image');
          upsertMetaTag('name', 'twitter:title', shareTitle);
          upsertMetaTag('name', 'twitter:description', shareDesc);
        }
      })
      .catch((err) => {
        if (!active) return;
        setCertificate(null);
        setError(
          err.response?.data?.message ||
            'Certificate ID could not be verified. Please double-check the credential code.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [certificateId]);

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    const cleaned = lookupInput.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setError('');
    navigate(`/verify-certificate/${encodeURIComponent(cleaned)}`);
  };

  const verificationUrl =
    typeof window !== 'undefined' && certificate
      ? `${window.location.origin}/verify-certificate/${certificate.certificateId}`
      : '';

  const handleCopyShareUrl = () => {
    if (!verificationUrl) return;
    navigator.clipboard
      ?.writeText(verificationUrl)
      .then(() => {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      })
      .catch(() => {});
  };

  const linkedInShareUrl = certificate
    ? `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(verificationUrl)}`
    : '#';

  const twitterShareUrl = certificate
    ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(
        `Excited to share my verified completion of "${certificate.courseTitle}" on Luma LMS! Credential ID: ${certificate.certificateId}`
      )}&url=${encodeURIComponent(verificationUrl)}`
    : '#';

  return (
    <div className="min-h-screen bg-[#fafcf9] bg-subtle-grid text-[#0f2317] flex flex-col">
      {/* Public Portal Navbar */}
      <header className="sticky top-0 z-30 bg-[#fafcf9]/90 backdrop-blur-md border-b border-[#edf2ea]">
        <div className="max-w-6xl mx-auto px-6 h-18 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-xl bg-[#0f2d1e] flex items-center justify-center text-[#c3f53c] shadow-sm">
              <SparkleIcon className="w-4 h-4 fill-[#c3f53c]" />
            </div>
            <span className="text-xl font-bold tracking-tight text-[#0f2d1e]">
              luma<span className="text-[#164e33]">.</span>
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#eaf4ec] text-[#164e33] text-xs font-bold">
              <GlobeIcon className="w-3.5 h-3.5" />
              <span>Public Credential Registry</span>
            </span>
            <Link
              to="/login"
              className="px-4 py-2 rounded-full bg-[#0f2d1e] text-white text-xs font-bold hover:bg-[#1a442e]"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10 space-y-8">
        {/* Manual Lookup Form */}
        <section className="bg-white rounded-3xl border border-[#e2e8e0] p-6 sm:p-8 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e33] block mb-1">
            Tamper-Proof Verification
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0f2317] tracking-tight mb-4">
            Verify an Axlero <span className="font-editorial text-[#164e33]">Luma Credential</span>
          </h1>
          <form onSubmit={handleLookupSubmit} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Enter Certificate ID (e.g., LUMA-A1B2C3-D4E5F6)"
              className="flex-1 rounded-2xl border border-[#dce4d9] bg-[#fafcf9] px-4 py-3 text-sm font-mono font-bold text-[#0f2317] focus:outline-none focus:border-[#0f2d1e]"
            />
            <button
              type="submit"
              className="px-6 py-3 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <span>Verify Credential</span>
              <ArrowRightIcon className="w-4 h-4" />
            </button>
          </form>
        </section>

        {/* Verification Status Panel */}
        {loading ? (
          <div className="bg-white rounded-3xl border border-[#e2e8e0] p-14 text-center">
            <div className="w-9 h-9 rounded-full border-3 border-[#d8e6d4] border-t-[#0f2d1e] animate-spin mx-auto mb-3" />
            <p className="text-sm font-semibold text-[#55695b]">
              Checking cryptographic signature...
            </p>
          </div>
        ) : error ? (
          <div className="bg-white rounded-3xl border border-red-200 p-8 sm:p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <XIcon className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-extrabold text-[#0f2317]">Credential Not Verified</h2>
            <p className="text-sm text-red-700 max-w-md mx-auto">{error}</p>
          </div>
        ) : certificate ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Official Verified Credential Card */}
            <section className="lg:col-span-8 bg-white rounded-3xl border-2 border-[#0f2d1e] p-6 sm:p-8 shadow-md space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf2ea] pb-5">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#eaf7e2] border border-[#c8e7b5] text-[#14532d] text-xs font-extrabold">
                  <CheckIcon className="w-4 h-4" />
                  <span>Authentic · Cryptographically Verified</span>
                </div>
                <span className="font-mono text-xs font-extrabold text-[#0f2d1e] bg-[#f4f7f2] px-3 py-1 rounded-full">
                  {certificate.certificateId}
                </span>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
                  Awarded To
                </p>
                <h2 className="font-editorial text-3xl sm:text-4xl text-[#0f2d1e]">
                  {certificate.studentName}
                </h2>
                <p className="text-sm text-[#55695b]">
                  Successfully completed all required curriculum modules and assessments for
                </p>
                <div className="inline-block px-4 py-2.5 rounded-2xl bg-[#f1faee] border border-[#cfe5c8] mt-1">
                  <span className="text-base sm:text-lg font-extrabold text-[#0f2317]">
                    {certificate.courseTitle}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#edf2ea] text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                    Lead Instructor
                  </span>
                  <span className="font-bold text-[#0f2317]">
                    {certificate.instructorName || 'Axlero LMS Faculty'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                    Issued Date
                  </span>
                  <span className="font-bold text-[#0f2317]">
                    {new Date(certificate.completionDate).toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                    SHA-256 Verification Hash
                  </span>
                  <span className="font-mono text-[11px] font-bold text-[#164e33] break-all">
                    {certificate.verificationHash}
                  </span>
                </div>
              </div>
            </section>

            {/* QR Code & OpenGraph Social Share Preview Card */}
            <aside className="lg:col-span-4 space-y-5">
              <div className="bg-white rounded-3xl border border-[#e2e8e0] p-6 text-center space-y-3 shadow-xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#164e33] block">
                  Scan QR to Verify
                </span>
                <div className="flex justify-center">
                  <QrCodeMatrix
                    value={verificationUrl}
                    size={148}
                    label={`QR code for ${certificate.certificateId}`}
                  />
                </div>
                <p className="text-[11px] text-[#55695b]">
                  Point any smartphone camera to validate this credential online.
                </p>
              </div>

              {/* OpenGraph / LinkedIn & Twitter Share Card Preview */}
              <div className="bg-white rounded-3xl border border-[#e2e8e0] overflow-hidden shadow-xs">
                <div className="bg-[#0f2d1e] p-4 text-white">
                  <div className="flex items-center gap-2 text-[#c3f53c] text-[10px] font-bold uppercase tracking-wider mb-1">
                    <AwardIcon className="w-3.5 h-3.5" />
                    <span>OpenGraph Social Card Preview</span>
                  </div>
                  <p className="text-xs font-extrabold leading-snug">
                    {certificate.studentName} earned a Verified Certificate —{' '}
                    {certificate.courseTitle}
                  </p>
                  <p className="text-[10px] text-emerald-200/80 mt-1 font-mono truncate">
                    {verificationUrl}
                  </p>
                </div>

                <div className="p-4 space-y-2.5">
                  <button
                    type="button"
                    onClick={handleCopyShareUrl}
                    className="w-full py-2 px-4 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs font-extrabold cursor-pointer"
                  >
                    {copiedUrl ? '✓ Verification URL Copied' : 'Copy Verification Link'}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={linkedInShareUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2 px-3 rounded-full bg-[#0a66c2] text-white text-[11px] font-bold text-center hover:opacity-90"
                    >
                      Share LinkedIn
                    </a>
                    <a
                      href={twitterShareUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2 px-3 rounded-full bg-[#0f2317] text-white text-[11px] font-bold text-center hover:opacity-90"
                    >
                      Share on X
                    </a>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-dashed border-[#dce4d9] p-10 text-center text-sm text-[#55695b]">
            Enter a Certificate ID above (for example from a graduated student&apos;s diploma) to
            inspect its cryptographic signature and QR verification card.
          </div>
        )}
      </main>
    </div>
  );
}
