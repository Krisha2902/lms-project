const { normalizeAndValidateQuiz } = require('../utils/quizValidator');

/**
 * Extract structured context chunks from the active lesson and surrounding chapter syllabus.
 */
function buildLessonContextChunks({ course, chapter, lesson }) {
    const chunks = [];

    if (course?.title) {
        chunks.push({
            source: `Course Overview: ${course.title}`,
            text: [course.subtitle, course.description].filter(Boolean).join(' ').trim()
        });
    }

    if (chapter?.title) {
        const siblingTitles = (chapter.lessons || []).map((l) => l.title).join(', ');
        chunks.push({
            source: `Chapter: ${chapter.title}`,
            text: `${chapter.summary || ''} Lessons in this chapter: ${siblingTitles}`.trim()
        });
    }

    if (lesson?.textContent) {
        const sections = lesson.textContent
            .split(/\n{2,}/)
            .map((s) => s.trim())
            .filter(Boolean);

        sections.forEach((sec, idx) => {
            const firstLine = sec.split('\n')[0].replace(/^#+\s*/, '').trim();
            chunks.push({
                source: firstLine ? `${lesson.title} — ${firstLine}` : `${lesson.title} (Note ${idx + 1})`,
                text: sec
            });
        });
    }

    if (lesson?.quiz?.questions?.length) {
        chunks.push({
            source: `${lesson.title} — Key Assessment Topics`,
            text: lesson.quiz.questions.map((q) => q.questionText).join(' ')
        });
    }

    return chunks.filter((c) => c.text && c.text.length > 0);
}

/**
 * Score relevance between a user query and context chunks via keyword overlap.
 */
function retrieveTopChunks(question, chunks, limit = 3) {
    const stopWords = new Set([
        'the', 'is', 'are', 'a', 'an', 'of', 'in', 'on', 'to', 'for', 'and', 'or',
        'what', 'does', 'this', 'mean', 'how', 'why', 'with', 'can', 'you', 'explain'
    ]);

    const tokens = String(question || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s_$-]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 1 && !stopWords.has(t));

    const scored = chunks.map((chunk) => {
        const hay = `${chunk.source} ${chunk.text}`.toLowerCase();
        let score = 0;
        for (const tok of tokens) {
            if (hay.includes(tok)) {
                score += tok.length >= 4 ? 3 : 1;
            }
        }
        return { ...chunk, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
}

/**
 * Try calling optional Gemini API when GEMINI_API_KEY is configured, returning null cleanly if offline/unconfigured.
 */
async function callOptionalGemini(promptText) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || typeof fetch !== 'function') return null;

    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
                apiKey
            )}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: promptText }] }],
                    generationConfig: { temperature: 0.3 }
                })
            }
        );
        clearTimeout(timeout);
        if (!res.ok) return null;
        const json = await res.json();
        return json?.candidates?.[0]?.content?.parts?.[0]?.text || null;
    } catch {
        return null;
    }
}

/**
 * Context-Aware "Ask Luma AI" Lesson Tutor grounded strictly in active course & lesson notes.
 */
