# Learn Hunt

Learn Hunt is a Learning Management System (LMS) prototype for ALTA BUILDER 30 Track A. Students choose subjects, study lessons and track progress. Teachers manage learning content and assessments; developers manage platform access and the subject catalogue.

## Day 2 — Design + interactive demo

- [x] MongoDB collections and relationships: [database schema](./docs/database-schema.md)
- [x] Four key wireframes: [wireframes](./docs/wireframes.md)
- [x] Three role-specific portals: developer, teacher and student
- [x] Light minimal responsive UI
- [x] Demo subject discovery and selection
- [x] Sample video, quiz, assignment and test activity tracking
- [x] Teacher assessment workspace and learner progress view
- [x] Developer subject catalogue, user management and reports

Signup and login now run against the real authentication API in `server/`. Credentials are checked server-side, the JWT is kept in the browser and re-verified through `GET /api/auth/me` on every reload, and each portal is a protected route. Subject, course and activity content inside the portals is still sample data.

## Signing in

There are no shared demo passwords any more. Start the API and the frontend, open http://localhost:5173 and create an account on the signup screen. You are signed in straight away and land in the student portal.

New accounts are always students, because `User.role` defaults to `student` in `server/models/User.js`. Teacher and developer roles are assigned on the server: create the account, then set its role in MongoDB.

```bash
mongosh learnhunt --eval 'db.users.updateOne({ email: "you@example.com" }, { $set: { role: "teacher" } })'
```

Sign in again after changing the role. The browser never sends a role with signup or login: the API decides which portal a token unlocks, and the router sends you to the portal that matches `user.role`.

## Run locally

Requirements: Node.js 18+ and npm.

```bash
npm install
cp .env.example .env   # then set a random 32+ character JWT_SECRET
npm run dev            # frontend on http://localhost:5173
npm run server         # API on http://localhost:4000 (needs MongoDB)
```

`JWT_SECRET` must be at least 32 characters; the server refuses to start otherwise. Generate one with `openssl rand -hex 32`. `.env` is gitignored — only `.env.example` is committed.

Signing in needs both processes running: the API on port 4000 and the frontend on 5173. The frontend calls `VITE_API_URL` (default `http://localhost:4000`), and the API's `CLIENT_ORIGIN` must match the frontend origin or CORS blocks the request.

## Tests

```bash
npm test
```

Runs 104 tests against the real Express app and an in-memory MongoDB: signup/login validation, JWT and `requireRole` unit tests, search/pagination helper tests, the auth flow (signup → login → protected `/me` → tampered/missing token → rate limiting on failed attempts only), the settings routes (profile update, password change and the study reset, with per-account isolation and 401s), subject CRUD (401s, ownership 403s, validation 400s, duplicate 409s, 404s), nested courses, sections and lessons (numbering, empty states, ownership, search, filters, pagination), the CBSE catalogue and the study profile (`GET`/`PUT /api/study` clamping, per-account isolation, 401s), the unit videos route (with a stubbed YouTube fetch: the unit header needs no network, chapter searches merge, the second visit is cached, a failure still answers and is not cached, 404/401s) and the merge helpers that keep progress made while saving was paused.

`npm test` and `npm run build` also run on every push and pull request through GitHub Actions ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

To verify a production bundle:

```bash
npm run build
npm run preview
```

## Stack

- React 18 + Vite 6
- JavaScript, CSS and lucide-react
- Backend: Node.js + Express in `server/`
- Database: MongoDB + Mongoose
- Authentication: bcrypt password hashing and JWT Bearer tokens with server-side `requireAuth` checks; helmet security headers, failed-attempt-only rate limiting on login and signup and `Cache-Control: no-store` on auth responses
- Frontend session: a small `src/lib/api.js` client, an `AuthProvider` that hydrates from `/api/auth/me`, and react-router-dom routes guarded by `RequireAuth` and `user.role`
- API: subject CRUD at `/api/subjects` and nested course CRUD at `/api/courses` and `/api/subjects/:subjectId/courses`, all behind `requireAuth`, with owning-teacher-or-developer checks on create, update and delete
- Search, filtering and pagination on the subject and course list endpoints, with page metadata (`total`, `page`, `limit`, `totalPages`)
- Account study: `GET`/`PUT /api/study` keeps the chosen subjects, class picks, activity feed (including the video id of every lesson watched), XP, streak and daily counters on the user record, with every field validated and clamped server-side
- Unit videos: `GET /api/curriculum/:trackId/:subjectId/units/:unitIndex` (local metadata) and `.../videos` (three YouTube searches merged into at most 12 videos, cached for six hours)
- Testing: `node --test` with `mongodb-memory-server`

## Role responsibilities

