import React, { useEffect, useState } from 'react';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import { CheckIcon, StarIcon } from './Icons';

export default function CourseReviewsPanel({ courseId, courseTitle = 'Course', onMetricsUpdated }) {
  const { isAuthenticated } = useAuth();
  const [loadedCourseId, setLoadedCourseId] = useState(null);
  const loading = Boolean(courseId) && loadedCourseId !== courseId;
  const [averageRating, setAverageRating] = useState(0);
  const [ratingsCount, setRatingsCount] = useState(0);
  const [distribution, setDistribution] = useState({ 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 });
  const [reviews, setReviews] = useState([]);
  const [eligibility, setEligibility] = useState({
    canReview: false,
    reason: 'Complete at least 25% of this course to submit a verified review.',
    completionPercentage: 0,
    minRequiredPercentage: 25
  });

  const [rating, setRating] = useState(5);
  const [headline, setHeadline] = useState('');
  const [reviewText, setReviewText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    api
      .get(`/reviews/course/${courseId}`)
      .then((res) => {
        if (!active) return;
        const data = res.data?.data || {};
        setAverageRating(data.averageRating || 0);
        setRatingsCount(data.ratingsCount || 0);
        setDistribution(data.ratingDistribution || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 });
        setReviews(data.reviews || []);
        if (data.eligibility) setEligibility(data.eligibility);
      })
      .catch(() => {
        if (active) setReviews([]);
      })
      .finally(() => {
        if (active) setLoadedCourseId(courseId);
      });
    return () => {
      active = false;
    };
  }, [courseId]);

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedbackMsg('');
    setSubmitting(true);
    try {
      const res = await api.post(`/reviews/course/${courseId}`, {
        rating,
        headline,
        reviewText
      });
      const data = res.data?.data || {};
      const nextAvg = data.averageRating ?? averageRating;
      const nextCount = data.ratingsCount ?? ratingsCount;
      setAverageRating(nextAvg);
      setRatingsCount(nextCount);
      if (data.ratingDistribution) setDistribution(data.ratingDistribution);
      if (data.review) {
        setReviews((prev) => {
          const withoutSelf = prev.filter((r) => r._id !== data.review._id);
          return [data.review, ...withoutSelf];
        });
      }
      setFeedbackMsg(res.data?.message || 'Verified review saved!');
      setHeadline('');
      setReviewText('');
      onMetricsUpdated?.({ courseId, averageRating: nextAvg, ratingsCount: nextCount });
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Could not submit review.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleHelpfulVote = async (reviewId) => {
    if (!isAuthenticated) return;
    try {
      const res = await api.post(`/reviews/${reviewId}/helpful`);
      const count = res.data?.data?.helpfulCount;
      if (typeof count === 'number') {
        setReviews((prev) =>
          prev.map((r) =>
            r._id === reviewId ? { ...r, helpfulVotes: new Array(count).fill('1') } : r
          )
        );
      }
    } catch {
      // ignore vote errors
    }
  };

  return (
    <div className="space-y-5">
      {/* Weighted Rating Summary + 5-Star Histogram */}
      <div className="rounded-2xl border border-[#e2e8e0] bg-[#fafcf9] p-4 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
        <div className="sm:col-span-4 text-center sm:border-r border-[#e2e8e0] sm:pr-4">
          <div className="text-4xl font-extrabold text-[#0f2317]">
            {ratingsCount > 0 ? averageRating.toFixed(1) : 'New'}
          </div>
          <div className="flex items-center justify-center gap-1 my-1.5" aria-label={`Rated ${averageRating} out of 5`}>
            {[1, 2, 3, 4, 5].map((star) => (
              <StarIcon
                key={star}
                className={`w-4 h-4 ${
                  star <= Math.round(averageRating)
                    ? 'text-amber-500 fill-amber-400'
                    : 'text-gray-300'
                }`}
              />
            ))}
          </div>
          <p className="text-xs font-semibold text-[#55695b]">
            {ratingsCount} verified {ratingsCount === 1 ? 'review' : 'reviews'}
          </p>
        </div>

        <div className="sm:col-span-8 space-y-1.5">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = distribution[star] || 0;
            const pct = ratingsCount > 0 ? Math.round((count / ratingsCount) * 100) : 0;
            return (
              <div key={star} className="flex items-center gap-2 text-xs">
                <span className="w-8 font-bold text-[#0f2317]">{star} ★</span>
                <div className="flex-1 h-2 rounded-full bg-[#e6ece4] overflow-hidden">
                  <div
                    style={{ width: `${pct}%` }}
                    className="h-full rounded-full bg-[#0f2d1e] transition-all duration-300"
                  />
                </div>
                <span className="w-9 text-right text-[#55695b] font-semibold">{pct}%</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Review Submission Box with 25% Completion Eligibility Gate */}
      <div className="rounded-2xl border border-[#e2e8e0] bg-white p-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h4 className="text-sm font-extrabold text-[#0f2317]">
            Verified Learner Review — {courseTitle}
          </h4>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
              eligibility.canReview
                ? 'bg-[#eaf7e2] text-[#14532d]'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {eligibility.canReview
              ? `Eligible (${eligibility.completionPercentage}% Done)`
              : `25% Progress Required`}
          </span>
        </div>

        {!eligibility.canReview ? (
          <p className="text-xs text-[#55695b]">{eligibility.reason}</p>
        ) : (
          <form onSubmit={handleSubmitReview} className="space-y-3 mt-3">
            <div>
              <span className="text-xs font-bold text-[#0f2317] block mb-1.5">Your Rating</span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    aria-label={`Rate ${star} stars`}
                    className="p-1 rounded-lg hover:bg-[#f4f7f2] cursor-pointer"
                  >
                    <StarIcon
                      className={`w-5 h-5 ${
                        star <= rating ? 'text-amber-500 fill-amber-400' : 'text-gray-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Summary headline (e.g., Clear architecture & hands-on projects)"
              className="w-full px-3.5 py-2 rounded-xl border border-[#dce4d9] text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]"
            />

            <textarea
              required
              minLength={10}
              maxLength={1500}
              rows={3}
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              placeholder="Share what helped you most in this course..."
              className="w-full px-3.5 py-2 rounded-xl border border-[#dce4d9] text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0f2d1e]"
            />

            {errorMsg && (
              <p className="text-xs font-semibold text-red-600">{errorMsg}</p>
            )}
            {feedbackMsg && (
              <p className="text-xs font-semibold text-[#164e33]">{feedbackMsg}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-full bg-[#0f2d1e] hover:bg-[#1a442e] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Publishing Review...' : 'Submit Verified Review'}
            </button>
          </form>
        )}
      </div>

      {/* Reviews Feed */}
      <div className="space-y-3">
        {loading ? (
          <p className="text-xs text-[#55695b]">Loading verified reviews...</p>
        ) : reviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#d8e0d6] p-6 text-center text-xs text-[#55695b]">
            No reviews yet. Be the first learner to reach 25% completion and review this course!
          </div>
        ) : (
          reviews.map((rev) => (
            <div
              key={rev._id}
              className="rounded-2xl border border-[#e6ece4] bg-white p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-[#0f2317]">
                      {rev.studentId?.name || 'Verified Learner'}
                    </span>
                    {rev.verifiedLearner && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#eaf7e2] text-[#14532d] text-[10px] font-bold">
                        <CheckIcon className="w-2.5 h-2.5" />
                        Verified Learner · {rev.completionPercentageAtReview || 25}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <StarIcon
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= rev.rating ? 'text-amber-500 fill-amber-400' : 'text-gray-200'
                        }`}
                      />
                    ))}
                    <span className="text-xs font-bold text-[#0f2317] ml-1.5">
                      {rev.headline}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!isAuthenticated}
                  onClick={() => handleHelpfulVote(rev._id)}
                  className="px-2.5 py-1 rounded-full border border-[#dce4d9] hover:bg-[#f4f7f2] text-[11px] font-bold text-[#354d3e] disabled:opacity-50 cursor-pointer shrink-0"
                >
                  Helpful ({rev.helpfulVotes?.length || 0})
                </button>
              </div>
              <p className="text-xs text-[#4b5f51] leading-relaxed">{rev.reviewText}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
