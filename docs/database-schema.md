# Learn Hunt — MongoDB schema

This is the data model behind Learn Hunt. Three collections are live and served by the connected API in `server/`: `users`, `subjects` and `courses` (a course embeds its sections and lessons). The remaining tables below describe planned milestones and are not created yet.

The `users`, `subjects` and `courses` tables match `server/models/*.js`: field names, types, defaults and limits are the ones the Mongoose models enforce.

A student's subject selection is not a separate collection: the chosen subjects and class picks are stored on the user record and read/written through `GET`/`PUT /api/study`, together with the activity feed, XP, streak and daily counters.

## Principles
- Three explicit roles: `developer`, `teacher`, `student`.
- A teacher may manage only assigned subjects/courses; a student may access only their own learning records.
- Use ObjectId references for independently queried entities.
- Store password hashes only (bcrypt, 12 rounds, applied in a `pre('save')` hook); never plaintext passwords.
- Calculate grades and progress on the server, not from client-submitted percentages.
- Developer accounts are provisioned by a trusted process, never public self-registration.

## Collections

### users
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `name` | String | Required, trimmed, 2–60 characters |
| `email` | String | Required, trimmed and lowercased, unique index |
| `password` | String | Required bcrypt hash, at least 8 characters at signup; `select: false`, so it is never returned by a query unless asked for |
| `role` | String | Enum: `developer`, `teacher`, `student`; defaults to `student` |
| `study.selected` | String[] | Chosen subject ids, default `[]` |
| `study.classes` | Mixed | Class picks per track and subject, default `{}` |
| `study.activities` | Mixed[] | Activity feed rows, default `[]` |
| `study.rewards` | Object | `xp`, `streak`, `lastActive` and the `daily` counters (`date`, `video`, `quiz`, `assignment`, `test`, `total`) |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

### subjects
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `name` | String | Required, trimmed, 2–80 characters; unique together with `category` |
| `category` | String | Required, trimmed, 2–40 characters |
| `description` | String | Default `''`, max 500 characters |
| `teacher` | ObjectId | Required reference to a teacher user, indexed; taken from the token, never the request body |
| `published` | Boolean | Defaults to `false` |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

### courses
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `title` | String | Required, trimmed, 2–120 characters |
| `description` | String | Default `''`, max 500 characters |
| `level` | String | Enum: `beginner`, `intermediate`, `advanced`; defaults to `beginner` |
| `subject` | ObjectId | Required reference to a subject, indexed |
| `teacher` | ObjectId | Required reference to a teacher user, indexed |
| `published` | Boolean | Defaults to `false` |
| `sections` | Section[] | Embedded ordered sections, default `[]`; array position is the lesson order |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

#### Embedded sections and lessons

Sections and lessons are not separate collections: they live inside the course document, and lesson numbers (`Lesson 1, 2, 3…`, plus a course-wide number) are derived from array order so they cannot drift.

- `sections[].title`: String, required, 2–100 characters.
- `sections[].lessons`: Lesson[], default `[]`.
- `lessons[].title`: String, required, 2–140 characters.
- `lessons[].content`: String, default `''`, max 2000 characters — lesson notes, not media.
- `lessons[].durationMinutes`: Number, 0–600, default `0`. Video lessons are pulled from YouTube on the unit page instead of being stored here.

### subjectSelections (planned, not implemented)
- `studentId`: ObjectId reference to a student user.
- `subjectId`: ObjectId reference to a subject.
- `selectedAt`: Date; `status`: active, paused, removed.
- Unique compound index: `{ studentId: 1, subjectId: 1 }`.

This collection does not exist yet. The app keeps no separate enrolment record: the chosen subjects are the only course selection, they live on the user record, and they are read and written through `GET`/`PUT /api/study` along with the class picks, activity feed, XP, streak and daily counters.

### lessonProgress (planned, not implemented)
- `studentId`, `lessonId`: ObjectId references.
- `watchedSeconds`: Number; `completed`: Boolean.
- `lastViewedAt`, optional `completedAt`: Date.
- Unique compound index: `{ studentId: 1, lessonId: 1 }`.

### assessments (planned, not implemented)
- `subjectId`: required ObjectId; optional `courseId`: ObjectId.
- `teacherId`: ObjectId reference to teacher user.
- `type`: quiz, assignment or test.
- `title`, `instructions`, `dueAt`, `maxScore`, `publishedAt`.
- `questions`: quiz/test question array. Correct answer keys remain server-side.

### assessmentSubmissions (planned, not implemented)
- `assessmentId`, `studentId`: ObjectId references.
- `answers`: submitted responses; `fileUrls`: optional assignment attachments.
- `score`, `feedback`, `status`: submitted, graded, returned.
- `submittedAt`, `gradedAt`: Date.
- Score is set by server grading or authorised teacher only.

### certificates (planned, not implemented)
- `studentId`, `courseId`: ObjectId references.
- Unique `certificateCode`, `issuedAt`, `assetUrl`.
- Issue only after server-verified lesson completion and final assessment pass.

## Relationships
- Teacher user 1 → many subjects and courses.
- Subject 1 → many courses and assessments.
- Course 1 → many lessons.
- Student many ↔ many subjects through `subjectSelections` (planned).
- Student 1 → many lessonProgress records and assessmentSubmissions.
- Assessment 1 → many assessmentSubmissions.

## Recommended indexes
- users: unique `{ email: 1 }`.
- subjects: unique `{ name: 1, category: 1 }`; `{ teacher: 1 }`.
- courses: `{ subject: 1, createdAt: -1 }`; `{ subject: 1 }` and `{ teacher: 1 }`.
- subjectSelections: unique `{ studentId: 1, subjectId: 1 }`.
- lessonProgress: unique `{ studentId: 1, lessonId: 1 }`.
- assessments: `{ subjectId: 1, type: 1, publishedAt: -1 }`.
- assessmentSubmissions: `{ assessmentId: 1, studentId: 1 }`.
- certificates: unique `{ certificateCode: 1 }`.

## Progress calculation
Keep raw evidence in lessonProgress and assessmentSubmissions. Derive progress from required completed lessons and required final assessment. Show video completion, quiz scores, assignment review and test performance separately rather than hiding them inside one unexplained score.