- **Developer:** user access, subject catalogue, teacher assignment and platform reports.
- **Teacher:** assigned subjects, courses, lessons, quizzes, assignments, tests and learner progress.
- **Student:** choose subjects, browse courses, watch lessons, complete assessments and track personal progress.

The separate login portals are a demo convenience. In production, the server determines the authenticated user's role; public users must never be able to grant themselves developer access.

## Next steps

1. Replace the sample student scores and activity feed with database-backed lesson progress and submissions.
2. Teacher authoring screens for courses, sections and lessons — the APIs already exist.
3. Move the student's subject interest selection into a `subjectSelections` collection; it already lives on the account through `/api/study`.

## What I built and what I understood

A student's chosen subjects live on the account, separate from their learning evidence. Learning evidence is stored as individual lesson progress and assessment submissions so video completion, quiz scores, assignment reviews and test results can be reported separately. The current React demo simulates these flows with local state; MongoDB and real authentication are later milestones.

## Day 4 — Authentication + learning intelligence
- [x] User model with student/teacher/developer roles (student is the safe signup default)
- [x] Signup API with input validation and duplicate-email handling
- [x] bcrypt password hashing (12 rounds), password excluded from default query selection
- [x] Health endpoint and Postman smoke-test plan
- [x] Student demo: XP, levels, daily missions, streak and badges
- [x] Score-based topic insights and local progress persistence
- See [Day 4 API and test notes](./README-DAY4.md).

The authentication API is implemented and covered by an in-memory MongoDB integration test. Frontend gamification uses localStorage demo data and is not server verified.

## Day 5 — Login API + protected routes
- [x] `POST /api/auth/login` validates credentials and returns a signed JWT
- [x] Tokens carry only the user id and role, and expire (`JWT_EXPIRES_IN`, default `1d`)
- [x] `requireAuth` returns 401 for missing, malformed, expired or tampered tokens, and reloads the user from MongoDB
- [x] `GET /api/auth/me` returns 401 without a token and user data with one
- [x] Same `401 Invalid email or password.` for unknown email and wrong password
- [x] Server fails fast when `JWT_SECRET` is missing or under 32 characters
- [x] Helmet headers, login and signup rate limiting (10 failed attempts / 2 minutes each; successful requests are not counted) and `Cache-Control: no-store` on auth responses
- See [Day 5 API and test notes](./README-DAY5.md).

## Day 6 — CRUD APIs for the main entity
- [x] `Subject` model: name, category, description, owning teacher and published flag, with a unique name + category index
- [x] `POST /api/subjects`, `GET /api/subjects`, `GET /api/subjects/:id`, `PATCH /api/subjects/:id`, `DELETE /api/subjects/:id` — all behind `requireAuth`
- [x] The owning teacher (from the token) or a developer may update or delete; everyone else gets `403`
- [x] `400` validation, `409` duplicate name within a category, `404` for unknown or malformed ids
- [x] 4 new `validateSubject` unit tests and 5 subject integration tests; `npm test` → 25 passing
- See [Day 6 API and test notes](./README-DAY6.md).

## Day 7 — Related entities, search and pagination
- [x] `Course` model related to `Subject` (one subject has many courses), with embedded ordered `sections` and `lessons`
- [x] `POST /api/subjects/:subjectId/courses` and `GET /api/subjects/:subjectId/courses` — the related-entity APIs, behind `requireAuth`
- [x] Course preview: `GET /api/courses/:id` returns numbered sections and lessons; list items carry an `outline` plus section/lesson counts and total duration
- [x] Lesson numbering is automatic (`Lesson 1, 2, 3…` per section, plus a course-wide `courseNumber`), derived from array order so it can never drift
- [x] Empty-state handling: a course without lessons returns `isEmpty: true` and `message: "This course has no lessons yet."`
- [x] Case-insensitive `q` search on subjects (name, category, description) and courses (title, description), with escaped regex input
- [x] Filters: `level`, `subject`, `category`, `published`, `teacher=me`
- [x] Pagination with `page`, `limit` (max 50) and metadata: `total`, `page`, `limit`, `totalPages`, `hasNextPage`, `hasPreviousPage`
- [x] Sections and lessons can be added to an existing course, and deleting a subject deletes its courses
- [x] 7 new course integration tests and 5 query-helper tests; `npm test` → 41 passing
- See [Day 7 API and test notes](./README-DAY7.md).

