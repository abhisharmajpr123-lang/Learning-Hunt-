# Learn Hunt — Feature Plan

## Track A: Learning Management System

### Day 1 — Plan
- [x] Problem statement, product scope and MVP feature list
- [x] GitHub repository and project foundation

### Day 2 — Database schema and wireframes
- [x] MongoDB collections and relationships in `docs/database-schema.md`
- [x] Four key wireframes in `docs/wireframes.md`
- [x] Three role-specific portals: developer, teacher and student
- [x] Light minimal responsive design
- [x] Demo subject discovery and selection
- [x] Demo activity/progress views for videos, quizzes, assignments and tests
- [x] Teacher assessment workspace and student progress table
- [x] Developer catalogue, user and report views

### Day 5 — Login API and protected routes
- [x] `POST /api/auth/login` returns a JWT for valid credentials
- [x] `requireAuth` middleware blocks requests without a valid Bearer token
- [x] Protected `GET /api/auth/me` returns 401 without a token and user data with one
- [x] Identical `401` for unknown email and wrong password (no account enumeration)
- [x] Helmet security headers, login and signup rate limiting on failed attempts only (10 per 2 minutes each) and `Cache-Control: no-store` on auth responses
- [x] Unit tests plus a MongoDB in-memory integration test for the full auth flow

### Day 6 — CRUD APIs for the main entity
- [x] `Subject` model with a unique `name` + `category` index and a `teacher` owner
- [x] `POST /api/subjects`, `GET /api/subjects`, `GET /api/subjects/:id`, `PATCH /api/subjects/:id` and `DELETE /api/subjects/:id`, all behind `requireAuth`
- [x] Ownership: only the owning teacher or a developer can update or delete a subject
- [x] The `teacher` field comes from the verified token, never from the request body
- [x] Validation for subject input plus `409` on duplicate names within a category
- [x] Integration tests covering the CRUD flow, 401s, 403s, 400s, 404s and 409

### Day 7 — Related entities, search and pagination
- [x] `Course` model related to `Subject`, with embedded ordered sections and lessons
- [x] Nested course APIs: `POST`/`GET /api/subjects/:subjectId/courses`, all behind `requireAuth`
- [x] Course preview API returning numbered sections and lessons, plus an `outline` on list items
- [x] Automatic lesson numbering (`Lesson 1, 2, 3…`) with a course-wide lesson number
- [x] Empty-state message for a course with no lessons
- [x] Case-insensitive search (`q`) with escaped regex input
- [x] Filters for level, subject, category and published state
- [x] Pagination with `page`/`limit` and `total`, `totalPages`, `hasNextPage`, `hasPreviousPage` metadata
- [x] Sections and lessons can be added incrementally; deleting a subject removes its courses
- [x] Integration tests for courses, sections, lessons, ownership, empty states, search and pagination

### Day 8 — Frontend setup, routing and auth screens
- [x] `src/lib/api.js` API client with a normalized error type and the auth endpoints
- [x] `AuthProvider` stores the JWT and hydrates the session from `GET /api/auth/me` on reload
- [x] Real signup and login screens wired to `POST /api/auth/signup` and `POST /api/auth/login`; signup signs you in afterwards
- [x] Server errors, including field-level validation messages, are shown on the form
- [x] react-router-dom routes with a `RequireAuth` guard and role-aware portals at `/{role}/{page}`
- [x] A signed-out visitor is redirected to `/login`; a role that does not own the URL is redirected to its own portal
- [x] Sign out clears the token and returns to the login screen
- [x] The localStorage demo login and the shared demo passwords are gone

### Day 9 — Live data in the portals
- [x] Sample subject and course arrays removed; subject lists read `GET /api/subjects`
- [x] Server-side search (`q`) plus category and published filters, debounced in the toolbar
- [x] Pagination controls driven by the API's `totalPages` / `hasNextPage` / `hasPreviousPage`
- [x] Each subject expands into its courses from `GET /api/subjects/:subjectId/courses`
- [x] Course outline at `/{role}/courses/:id` with numbered sections and lessons from `GET /api/courses/:id`
- [x] Loading, empty and error states with retry on every live screen
- [x] Teacher portal reads `teacher=me`; the developer add-subject form posts to the API

