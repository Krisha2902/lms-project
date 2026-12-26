# Axlero LMS API Reference (`v2.0.0-master-release`)

Base URL: `/api` (compressed cleanly with Brotli `br` or `gzip` when `Accept-Encoding` is sent; SSE routes stream uncompressed).

## 1. Health & Cache Telemetry
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Service status & release version (`2.0.0-master-release`). |
| `GET` | `/api/health/cache` | Public | Live Redis/Memory cache hits, misses, hit rate, invalidations & uptime. |

## 2. Authentication (`/api/auth`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a `student` or `instructor` account & return JWT. |
| `POST` | `/api/auth/login` | Public | Authenticate user & issue Bearer JWT. |
| `GET` | `/api/auth/me` | Protected | Fetch logged-in user profile. |

## 3. Courses, Search & Curriculum (`/api/courses`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/courses` | Public (Cached) | Search & multi-filter (`q`, `category`, `level`, `priceType`, `minDuration`, `maxDuration`, `sort`). Returns `X-Cache` & `X-Response-Time-Ms`. |
| `GET` | `/api/courses/suggestions` | Public (Cached) | Fast debounced autocomplete (`?q=...`, max 6 results). |
| `GET` | `/api/courses/:slug` | Public (Cached) | Fetch public syllabus (locked lesson assets redacted). |
| `GET` | `/api/courses/instructor/my-courses` | Instructor/Admin | List instructor portfolio + enrollment/revenue stats. |
| `GET` | `/api/courses/instructor/:id` | Instructor/Admin | Fetch editable course draft/curriculum. |
| `POST` | `/api/courses` | Instructor/Admin | Create course draft (`tags`, `level`, `price`, etc.). |
| `PUT` | `/api/courses/:id/publish` | Instructor/Admin | Toggle draft/published (requires >= 1 chapter & 1 lesson; auto-invalidates cache). |
| `POST/PUT/DELETE` | `/api/courses/:id/chapters...` | Instructor/Admin | Atomic chapter/lesson/quiz/playground CRUD (`$push`, `$set`, `$pull`) + cache invalidation. |
| `GET` | `/api/courses/:courseId/lessons/:lessonId/content` | Enrolled / Preview | Deliver lesson article/quiz/playground or HMAC-signed stream token. |
| `GET` | `/api/courses/:courseId/lessons/:lessonId/stream` | Signed Token | Verify short-lived signed token (`15m`) and stream/resolve embed URL. |

## 4. Enrollments & Classroom (`/api/enrollments`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/enrollments/enroll/:courseId` | Protected | Enroll learner in a published course. |
| `GET` | `/api/enrollments/check/:courseId` | Protected | Check active enrollment status. |
| `GET` | `/api/enrollments/my-courses` | Protected | Student enrolled catalog with progress & `resumeLessonId`. |
| `GET` | `/api/enrollments/classroom/:courseId` | Enrolled Student | Load sanitized syllabus, progress & auto-resume target. |

## 5. Linear Progress, Quizzes & Certificates
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/progress/complete-lesson` | Enrolled Student | Sequential completion guard, updates % & auto-issues certificate at 100%. |
| `PATCH` | `/api/progress/current-lesson` | Enrolled Student | Sync active resume cursor. |
| `GET` | `/api/progress/:courseId` | Enrolled Student | Fetch completion state (< 200ms SLA). |
| `POST` | `/api/quizzes/:courseId/lessons/:lessonId/submit` | Enrolled Student | Grade MCQ submission, enforce max attempts, unlock next module & trigger progress. |
| `GET` | `/api/quizzes/:courseId/lessons/:lessonId/status` | Enrolled Student | Fetch attempts used, best score & pass state. |
| `POST` | `/api/certificates/claim/:courseId` | Enrolled Student | Claim or fetch immutable certificate once 100% completed. |
| `GET` | `/api/certificates/my` | Protected | List earned student certificates. |
| `GET` | `/api/certificates/verify/:certificateId` | Public | Cryptographic verification endpoint (`LUMA-...` ID lookup). |

## 6. Engagement, AI, Notes, Realtime, Reviews & Analytics
| Area | Key Endpoints |
| :--- | :--- |
| **Q&A & AI** (`/api/discussions`, `/api/ai`) | `GET/POST /api/discussions/:courseId/lessons/:lessonId`, `POST .../replies`, `POST /api/ai/tutor/:courseId/lessons/:lessonId`, `POST /api/ai/generate-quiz` |
| **Private Notes** (`/api/notes`) | `GET /api/notes/:courseId`, `POST /api/notes/:courseId/lessons/:lessonId`, `PUT/DELETE /api/notes/:noteId`, `GET /api/notes/:courseId/export` (Markdown `.md`) |
| **Realtime & Notifications** | `GET /api/realtime/stream` (SSE), `POST /api/realtime/presence/heartbeat`, `GET/POST /api/announcements`, `GET/PATCH /api/notifications` |
| **Reviews** (`/api/reviews`) | `GET /api/reviews/course/:courseId`, `POST /api/reviews/course/:courseId` (`>=25%` progress required), `POST /api/reviews/:reviewId/helpful`, `DELETE /api/reviews/:reviewId` |
| **Instructor Analytics** (`/api/analytics`) | `GET /api/analytics/instructor/courses` (overview, chapter drop-off funnel, quiz difficulty `>50%` fail, ML dropout risk), `POST /api/analytics/instructor/nudge` |
