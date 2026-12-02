# Learn Hunt — what I've built so far

A summary of the Learn Hunt LMS prototype through Day 15 of the ALTA BUILDER 30 Track A challenge: what exists, what works against the API, and what is still demo data.

## What Learn Hunt is

Learn Hunt is a Learning Management System prototype for students, teachers and developers.

- **Students** choose subjects, work through a CBSE-style syllabus, watch lessons, take chapter quizzes, submit assignments and track XP, streak, watch history and daily missions.
- **Teachers** see the subjects they own, their live course outlines, a sample student table and a demo assessment workspace.
- **Developers** manage the subject catalogue, user/role table and platform reports.

The frontend is React 18 + Vite 6 with plain CSS and `lucide-react`; the backend is Node.js + Express with MongoDB (Mongoose). Authentication is bcrypt + JWT, and `npm test` runs 104 tests against the real Express app and an in-memory MongoDB.

## Timeline

| Day | What shipped |
| --- | --- |
| 1 | Problem statement, scope, MVP feature list, repository |
| 2 | MongoDB schema, four wireframes, three role portals, demo subject discovery and activity tracking |
| 4 | User model and roles, signup API, bcrypt hashing, gamification demo (XP, levels, streak, badges) |
| 5 | Login API, JWT, `requireAuth`, `/api/auth/me`, helmet, rate limiting, `no-store` on auth responses |
| 6 | Subject CRUD with validation, duplicate handling and owning-teacher/developer permissions |
| 7 | `Course` model with embedded sections and lessons, course APIs, automatic lesson numbering, search, filters, pagination |
| 8 | Frontend routing, `AuthProvider`, real signup/login screens, `RequireAuth` and role-aware portals |
| 9 | Live catalogue in every portal: server-side search, filters, pagination, course outline, loading/empty/error states |
| 12 | Unit pages and YouTube lesson search, account-stored study data via `GET`/`PUT /api/study`, merge logic and sync warning |
| 13 | Watch history page, one video-id-based watch record, rewards maths in `src/lib/rewards.js` |
| 15 | Account screen, settings (profile, password, reset learning data), light/dark theme, course enrolment removed |

Days are documented in [README.md](./README.md) and [FEATURES.md](./FEATURES.md); the detailed API notes live in `README-DAY4.md` through `README-DAY7.md`.

## Features

### Accounts and authentication

- Signup creates a student account; `role` defaults to `student` in the model, and teacher/developer roles are assigned in MongoDB.
- Login returns a signed JWT; tokens carry only the user id and role and expire (`JWT_EXPIRES_IN`, default `1d`).
- `requireAuth` rejects missing, malformed, expired or tampered tokens and reloads the user from MongoDB on every request.
- The same `401 Invalid email or password.` is returned for an unknown email and a wrong password, so accounts cannot be enumerated.
- Helmet security headers, failed-attempt-only rate limiting on login, signup and password change, and `Cache-Control: no-store` on auth and study responses.
- The server refuses to start if `JWT_SECRET` is missing or under 32 characters.

### Account screen and settings (Day 15)

- The student's name/avatar in the sidebar and top bar opens `/{role}/account`: name, email, chosen subjects, watched videos, XP, streak and a learning snapshot, with **Account settings** and **Sign out**.
- `/{role}/settings` edits the name and email shown across the portal (`PATCH /api/auth/me`); validation returns `400` and an email already used by another account returns `409`.
- Password change (`PATCH /api/auth/password`) requires the current password, refuses reusing the current one and stores only a bcrypt hash.
- **Reset learning data** (`DELETE /api/study`) clears chosen subjects, class picks, watch history, scores, XP, streak and daily missions, behind a confirmation step and scoped to the signed-in account.

### Light and dark theme (Day 15)

- A Light/Dark picker in Settings saves the choice per browser in `localStorage` (`learnhunt-theme`).
- The theme is applied to `<html data-theme="…">` before the first render, so a reload never flashes the wrong theme.
- All dark styling hangs off `[data-theme="dark"]` rules in `src/index.css`.

### Student learning