async function askLessonTutor({ course, chapter, lesson, question, videoTimestamp = null }) {
    const cleanQuestion = typeof question === 'string' ? question.trim() : '';
    const chunks = buildLessonContextChunks({ course, chapter, lesson });
    const topChunks = retrieveTopChunks(cleanQuestion, chunks, 3);
    const hasMatchedContext = topChunks.some((c) => c.score > 0);
    const citations = topChunks.map((c) => c.source);

    const contextString = topChunks
        .map((c) => `[${c.source}]\n${c.text}`)
        .join('\n\n');

    const timestampNote =
        videoTimestamp !== null && videoTimestamp !== undefined && !Number.isNaN(Number(videoTimestamp))
            ? ` (Question asked at ${Math.floor(Number(videoTimestamp) / 60)}:${String(
                  Math.floor(Number(videoTimestamp) % 60)
              ).padStart(2, '0')})`
            : '';

    const llmPrompt = [
        'You are Luma AI, a concise technical tutor grounded strictly in the provided LMS lesson material.',
        'Do not invent external facts unrelated to this course. Step through code or concepts clearly.',
        `Course: ${course?.title || ''} | Lesson: ${lesson?.title || ''}${timestampNote}`,
        '--- LESSON CONTEXT ---',
        contextString || 'No written notes provided for this video lesson.',
        '--- STUDENT QUESTION ---',
        cleanQuestion
    ].join('\n\n');

    const remoteAnswer = await callOptionalGemini(llmPrompt);
    if (remoteAnswer) {
        return {
            answer: remoteAnswer.trim(),
            citations,
            grounded: true,
            provider: 'gemini-rag'
        };
    }

    // Deterministic Local Context-Grounded RAG Tutor fallback
    const lines = [];
    if (hasMatchedContext) {
        const best = topChunks[0];
        const cleanedExcerpt = best.text
            .replace(/^#+\s*/gm, '')
            .replace(/```[\s\S]*?```/g, (block) => `\n${block}\n`)
            .trim()
            .slice(0, 480);

        lines.push(`Based on **"${lesson.title}"**${timestampNote}, here is how this concept works:`);
        lines.push('');
        lines.push(cleanedExcerpt);
    } else {
        lines.push(
            `Here is guidance scoped to **"${lesson.title}"** in **${course.title}**${timestampNote}:`
        );
        lines.push('');
        if (lesson.textContent) {
            lines.push(
                lesson.textContent.replace(/^#+\s*/gm, '').trim().slice(0, 360)
            );
        } else {
            lines.push(
                `This ${lesson.contentType} lesson sits inside "${chapter?.title || 'this module'}" (${
                    lesson.durationMinutes || 10
                } mins). Focus on the main workflow introduced in this module and compare it against your earlier steps.`
            );
        }
    }

    if (/error|bug|fix|fail|undefined|null|crash|401|403|404|500|syntax/i.test(cleanQuestion)) {
        lines.push('');
        lines.push(
            '**Step-by-step debugging checklist:** 1) Verify your request payload/inputs match the expected schema, 2) Check console/network status codes (`401` auth vs `403` permission vs `400` validation), and 3) Isolate the smallest failing function before re-testing.'
        );
    }

    return {
        answer: lines.join('\n'),
        citations,
        grounded: true,
        provider: 'local-rag'
    };
}

/**
 * 1-Click Instructor AI Quiz Auto-Generator producing Quiz-schema-compatible MCQs from pasted notes/transcript.
 */
async function generateQuizFromContent({
    lessonTitle = 'Module Quiz',
    sourceText = '',
    questionCount = 3,
    passingScorePercentage = 80,
    maxAttemptsAllowed = 3
}) {
    const cleanSource = typeof sourceText === 'string' ? sourceText.trim() : '';
    const count = Math.max(1, Math.min(8, Number(questionCount) || 3));

    const prompt = [
        `Generate ${count} multiple-choice questions for the lesson "${lessonTitle}" based strictly on the notes below.`,
        'Return ONLY valid JSON matching: { "questions": [{ "questionText": string, "options": [string, string, string, string], "correctOptionIndex": number, "explanation": string }] }.',
        '--- SOURCE NOTES ---',
        cleanSource
    ].join('\n\n');

    const remoteRaw = await callOptionalGemini(prompt);
    if (remoteRaw) {
        try {
            const jsonMatch = remoteRaw.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                const validated = normalizeAndValidateQuiz(
                    {
                        passingScorePercentage,
                        maxAttemptsAllowed,
                        questions: parsed.questions
                    },
                    { requireQuestions: true }
                );
                if (validated.valid) {
                    return { quiz: validated.quiz, provider: 'gemini-ai' };
                }
            }
        } catch {
            // Fall through cleanly to local NLP synthesizer
        }
    }

    // Deterministic Local NLP Synthesizer extracting factual statements & definitions
    const rawFacts = cleanSource
        .split(/(?:\n+|(?<=[.!?])\s+)/)
        .map((line) => line.replace(/^[-*#>\d.)\s]+/, '').trim())
        .filter((line) => line.length >= 20 && !line.startsWith('```'));

    const candidateTopics = [
        'Atomic MongoDB updates with $addToSet or $set',
        'Stateless JWT authentication & middleware checks',
        'Validating inputs before database persistence',
        'Enforcing linear progression & prerequisite states',
        'Client-side caching and UI state synchronization',
        'Redacting sensitive server fields from public payloads'
    ];

    const generatedQuestions = [];
    for (let i = 0; i < count; i += 1) {
        const fact = rawFacts[i % Math.max(1, rawFacts.length)] || `${lessonTitle} core architectural principle #${i + 1}`;
        const cleanFact = fact.replace(/`/g, '').slice(0, 140);

        const colonMatch = cleanFact.match(/^([A-Za-z0-9\s/_-]{3,45})\s*(?::|-|means|is)\s+(.{12,})$/i);
        let questionText;
        let correctAnswer;
        let distractors;

        if (colonMatch) {
            const term = colonMatch[1].trim();
            const definition = colonMatch[2].trim();
            questionText = `According to "${lessonTitle}", what best describes ${term}?`;
            correctAnswer = definition.slice(0, 110);
            distractors = candidateTopics.filter((d) => !definition.toLowerCase().includes(d.slice(0, 8).toLowerCase())).slice(0, 3);
        } else {
            questionText = `Which statement accurately reflects a key concept from "${lessonTitle}"?`;
            correctAnswer = cleanFact;
            distractors = [
                'Client-side code alone enforces security without backend checks',
                'Database indexes should always be avoided on lookup fields',
                'Raw internal URLs must always be exposed on public routes'
            ];
        }

        const rotateIdx = i % 4;
        const options = [...distractors.slice(0, 3)];
        options.splice(rotateIdx, 0, correctAnswer);

        generatedQuestions.push({
            questionText,
            options,
            correctOptionIndex: rotateIdx,
            explanation: `Derived from lesson material: "${cleanFact}"`
        });
    }

    const validated = normalizeAndValidateQuiz(
        {
            passingScorePercentage,
            maxAttemptsAllowed,
            questions: generatedQuestions
        },
        { requireQuestions: true }
    );

    return {
        quiz: validated.quiz,
        provider: 'local-nlp'
    };
}

module.exports = {
    askLessonTutor,
    generateQuizFromContent
};
