/**
 * Axlero LMS - Day 24 Advanced Analytics & ML Dropout Risk Scoring Service
 * Provides:
 * 1. Chapter-by-chapter Drop-off Retention Funnel & Avg Time-Spent Telemetry
 * 2. Quiz Difficulty Index flagging questions with > 50% failure rate
 * 3. Logistic-weighted ML Dropout Risk Predictor over inactivity, velocity, and quiz struggles
 */

function sigmoid(z) {
    return 1 / (1 + Math.exp(-z));
}

/**
 * Compute chapter-level student retention funnel & average time spent for a course.
 */
function buildChapterFunnel(course, enrolledCount, progressRecords = []) {
    const chapters = [...(course?.chapters || [])].sort(
        (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
    );

    if (chapters.length === 0) return [];

    let prevReached = enrolledCount;

    return chapters.map((ch, idx) => {
        const lessons = ch.lessons || [];
        const lessonIds = lessons.map((l) => l.lessonId);
        const chapterDuration = lessons.reduce((s, l) => s + (Number(l.durationMinutes) || 10), 0);

        let reachedCount = 0;
        let completedChapterCount = 0;
        let totalTimeSpent = 0;

        progressRecords.forEach((rec) => {
            const doneSet = new Set(
                (rec.completedLessons || []).map((item) => item.lessonId || item)
            );
            const doneInChapter = lessons.filter((l) => doneSet.has(l.lessonId));

            if (doneInChapter.length > 0) {
                reachedCount += 1;
                totalTimeSpent += doneInChapter.reduce(
                    (s, l) => s + (Number(l.durationMinutes) || 10),
                    0
                );
            }
            if (lessonIds.length > 0 && doneInChapter.length >= lessonIds.length) {
                completedChapterCount += 1;
            }
        });

        // For active courses with enrollments but no lesson completions yet, Chapter 1 shows enrolled entry reach
        if (idx === 0 && enrolledCount > 0 && reachedCount === 0 && progressRecords.length === 0) {
            reachedCount = enrolledCount;
        }

        const retentionRate =
            enrolledCount > 0 ? Math.min(100, Math.round((reachedCount / enrolledCount) * 100)) : 0;

        const dropOffFromPrev =
            idx === 0 || prevReached === 0
                ? 0
                : Math.max(0, Math.round(((prevReached - reachedCount) / prevReached) * 100));

        if (idx > 0 || reachedCount > 0) {
            prevReached = Math.max(1, reachedCount);
        }

        const avgTimeSpentMinutes =
            reachedCount > 0 ? Math.round(totalTimeSpent / reachedCount) : 0;

        return {
            chapterId: ch.chapterId,
            chapterOrder: ch.order || idx + 1,
            title: ch.title,
            lessonCount: lessons.length,
            estimatedDurationMinutes: chapterDuration,
            reachedStudents: reachedCount,
            completedStudents: completedChapterCount,
            retentionRate,
            dropOffRate: dropOffFromPrev,
            avgTimeSpentMinutes
        };
    });
}

/**
 * Compute Quiz Difficulty Index & highlight questions with > 50% failure rate.
 */
function buildQuizDifficultyMetrics(course, submissions = []) {
    const questionMeta = new Map();
    const quizLessons = [];

    for (const ch of course?.chapters || []) {
        for (const les of ch.lessons || []) {
            if (les.contentType === 'quiz' && Array.isArray(les.quiz?.questions)) {
                quizLessons.push({
                    lessonId: les.lessonId,
                    lessonTitle: les.title,
                    passingScorePercentage: les.quiz.passingScorePercentage ?? 80,
                    questionCount: les.quiz.questions.length
                });
                les.quiz.questions.forEach((q, idx) => {
                    questionMeta.set(`${les.lessonId}:${q.questionId}`, {
                        lessonId: les.lessonId,
                        lessonTitle: les.title,
                        questionId: q.questionId,
                        questionOrder: idx + 1,
                        questionText: q.questionText
                    });
                });
            }
        }
    }

    const questionStats = new Map();
    const lessonSummaryMap = new Map();

    for (const sub of submissions) {
        if (!lessonSummaryMap.has(sub.lessonId)) {
            lessonSummaryMap.set(sub.lessonId, { total: 0, passed: 0, scoreSum: 0 });
        }
        const lStat = lessonSummaryMap.get(sub.lessonId);
        lStat.total += 1;
        if (sub.passed) lStat.passed += 1;
        lStat.scoreSum += Number(sub.scorePercentage) || 0;

        for (const ans of sub.answers || []) {
            const key = `${sub.lessonId}:${ans.questionId}`;
            if (!questionStats.has(key)) {
                questionStats.set(key, { attempts: 0, wrongCount: 0 });
            }
            const qs = questionStats.get(key);
            qs.attempts += 1;
            if (!ans.isCorrect) qs.wrongCount += 1;
        }
    }

    const questionDifficulty = [];
    for (const [key, meta] of questionMeta.entries()) {
        const stats = questionStats.get(key) || { attempts: 0, wrongCount: 0 };
        const failureRate =
            stats.attempts > 0 ? Math.round((stats.wrongCount / stats.attempts) * 100) : 0;
        const hardFlagged = stats.attempts > 0 && failureRate > 50;

        questionDifficulty.push({
            ...meta,
            attempts: stats.attempts,
            wrongCount: stats.wrongCount,
            failureRate,
            hardFlagged,
            difficultyTier: hardFlagged
                ? 'High Difficulty (>50% Fail)'
                : failureRate >= 25
                ? 'Moderate'
                : 'Optimal'
        });
    }

    questionDifficulty.sort((a, b) => b.failureRate - a.failureRate || b.attempts - a.attempts);

    const quizSummaries = quizLessons.map((qLes) => {
        const lStat = lessonSummaryMap.get(qLes.lessonId) || { total: 0, passed: 0, scoreSum: 0 };
        return {
            ...qLes,
            totalAttempts: lStat.total,
            passRate: lStat.total > 0 ? Math.round((lStat.passed / lStat.total) * 100) : 0,
            avgScore: lStat.total > 0 ? Math.round(lStat.scoreSum / lStat.total) : 0
        };
    });

    return {
        quizSummaries,
        questionDifficulty,
        hardQuestionCount: questionDifficulty.filter((q) => q.hardFlagged).length
    };
}

/**
 * Logistic-weighted ML Dropout Risk Predictor:
 * Combines inactivity gap (days since lastAccessedAt), progress completion %,
 * average quiz performance, and failed quiz attempts to classify High / Medium / Low risk.
 */
function predictCourseDropoutRisks({
    course,
    enrollments = [],
    progressRecords = [],
    quizSubmissions = [],
    nowMs = Date.now()
}) {
    const progressByStudent = new Map(
        progressRecords.map((p) => [p.studentId.toString(), p])
    );

    const quizzesByStudent = new Map();
    for (const sub of quizSubmissions) {
        const sid = sub.studentId.toString();
        if (!quizzesByStudent.has(sid)) quizzesByStudent.set(sid, []);
        quizzesByStudent.get(sid).push(sub);
    }

    const predictions = [];

    for (const enr of enrollments) {
        if (!enr.studentId) continue;
        const studentObj = enr.studentId._id ? enr.studentId : { _id: enr.studentId, name: 'Learner', email: '' };
        const sid = studentObj._id.toString();

        const prog = progressByStudent.get(sid);
        const progressPct = prog
            ? Math.round(prog.percentage || 0)
            : enr.status === 'completed'
            ? 100
            : 0;

        const isCompleted = Boolean(prog?.isCompleted || progressPct >= 100 || enr.status === 'completed');
        if (isCompleted) continue; // Graduated learners have 0 dropout risk

        const lastTouchMs = new Date(enr.lastAccessedAt || enr.enrolledAt || nowMs).getTime();
        const daysInactive = Math.max(0, Math.round(((nowMs - lastTouchMs) / 86400000) * 10) / 10);

        const subs = quizzesByStudent.get(sid) || [];
        const failedQuizAttempts = subs.filter((s) => !s.passed).length;
        const avgQuizScore =
            subs.length > 0
                ? Math.round(subs.reduce((s, q) => s + (Number(q.scorePercentage) || 0), 0) / subs.length)
                : 80;

        // Weighted linear logit z calibrated for EdTech dropout probability
        const inactivityFeature = Math.min(daysInactive, 21) * 0.32;
        const stallFeature = ((100 - progressPct) / 100) * 1.4;
        const quizDeficitFeature = (Math.max(0, 80 - avgQuizScore) / 100) * 1.8;
        const failedQuizFeature = Math.min(failedQuizAttempts, 4) * 0.55;
        const logit = -2.25 + inactivityFeature + stallFeature + quizDeficitFeature + failedQuizFeature;

        const riskScore = Math.min(99, Math.max(5, Math.round(sigmoid(logit) * 100)));
        const riskLevel = riskScore >= 70 ? 'High' : riskScore >= 40 ? 'Medium' : 'Low';

        const riskFactors = [];
        if (daysInactive >= 3) riskFactors.push(`Inactive for ${Math.round(daysInactive)} days`);
        if (progressPct < 35) riskFactors.push(`Stalled at ${progressPct}% completion`);
        if (failedQuizAttempts > 0) riskFactors.push(`${failedQuizAttempts} failed quiz attempt(s)`);
        if (riskFactors.length === 0) riskFactors.push('Steady engagement pace');

        const suggestedNudge =
            riskLevel === 'High'
                ? `Hi ${studentObj.name?.split(' ')[0] || 'there'}, we noticed you paused in "${
                      course.title
                  }". Resume your next lesson or ask Luma AI if you're stuck!`
                : riskLevel === 'Medium'
                ? `Keep your momentum going in "${course.title}" — you're ${progressPct}% of the way there!`
                : 'On track — no intervention needed.';

        predictions.push({
            studentId: sid,
            studentName: studentObj.name || 'Enrolled Student',
            studentEmail: studentObj.email || '',
            courseId: course._id.toString(),
            courseTitle: course.title,
            progressPercentage: progressPct,
            daysInactive,
            failedQuizAttempts,
            riskScore,
            riskLevel,
            riskFactors,
            suggestedNudge
        });
    }

    predictions.sort((a, b) => b.riskScore - a.riskScore);
    return predictions;
}

module.exports = {
    buildChapterFunnel,
    buildQuizDifficultyMetrics,
    predictCourseDropoutRisks
};