## Day 9 — Live catalogue in the portals
- [x] The sample subject and course arrays are gone; every subject list reads `GET /api/subjects` through `src/hooks/useCatalogue.js`
- [x] Search (`q`), category and published filters run on the server, debounced by 300 ms
- [x] Pagination controls built from `totalPages`, `hasNextPage` and `hasPreviousPage`, with a "Showing 1–6 of N" summary
- [x] A subject card expands into its courses from `GET /api/subjects/:subjectId/courses`
- [x] Course outline screen at `/{role}/courses/:id`: numbered sections and numbered lessons, using the course-wide `courseNumber` the API derives from array order
- [x] Loading, empty and error states (with a retry) on every live screen, so an API outage is visible instead of silent
- [x] The teacher portal asks for `GET /api/subjects?teacher=me`; the developer add-subject form posts to `POST /api/subjects` and refreshes the catalogue
- [x] Portal URLs stay role-aware: `/student/courses/:id` is reachable only by a student, and the sidebar keeps its section highlighted

The portal shows whatever MongoDB contains, so an empty database shows empty states. Create a subject from the developer portal (or `POST /api/subjects` with a token) to populate the catalogue.
- See [Day 7 API and test notes](./README-DAY7.md).

## Day 12 — Unit videos, account progress and a sync warning
- [x] Clicking a unit on the syllabus page opens `/{role}/syllabus/:trackId/:subjectId/unit/:index`; the unit heading is a real button ("Watch videos"), not a nested heading
- [x] `GET /api/curriculum/:trackId/:subjectId/units/:unitIndex` answers the unit and its chapters from local curriculum data, so the page paints before YouTube is asked anything
- [x] `GET /api/curriculum/:trackId/:subjectId/units/:unitIndex/videos` searches the unit's first, middle and last chapters in parallel, interleaves the three lists so no chapter fills the grid, de-duplicates by video id and caps the answer at 12
- [x] `server/lib/youtube.js` needs no API key: it reads the public results page, caches a chapter's videos for six hours, shares duplicate in-flight queries, runs four searches at a time, times out after six seconds and retries once; empty answers are not cached, so "Try again" really retries
- [x] Videos play inline with Close and Watch on YouTube links; a failed or empty answer falls back to a YouTube search link instead of a blank page
- [x] `GET`/`PUT /api/study` store the chosen subjects, class picks, activity feed, XP, streak and daily counters on the account, so signing out and back in — or restarting the API — no longer resets progress
- [x] Saving waits until the account's study has loaded and a failed load is retried three times, so defaults can never overwrite an account's real progress
- [x] A load that succeeds after a failure, or a browser cache that is ahead, is merged rather than replaced: union of subjects and activities, the higher counters, the later day
- [x] A visible warning with a **Try again** button says saving is paused when the account's progress cannot be loaded
- [x] The student and teacher greetings use the signed-in account's name instead of a hardcoded one
- [x] 24 new tests since Day 10, including unit-video, study-profile and merge suites; `npm test` → 72 passing

## Day 13 — Watch history and one reward rule
- [x] The `Videos completed` stat on the overview and My progress opens `/{role}/videos`: every unit lesson the student has opened, newest first, with its subject, unit and date
- [x] Playing a lesson on a unit page records it once, by YouTube video id, so a rewatch adds nothing and two lessons with the same title stay separate
- [x] Watch rows keep their `videoId` through `PUT /api/study`, so the history survives reloads and sign-out; only rows with an id count, so the sample activity rows are never listed as watched lessons
- [x] A first watch earns the 20 XP, streak day and daily mission the reward panel promises
- [x] XP, streak and daily-mission maths live in one module (`src/lib/rewards.js`) shared by real watches and the demo activity buttons
- [x] The demo "Complete a video" button is gone, and the completed-lessons list it fed was removed from the client, the merge helpers and the study API
- [x] History dates read Today / Yesterday / a real date, instead of a stored string that never ages
- [x] `npm test` → 72 passing

## Day 15 — Account settings, theme and no course enrolment
- [x] A student's name in the sidebar opens `/{role}/account`: the signed-in name, email, chosen subjects, watched videos, XP and streak, with **Account settings** and **Sign out** on it
- [x] `/{role}/settings` edits the name and email the portal shows everywhere through `PATCH /api/auth/me`; validation answers `400` and an email another account already uses answers `409`
- [x] `PATCH /api/auth/password` needs the current password, refuses the same password again and stores only a hash (same 12 rounds)
- [x] **Reset learning data** clears the chosen subjects, class picks, watch history, scores, XP, streak and daily missions through `DELETE /api/study`, behind a confirmation step
- [x] Light and dark themes, chosen in Settings and saved per browser: the saved theme is applied before the first render, so a reload never flashes the wrong one
- [x] Course enrolment is gone: the `Enrollment` model, `/api/enrollments` routes, the `useEnrolments` hook, their tests and the extra indexes were removed, and a course outline is open to any signed-in student
- [x] 3 settings integration tests (profile, password, reset, with 401s and per-account isolation); `npm test` → 104 passing