### Day 12 — Unit videos, account progress and a sync warning
- [x] A unit heading on the syllabus page opens its own page at `/{role}/syllabus/:trackId/:subjectId/unit/:index`
- [x] The unit page shows the unit title, its class/subject and every chapter as chips, painted from local curriculum data so it never waits on YouTube
- [x] `GET /api/curriculum/:trackId/:subjectId/units/:unitIndex/videos` searches YouTube for the unit's first, middle and last chapters, interleaves and de-duplicates the results and returns at most 12
- [x] `server/lib/youtube.js` reads the public results page without an API key, with a six-hour cache, shared in-flight queries, a four-request limit, a timeout, one retry and no negative caching
- [x] Skeleton cards while videos load, inline playback with Close and Watch on YouTube, and a YouTube search link when nothing is found
- [x] `GET`/`PUT /api/study` keep the chosen subjects, class picks, activity feed, XP, streak and daily counters on the account; ids, dates, types and counters are validated and clamped
- [x] Saving stays paused until the account's study has loaded, the load is retried three times, and a later success merges progress made in the meantime instead of replacing it
- [x] A warning with a retry button appears when progress cannot be loaded, so saving is never silently paused
- [x] Greetings read the signed-in account's name
- [x] 24 new tests since Day 10 (unit videos, study profile, merge helpers); `npm test` → 72 passing

### Day 13 — Watch history and one reward rule
- [x] `Videos completed` on the overview and My progress opens a watch-history page at `/{role}/videos`, listing every unit lesson opened with its subject, unit and date
- [x] A lesson is recorded once, by YouTube video id, when it is played on a unit page; a rewatch adds nothing and same-titled lessons stay separate
- [x] Watch rows persist through `PUT /api/study` with their `videoId`, so the history survives reloads and sign-out; sample activity rows are never shown as watched
- [x] A first watch earns its 20 XP, streak day and daily mission
- [x] XP, streak and daily-mission rules live in `src/lib/rewards.js` and are shared by real watches and the demo activity buttons
- [x] The demo "Complete a video" button and the unused completed-lessons list are removed from the client, the merge helpers and the study API
- [x] History dates read Today / Yesterday / a real date rather than a stored label
- [x] `npm test` → 72 passing

### Day 15 — Account settings, light/dark theme and the end of course enrolment
- [x] A student's name in the sidebar opens `/{role}/account` with the signed-in name, email, chosen subjects, watched videos, XP and streak, plus Account settings and Sign out
- [x] `/{role}/settings` edits the name and email shown across the portal through `PATCH /api/auth/me`; validation answers `400` and an email already used answers `409`
- [x] Password change through `PATCH /api/auth/password` requires the current password and refuses reusing it
- [x] Reset learning data calls `DELETE /api/study` after a confirmation step, clearing subjects, class picks, watch history, scores, XP, streak and daily missions
- [x] Light and dark themes, chosen in Settings and saved in the browser; the saved theme is applied before the first render
- [x] Course enrolment removed: the model, routes, hook, indexes and tests are gone, and a course outline no longer checks enrolment
- [x] Settings integration tests cover profile, password and reset, including 401s and per-account isolation; `npm test` → 104 passing

### Core product features
- [x] Real signup and login against the API, with role-aware portal routing
- [x] Student subject selection and discovery over the live catalogue
- [x] Paginated subject list with search and filters, and a course outline screen in every portal
- [x] Learning activity feed and progress breakdown, stored on the account through `/api/study`
- [x] Teacher assessment workspace and learner progress view (demo)
- [x] Developer subject catalogue and user/report views (demo)
- [x] Real registration and secure authentication
- [ ] Server-side role-based authorization
- [x] MongoDB persistence for users, subjects and courses
- [x] Subject interest selection saved on the account, with the per-account localStorage copy only as an offline cache
- [x] Teacher course/lesson authoring through the API (no media upload yet)
- [ ] Lesson playback tracking and server-calculated course progress
- [ ] Quiz grading, assignment review and test workflows
- [ ] Server-calculated progress and analytics
- [ ] PDF certificate generation

## Heavy feature (Days 11–12)
- [ ] Quiz module with automatic grading
- [ ] Downloadable PDF certificate after required lessons and final quiz are completed

## Quality goals
- Responsive on mobile, tablet and desktop
- Accessible labels and keyboard-friendly controls
- Validate input on client and server
- Keep secrets in environment variables; never commit `.env`
- Store password hashes only, never plaintext passwords
- Enforce role and ownership checks on every protected API
- Calculate scores and progress on the server
- Add tests for authentication, progress and grading

## Current implementation note
Subjects, courses and the CBSE catalogue are live: the portals read the catalogue from the API, a student chooses CBSE subjects and catalogue subjects in one place (stored on the account via GET/PUT /api/study) and sees them on My subjects, and the developer screen writes subjects back. A student's chosen subjects, class picks, activity feed and XP/streak now live on the account via `GET`/`PUT /api/study`, with the browser cache only as a per-account offline copy that is merged, never blindly restored, and a visible warning when that load fails. Unit pages pull YouTube lessons for the unit's chapters without an API key.

What is still demo data: the counters are calculated in the browser and only stored by the server (no server-side lesson playback tracking), teacher and developer tables are still fixed sample rows, and quizzes have no automatic grading or certificates yet.
