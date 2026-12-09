const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const { sendSuccess, sendError } = require('../utils/apiResponse');

// GET /api/analytics/instructor/courses
// Returns aggregated enrollment counts, completion distribution, and lesson breakdowns (< 200ms SLA)
const getInstructorCourseAnalytics = async (req, res) => {
    try {
        const instructorId = req.user._id;

        // 1. Fetch all courses authored by this instructor
        const courses = await Course.find({ instructorId })
            .select('title slug category level price isPublished chapters createdAt')
            .sort({ createdAt: -1 })
            .lean();

        if (!courses || courses.length === 0) {
            return sendSuccess(res, 200, 'Instructor analytics retrieved successfully', {
                overview: {
                    totalCourses: 0,
                    publishedCourses: 0,
                    totalEnrollments: 0,
                    activeLearners: 0,
                    completedLearners: 0,
                    avgCompletionRate: 0,
                    totalRevenue: 0
                },
                completionDistribution: [
                    { bucket: 'Not Started (0%)', count: 0, percentage: 0, color: '#cbd5e1' },
                    { bucket: 'In Progress (1–49%)', count: 0, percentage: 0, color: '#c3f53c' },
                    { bucket: 'Near Finish (50–99%)', count: 0, percentage: 0, color: '#10b981' },
                    { bucket: 'Completed (100%)', count: 0, percentage: 0, color: '#0f2d1e' }
                ],
                courses: []
            });
        }

        const courseIds = courses.map((c) => c._id);

        // 2. Aggregate Enrollment counts by courseId & status
        const enrollmentAgg = await Enrollment.aggregate([
            {
                $match: {
                    courseId: { $in: courseIds }
                }
            },
            {
                $group: {
                    _id: { courseId: '$courseId', status: '$status' },
                    count: { $sum: 1 }
                }
            }
        ]);

        const enrollmentStatsByCourse = {};
        enrollmentAgg.forEach((row) => {
            const cId = row._id.courseId.toString();
            const status = row._id.status || 'active';
            if (!enrollmentStatsByCourse[cId]) {
                enrollmentStatsByCourse[cId] = { active: 0, completed: 0, dropped: 0 };
            }
            if (status === 'completed') {
                enrollmentStatsByCourse[cId].completed += row.count;
            } else if (status === 'dropped') {
                enrollmentStatsByCourse[cId].dropped += row.count;
            } else {
                enrollmentStatsByCourse[cId].active += row.count;
            }
        });

        // 3. Optional Progress model aggregation (automatically activates once Day 14 Progress model exists)
        const ProgressModel = mongoose.models.Progress;
        let progressByCourse = {};

        if (ProgressModel) {
            const progressRecords = await ProgressModel.find({
                courseId: { $in: courseIds }
            })
                .select('courseId percentage completedLessons isCompleted')
                .lean();

            progressRecords.forEach((rec) => {
                const cId = rec.courseId.toString();
                if (!progressByCourse[cId]) {
                    progressByCourse[cId] = {
                        records: [],
                        lessonCounts: {}
                    };
                }
                progressByCourse[cId].records.push(rec);
                (rec.completedLessons || []).forEach((item) => {
                    const lesId = item.lessonId || item;
                    progressByCourse[cId].lessonCounts[lesId] =
                        (progressByCourse[cId].lessonCounts[lesId] || 0) + 1;
                });
            });
        }

        // 4. Build per-course analytics & global distribution buckets
        let totalEnrollments = 0;
        let totalActiveLearners = 0;
        let totalCompletedLearners = 0;
        let totalRevenue = 0;
        let publishedCourses = 0;

        const buckets = {
            notStarted: 0,
            earlyProgress: 0,
            nearFinish: 0,
            completed: 0
        };

        const courseAnalytics = courses.map((course) => {
            const cId = course._id.toString();
            const stats = enrollmentStatsByCourse[cId] || { active: 0, completed: 0, dropped: 0 };
            const enrolledCount = stats.active + stats.completed + stats.dropped;
            const revenue = enrolledCount * (course.price || 0);

            if (course.isPublished) publishedCourses += 1;
            totalEnrollments += enrolledCount;
            totalActiveLearners += stats.active;
            totalCompletedLearners += stats.completed;
            totalRevenue += revenue;

            // Flatten chapters & lessons for lesson-by-lesson breakdown
            const chapters = course.chapters || [];
            const flatLessons = [];
            chapters.forEach((ch) => {
                (ch.lessons || []).forEach((les) => {
                    flatLessons.push({
                        lessonId: les.lessonId,
                        title: les.title,
                        chapterTitle: ch.title,
                        chapterOrder: ch.order,
                        order: les.order,
                        contentType: les.contentType || 'video',
                        durationMinutes: les.durationMinutes || 10
                    });
                });
            });

            const courseProg = progressByCourse[cId];
            let courseCompletionRate = 0;

            if (courseProg && courseProg.records.length > 0) {
                const sumPct = courseProg.records.reduce((s, r) => s + (r.percentage || 0), 0);
                courseCompletionRate = Math.round(sumPct / courseProg.records.length);

                courseProg.records.forEach((r) => {
                    const pct = r.percentage || 0;
                    if (pct >= 100 || r.isCompleted) buckets.completed += 1;
                    else if (pct >= 50) buckets.nearFinish += 1;
                    else if (pct > 0) buckets.earlyProgress += 1;
                    else buckets.notStarted += 1;
                });
            } else if (enrolledCount > 0) {
                // Baseline distribution derived from enrollment statuses
                courseCompletionRate = Math.round(
                    ((stats.completed * 100 + stats.active * 25) / enrolledCount)
                );
                buckets.completed += stats.completed;
                buckets.earlyProgress += stats.active;
                buckets.notStarted += stats.dropped;
            }

            const lessonBreakdown = flatLessons.map((les) => {
                const completions = courseProg
                    ? courseProg.lessonCounts[les.lessonId] || 0
                    : stats.completed;
                const completionRate =
                    enrolledCount > 0 ? Math.min(100, Math.round((completions / enrolledCount) * 100)) : 0;

                return {
                    ...les,
                    completions,
                    completionRate
                };
            });

            return {
                _id: course._id,
                title: course.title,
                slug: course.slug,
                category: course.category,
                level: course.level,
                price: course.price || 0,
                isPublished: course.isPublished,
                chapterCount: chapters.length,
                lessonCount: flatLessons.length,
                totalEnrollments: enrolledCount,
                activeStudents: stats.active,
                completedStudents: stats.completed,
                droppedStudents: stats.dropped,
                completionRate: courseCompletionRate,
                revenue,
                lessonBreakdown
            };
        });

        const totalBucketed =
            buckets.notStarted + buckets.earlyProgress + buckets.nearFinish + buckets.completed;

        const toBucketPct = (val) =>
            totalBucketed > 0 ? Math.round((val / totalBucketed) * 100) : 0;

        const completionDistribution = [
            {
                bucket: 'Not Started (0%)',
                count: buckets.notStarted,
                percentage: toBucketPct(buckets.notStarted),
                color: '#cbd5e1'
            },
            {
                bucket: 'In Progress (1–49%)',
                count: buckets.earlyProgress,
                percentage: toBucketPct(buckets.earlyProgress),
                color: '#c3f53c'
            },
            {
                bucket: 'Near Finish (50–99%)',
                count: buckets.nearFinish,
                percentage: toBucketPct(buckets.nearFinish),
                color: '#10b981'
            },
            {
                bucket: 'Completed (100%)',
                count: buckets.completed,
                percentage: toBucketPct(buckets.completed),
                color: '#0f2d1e'
            }
        ];

        const coursesWithStudents = courseAnalytics.filter((c) => c.totalEnrollments > 0);
        const avgCompletionRate =
            coursesWithStudents.length > 0
                ? Math.round(
                      coursesWithStudents.reduce((s, c) => s + c.completionRate, 0) /
                          coursesWithStudents.length
                  )
                : 0;

        return sendSuccess(res, 200, 'Instructor analytics retrieved successfully', {
            overview: {
                totalCourses: courses.length,
                publishedCourses,
                totalEnrollments,
                activeLearners: totalActiveLearners,
                completedLearners: totalCompletedLearners,
                avgCompletionRate,
                totalRevenue
            },
            completionDistribution,
            courses: courseAnalytics
        });
    } catch (error) {
        return sendError(res, 500, 'Failed to aggregate instructor analytics', error);
    }
};

module.exports = {
    getInstructorCourseAnalytics
};
