# Learn Hunt — MongoDB schema

This is the data model behind Learn Hunt. Three collections are live and served by the connected API in `server/`: `users`, `subjects` and `courses` (a course embeds its sections and lessons). The remaining tables below describe planned milestones and are not created yet.

The field tables show the target shape of each collection rather than a line-by-line copy of the Mongoose models: the live `User` model keeps the hash in `password` (`select: false`), `Subject` uses `teacher` and `published` instead of `teacherIds` and `status`, and lesson order comes from array position inside a section.

A student's subject selection is not a separate collection: the chosen subjects and class picks are stored on the user record and read/written through `GET`/`PUT /api/study`, together with the activity feed, XP, streak and daily counters.

## Principles
- Three explicit roles: `developer`, `teacher`, `student`.
- A teacher may manage only assigned subjects/courses; a student may access only their own learning records.
- Use ObjectId references for independently queried entities.
- Store password hashes only (Argon2id or bcrypt); never plaintext passwords.
- Calculate grades and progress on the server, not from client-submitted percentages.
- Developer accounts are provisioned by a trusted process, never public self-registration.

## Collections

### users
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `name` | String | Required |
| `email` | String | Required, lowercase, unique |
| `passwordHash` | String | Required secure hash |
| `role` | String | Enum: developer, teacher, student |
| `status` | String | active, suspended |
| `avatarUrl` | String | Optional |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

### subjects
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `name`, `slug` | String | Required; slug unique |
| `description` | String | Required |
| `category` | String | Science, Technology, Languages, etc. |
| `teacherIds` | ObjectId[] | References teacher users |
| `status` | String | draft, published, archived |
| `createdBy` | ObjectId | Reference to users |
| `createdAt`, `updatedAt` | Date | Timestamps |

### courses
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `subjectId` | ObjectId | Reference to subjects |
| `title`, `description` | String | Required |
| `instructorId` | ObjectId | Reference to teacher user |
| `level` | String | beginner, intermediate, advanced |
| `thumbnailUrl` | String | Optional |
| `status` | String | draft, published, archived |

### lessons
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `courseId` | ObjectId | Reference to courses |
| `title` | String | Required |
| `contentType` | String | video, article, resource |
| `contentUrl` | String | Media/resource location |
| `durationSeconds` | Number | Non-negative |
| `position` | Number | Lesson order |
| `isPreview` | Boolean | Defaults false |

### subjectSelections
- `studentId`: ObjectId reference to a student user.
- `subjectId`: ObjectId reference to a subject.
- `selectedAt`: Date; `status`: active, paused, removed.
- Unique compound index: `{ studentId: 1, subjectId: 1 }`.

Choosing a subject expresses interest, and it is the only course selection the app stores: there is no separate enrolment record, so a student reaches a course through the subject they chose rather than by joining it. In the app this selection lives on the user record through `GET`/`PUT /api/study`, which also keeps the class picks, activity feed, XP, streak and daily counters.

### lessonProgress
- `studentId`, `lessonId`: ObjectId references.
- `watchedSeconds`: Number; `completed`: Boolean.
- `lastViewedAt`, optional `completedAt`: Date.
- Unique compound index: `{ studentId: 1, lessonId: 1 }`.

### assessments
- `subjectId`: required ObjectId; optional `courseId`: ObjectId.
- `teacherId`: ObjectId reference to teacher user.
- `type`: quiz, assignment or test.
- `title`, `instructions`, `dueAt`, `maxScore`, `publishedAt`.
- `questions`: quiz/test question array. Correct answer keys remain server-side.

### assessmentSubmissions
- `assessmentId`, `studentId`: ObjectId references.
- `answers`: submitted responses; `fileUrls`: optional assignment attachments.
- `score`, `feedback`, `status`: submitted, graded, returned.
- `submittedAt`, `gradedAt`: Date.
- Score is set by server grading or authorised teacher only.

### certificates (later milestone)
- `studentId`, `courseId`: ObjectId references.
- Unique `certificateCode`, `issuedAt`, `assetUrl`.
- Issue only after server-verified lesson completion and final assessment pass.

## Relationships
- Teacher user 1 → many subjects and courses.
- Subject 1 → many courses and assessments.
- Course 1 → many lessons.
- Student many ↔ many subjects through subjectSelections.
- Student 1 → many lessonProgress records and assessmentSubmissions.
- Assessment 1 → many assessmentSubmissions.

## Recommended indexes
- users: unique `{ email: 1 }`.
- subjects: unique `{ slug: 1 }`; `{ status: 1, category: 1 }`.
- courses: `{ subjectId: 1, status: 1 }`; `{ instructorId: 1 }`.
- lessons: `{ courseId: 1, position: 1 }`.
- subjectSelections: unique `{ studentId: 1, subjectId: 1 }`.
- lessonProgress: unique `{ studentId: 1, lessonId: 1 }`.
- assessments: `{ subjectId: 1, type: 1, publishedAt: -1 }`.
- assessmentSubmissions: `{ assessmentId: 1, studentId: 1 }`.
- certificates: unique `{ certificateCode: 1 }`.

## Progress calculation
Keep raw evidence in lessonProgress and assessmentSubmissions. Derive progress from required completed lessons and required final assessment. Show video completion, quiz scores, assignment review and test performance separately rather than hiding them inside one unexplained score.