- **Subject discovery:** the live catalogue from `GET /api/subjects`, with debounced search, category/published filters, pagination and a "Showing 1–6 of N" summary.
- **CBSE catalogue:** Classes 9–12 plus JEE and NEET, with subjects and unit/chapter syllabi served from local curriculum data (`server/data/curriculum.js`).
- **Course outlines:** `/{role}/courses/:id` shows numbered sections and lessons, using the course-wide `courseNumber` derived from array order.
- **Unit videos:** `/{role}/syllabus/:trackId/:subjectId/unit/:index` paints from local curriculum data, then loads YouTube results for the unit's first, middle and last chapters. Results are interleaved, de-duplicated and capped at 12; videos play inline with a YouTube fallback link.
- **Study profile:** chosen subjects (catalogue ids and CBSE keys), class picks, activity feed, XP, streak and daily counters are stored on the user record via `GET`/`PUT /api/study`, validated and clamped server-side.
- **Offline safety:** saving stays paused until the account's study has loaded; a failed load is retried and the next success merges (union of subjects/activities, higher counters) instead of replacing progress. A visible warning with **Try again** says when saving is paused.
- **Watch history:** `/{role}/videos` lists every lesson opened on a unit page, newest first, recorded once by YouTube video id and kept through reloads and sign-out.
- **Rewards:** XP, streak, level and daily missions are calculated by one shared module (`src/lib/rewards.js`); a first watch earns 20 XP and its daily mission.
- **Assignments:** `GET /api/assignments` returns the chapter's written task; `POST /api/assignments/submit` marks the answer out of 10 with two sentences of feedback and saves the submission in the `submissions` collection (`GET /api/assignments/submission` returns this student's marks).
- **Progress views:** activity feed and subject insights on the overview and My progress; counters are browser-calculated but persisted on the account.

### Teacher workspace

- Overview with live subject count and sample class metrics; "My subjects" reads `GET /api/subjects?teacher=me` and expands into live course outlines.
- Assessments screen to pick Quiz/Assignment/Test and a title (demo only, nothing is saved), plus sample recent submissions.
- Students screen with a fixed sample learner table.

### Developer portal

- Live subject catalogue over `/api/subjects`, with an add-subject form that posts to the API and refreshes the list.
- User management and platform report screens using fixed sample rows.

### Documentation

- `README.md` — project overview, setup, tests and the day-by-day build log.
- `FEATURES.md` — feature plan by day, core feature checklist, quality goals and the current implementation note.
- `docs/database-schema.md` — schema matching the live Mongoose models, with planned collections marked.
- `docs/wireframes.md` — the four key screens.
- `README-DAY4.md` … `README-DAY7.md` — API and test notes for those milestones.

## API surface

| Method and path | Purpose |
| --- | --- |
| `GET /health` | API and database health |
| `POST /api/auth/signup` | Create a student account |
| `POST /api/auth/login` | Sign in and receive a JWT |
| `GET /api/auth/me` | The signed-in user |
| `PATCH /api/auth/me` | Update name and email |
| `PATCH /api/auth/password` | Change password (current password required) |
| `/api/subjects` (CRUD) | Subject catalogue, search, filters, pagination, `teacher=me` |
| `/api/subjects/:subjectId/courses` | List and create courses under a subject |
| `/api/courses/:id` (CRUD) | Course preview with numbered sections/lessons, updates and deletes |
| `/api/curriculum` and `/api/curriculum/:trackId/:subjectId` | CBSE classes, subjects and syllabi |
| `GET /api/curriculum/:trackId/:subjectId/units/:unitIndex` | One unit and its chapters |
| `GET /api/curriculum/:trackId/:subjectId/units/:unitIndex/videos` | Up to 12 YouTube videos for the unit |
| `GET`/`PUT`/`DELETE /api/study` | Read, save or reset the account's study data |
| `GET /api/quizzes?topic=…` | A generated chapter quiz |
| `POST /api/quizzes/warm` | Pre-generate a chapter's quiz and assignment |
| `GET /api/assignments`, `GET /api/assignments/submission`, `POST /api/assignments/submit` | Chapter assignment, this student's marks, submit an answer for marking |

All routes under `/api` except signup/login require a Bearer token.

## Data model

Live collections: `users`, `subjects`, `courses` (with embedded sections and lessons), `submissions` and `chapterbanks` (generated chapter content cache).

Planned but not implemented: `subjectSelections`, `lessonProgress`, `assessments`, `assessmentSubmissions`, `certificates`. A student's subject selection currently lives on the user record via `/api/study`.

## Testing and CI

- `npm test` → **104 passing**, across 16 files: validation and JWT units, auth flow (including rate limiting and tampered tokens), settings (profile, password, reset with per-account isolation), subject and course CRUD, search/pagination helpers, curriculum and unit videos (with a stubbed YouTube fetch), study profile and merge helpers, quizzes, assignments and rewards.
- `npm test` and `npm run build` run on every push and pull request through GitHub Actions (`.github/workflows/ci.yml`).

## What is real and what is still demo

**Real:** accounts, authentication and roles, account settings and password change, subject/course CRUD with permissions, the catalogue and CBSE syllabi, account-stored study data, watch history, unit video search, generated quizzes and marked assignments.

**Demo:** teacher class metrics, assessment creation, the student table, developer user/report tables, and the XP/streak/daily-mission counters (calculated in the browser and stored, not derived server-side). Quizzes have no server-side grading record beyond the activity feed, and there are no certificates yet.

## Next steps

1. Server-side lesson playback tracking and server-calculated course progress.
2. Teacher authoring screens for courses, sections and lessons — the APIs already exist.
3. Move the student's subject selection into a `subjectSelections` collection.
4. Server-calculated progress and analytics, quiz grading records, and PDF certificates.
