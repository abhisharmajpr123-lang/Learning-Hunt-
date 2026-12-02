import { useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Brand from './components/Brand.jsx';
import RequireAuth from './auth/RequireAuth.jsx';
import { useAuth } from './auth/AuthContext.jsx';
import LoginPage from './pages/Login.jsx';
import SignupPage from './pages/Signup.jsx';
import CourseDetail from './pages/CourseDetail.jsx';
import BrowseClasses from './pages/BrowseClasses.jsx';
import Syllabus from './pages/Syllabus.jsx';
import UnitVideos from './pages/UnitVideos.jsx';
import Settings from './pages/Settings.jsx';
import Account from './pages/Account.jsx';
import { CbseSubjectBrowser, SubjectBrowser, SubjectCard } from './components/Catalogue.jsx';
import { SubjectIcon } from './components/SubjectIcon.jsx';
import { cbseKey, parseCbseKey, styleFor } from './lib/catalogue.js';
import { useSubjects } from './hooks/useCatalogue.js';
import { useTracks } from './hooks/useCurriculum.js';
import { api } from './lib/api.js';
import Landing from './pages/Landing.jsx';
import StudentCourses from './pages/StudentCourses.jsx';
import CoursePlayer from './pages/CoursePlayer.jsx';
import Assessments from './pages/Assessments.jsx';
import StudentAnalytics from './pages/StudentAnalytics.jsx';
import Achievements from './pages/Achievements.jsx';
import Flashcards from './pages/Flashcards.jsx';
import Inbox from './pages/Inbox.jsx';
import TeacherCourses from './pages/TeacherCourses.jsx';
import TeacherReview from './pages/TeacherReview.jsx';
import TeacherAnnouncements from './pages/TeacherAnnouncements.jsx';
import DeveloperControl from './pages/DeveloperControl.jsx';
import { hasLocalProgressBeyond, mergeStudy } from './lib/studyMerge.js';
import { countOf, insightAdvice, subjectInsights } from './lib/insights.js';
import { EMPTY_DAY, awardActivity, localDayKey } from './lib/rewards.js';
import { isPortalPage, pageTitle, portalFor } from './lib/portals.js';
import { Activity, ArrowLeft, ArrowRight, Award, Bell, BookOpen, Brain, ChartNoAxesCombined, Check, ClipboardCheck, CloudOff, FileText, Flame, GraduationCap, ListChecks, LogOut, Menu, Plus, ShieldCheck, Sparkles, Target, Upload, Users, Video, Zap } from 'lucide-react';

const initialActivities = [
  { id: 1, type: 'video', subject: 'Physics', title: 'Newton’s laws of motion', detail: 'Watched 18 of 22 minutes', date: 'Today' },
  { id: 2, type: 'quiz', subject: 'Mathematics', title: 'Quadratic equations quiz', detail: '8 of 10 correct', score: 80, date: 'Yesterday' },
  { id: 3, type: 'assignment', subject: 'Web Development', title: 'Build a profile card', detail: 'Submitted · awaiting review', date: 'Yesterday' },
  { id: 4, type: 'test', subject: 'Chemistry', title: 'Chemical bonding test', detail: 'Completed', score: 76, date: 'Mon, 16 Nov' }
];
const demoStudents = [
  { name: 'Arjun Mehta', email: 'student@learnhunt.demo', subjects: 3, progress: 72, quiz: 85, assignments: '7/10' },
  { name: 'Sana Khan', email: 'sana@learnhunt.demo', subjects: 4, progress: 84, quiz: 91, assignments: '9/10' },
  { name: 'Dev Patel', email: 'devpatel@learnhunt.demo', subjects: 2, progress: 48, quiz: 67, assignments: '5/8' },
  { name: 'Isha Verma', email: 'isha@learnhunt.demo', subjects: 3, progress: 63, quiz: 78, assignments: '6/8' }
];
const roleLabel = role => role[0].toUpperCase() + role.slice(1);
const firstName = name => (name || '').trim().split(/\s+/)[0] || 'there';

function Bar({ value }) {
  return <div className="bar"><i style={{ width: value + '%' }} /></div>;
}

function Stat({ icon: Icon, label, value, note, onClick }) {
  const body = (
    <>
      <span><Icon size={19} /></span>
      <div><small>{label}</small><b>{value}</b><em>{note}</em></div>
    </>
  );
  if (onClick) {
    return <button type="button" className="stat stat-button" onClick={onClick}>{body}</button>;
  }
  return <div className="stat">{body}</div>;
}

function Heading({ tag, title, subtitle }) {
  return <div className="heading"><small>{tag}</small><h1>{title}</h1><p>{subtitle}</p></div>;
}

function ActivityFeed({ items }) {
  return (
    <div className="activity-feed">
      {items.map(activity => (
        <div className="activity-row" key={activity.id}>
          <span className={'activity-icon ' + activity.type}>
            {activity.type === 'video' ? <Video /> : activity.type === 'quiz' ? <ListChecks /> : activity.type === 'assignment' ? <FileText /> : <ClipboardCheck />}
          </span>
          <div><b>{activity.title}</b><small>{activity.subject} · {activity.detail}</small></div>
          {activity.score != null && <strong>{activity.score}%</strong>}
          <time>{activity.date}</time>
        </div>
      ))}
    </div>
  );
}

/** A quiz fetched from the internet: answer one question at a time, then record the score. */
function QuizBox({ subject, topic, videoTitle, token, onFinish, onClose }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: 'loading', quiz: null, error: null });
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);
  const [right, setRight] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading', quiz: null, error: null });
    api
      .quiz(subject, topic, videoTitle, token)
      .then(quiz => {
        if (!active) return;
        setIndex(0);
        setPicked(null);
        setRight(0);
        setResult(null);
        setState({ status: 'ready', quiz, error: null });
      })
      .catch(error => {
        if (!active) return;
        // An expired session is the auth provider's problem; it returns to sign-in.
        const expired = error.status === 401;
        setState({
          status: 'error',
          quiz: null,
          error: expired ? 'Your session expired. Sign in again to open this quiz.' : error.message
        });
      });
    return () => {
      active = false;
    };
  }, [subject, topic, videoTitle, token, attempt]);

  const retry = () => {
    setResult(null);
    setIndex(0);
    setPicked(null);
    setRight(0);
    setAttempt(value => value + 1);
  };

  const quiz = state.quiz;
  const questions = quiz?.questions || [];
  const question = questions[index] || null;

  const next = () => {
    if (picked == null || !question) return;
    const scored = right + (picked === question.correctIndex ? 1 : 0);
    if (index + 1 < questions.length) {
      setRight(scored);
      setIndex(index + 1);
      setPicked(null);
      return;
    }
    const total = questions.length;
    setRight(scored);
    setResult({ score: scored, total, percent: Math.round((scored / total) * 100) });
    // The real score becomes a quiz activity, so the average and missions use it.
    onFinish?.(scored, total);
  };

  return (
    <section className="quiz-box">
      <div className="quiz-box-head">
        <b>Quiz · {topic}</b>
        <small>
          {questions.length
            ? questions.length + ' questions written for this chapter'
            : 'Written for this chapter'}
        </small>
      </div>

      {state.status === 'loading' && (
        <p className="muted">
          Writing questions for this chapter… usually about half a minute the first time.
          Each attempt gets a fresh set.
        </p>
      )}

      {state.status === 'error' && (
        <p className="error-notice">
          {state.error} <button type="button" className="link-btn" onClick={retry}>Try again</button>
        </p>
      )}

      {result ? (
        <div className="quiz-result">
          <b>{result.score} of {result.total} correct · {result.percent}%</b>
          <small>Saved to your quiz attempts in {subject}.</small>
          <div className="quiz-result-actions">
            <button type="button" className="btn secondary" onClick={retry}>Take it again</button>
            <button type="button" className="link-btn" onClick={onClose}>Close quiz</button>
          </div>
        </div>
      ) : question ? (
        <>
          <small className="quiz-progress">
            Question {index + 1} of {questions.length}
          </small>
          <p className="quiz-question">{question.question}</p>
          <div className="quiz-options">
            {question.answers.map((answer, optionIndex) => {
              const correct = picked != null && optionIndex === question.correctIndex;
              const wrong = picked === optionIndex && picked !== question.correctIndex;
              return (
                <button
                  type="button"
                  key={optionIndex}
                  className={'quiz-option' + (correct ? ' correct' : '') + (wrong ? ' wrong' : '')}
                  onClick={() => picked == null && setPicked(optionIndex)}
                  disabled={picked != null}
                >
                  {answer}
                </button>
              );
            })}
          </div>
          <button type="button" className="btn primary" disabled={picked == null} onClick={next}>
            {index + 1 < questions.length ? 'Next question' : 'See result'}
          </button>
        </>
      ) : null}
    </section>
  );
}

/**
 * The chapter a watched lesson covers: the chapter recorded with the watch, or, for rows
 * saved before chapters were recorded, the lesson's own title. Never the unit heading.
 */
function lessonTopic(activity) {
  return String(activity?.chapter || '').trim() || activity?.title || 'This lesson';
}



/** The assignment written for one watched chapter, with its upload and its marks. */
function AssignmentBox({ subject, topic, videoTitle, token, onMarked, onClose }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: 'loading', brief: null, error: null });
  const [submission, setSubmission] = useState(null);
  const [answer, setAnswer] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(null);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading', brief: null, error: null });
    // The brief and any earlier marks open together; a missing submission is not an error.
    Promise.all([
      api.assignment(subject, topic, videoTitle, token),
      api.assignmentSubmission(subject, topic, token).catch(() => ({ submission: null }))
    ])
      .then(([brief, previous]) => {
        if (!active) return;
        setSubmission(previous?.submission || null);
        setState({ status: 'ready', brief, error: null });
      })
      .catch(error => {
        if (!active) return;
        const expired = error.status === 401;
        setState({
          status: 'error',
          brief: null,
          error: expired ? 'Your session expired. Sign in again to open this brief.' : error.message
        });
      });
    return () => {
      active = false;
    };
  }, [subject, topic, videoTitle, token, attempt]);

  const brief = state.brief;

  const submit = async event => {
    event.preventDefault();
    if (answer.trim().length < 20) {
      setSendError('Write at least a sentence or two so your answer can be marked.');
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const result = await api.submitAssignment(
        { subject, topic, lessonTitle: videoTitle || '', answer: answer.trim() },
        token
      );
      setSubmission(result.submission);
      onMarked?.(result.submission);
    } catch (error) {
      setSendError(
        error.status === 401 ? 'Your session expired. Sign in again to submit.' : error.message
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="quiz-box assignment-box">
      <div className="quiz-box-head">
        <b>Assignment · {topic}</b>
        <small>Written for this chapter</small>
      </div>
      {videoTitle && <small className="assignment-lesson">Lesson: {videoTitle}</small>}

      {state.status === 'loading' && (
        <p className="muted">
          Writing the reading and task for this chapter… usually about half a minute the
          first time.
        </p>
      )}

      {state.status === 'error' && (
        <p className="error-notice">
          {state.error}{' '}
          <button type="button" className="link-btn" onClick={() => setAttempt(value => value + 1)}>
            Try again
          </button>
        </p>
      )}

      {brief && (
        <>
          <p className="quiz-question assignment-task">{brief.task}</p>
          <div className="assignment-reading">
            <b>{brief.title}</b>
            <p>{brief.reading}</p>
          </div>

          {submission ? (
            <div className="quiz-result">
              <b>{submission.marks} of {submission.outOf} marks</b>
              <small>{submission.feedback}</small>
              <div className="quiz-result-actions">
                <button type="button" className="btn secondary" onClick={() => setSubmission(null)}>
                  Submit another answer
                </button>
                <button type="button" className="link-btn" onClick={onClose}>
                  Close assignment
                </button>
              </div>
            </div>
          ) : (
            <>
              <form className="submit-form" onSubmit={submit}>
                <label>
                  Your answer
                  <textarea
                    rows={4}
                    maxLength={5000}
                    value={answer}
                    onChange={event => setAnswer(event.target.value)}
                    placeholder="Explain the reading in your own words. This is what is marked."
                  />
                </label>
                {sendError && <p className="error-notice">{sendError}</p>}
                <button type="submit" className="btn primary" disabled={sending}>
                  <Upload size={14} /> {sending ? 'Marking your answer…' : 'Submit & get marks'}
                </button>
              </form>
              <div className="quiz-result-actions">
                <button type="button" className="link-btn" onClick={onClose}>
                  Close assignment
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Table({ students }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr><th>Student</th><th>Subjects</th><th>Progress</th><th>Quiz avg.</th><th>Assignments</th></tr>
        </thead>
        <tbody>
          {students.map(student => (
            <tr key={student.email}>
              <td><b>{student.name}</b><small>{student.email}</small></td>
              <td>{student.subjects}</td>
              <td><div className="table-progress"><Bar value={student.progress} />{student.progress}%</div></td>
              <td>{student.quiz}%</td>
              <td>{student.assignments}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Empty({ title, text, action }) {
  return (
    <div className="empty">
      <BookOpen />
      <h3>{title}</h3>
      <p>{text}</p>
      <button className="btn primary" onClick={action}>Explore subjects</button>
    </div>
  );
}

function Student({ page, setPage, user, token, selected, setSelected, subjectClasses, setSubjectClasses, activities, setActivities, rewards, setRewards, onResetLearning, updateUser, onSignOut, goCourse, goSyllabus }) {
  const today = localDayKey();
  const daily = rewards.daily.date === today ? rewards.daily : { date: today, video: 0, quiz: 0, assignment: 0, test: 0, total: 0 };
  const level = Math.floor(rewards.xp / 250) + 1;
  const badges = [
    { name: 'First Steps', icon: Award, earned: rewards.xp >= 20 },
    { name: 'Quiz Explorer', icon: Brain, earned: daily.quiz >= 1 },
    { name: 'Consistency', icon: Flame, earned: rewards.streak >= 3 },
    { name: 'Learning Hero', icon: Sparkles, earned: rewards.xp >= 500 }
  ];
  // Only lessons opened from a unit page carry a video id; the demo activity rows
  // that ship as sample data do not, so they never pose as watch history.
  const watchedVideos = activities.filter(activity => activity.type === 'video' && activity.videoId);
  // Quizzes and assignments group under the subjects whose lessons were watched, so the
  // overview cards open the work that explains their numbers.
  const watchedSubjectNames = [...new Set(watchedVideos.map(activity => activity.subject).filter(Boolean))];
  const watchedGroups = watchedSubjectNames.map(name => {
    const videos = watchedVideos.filter(activity => activity.subject === name);
    const quizzes = activities.filter(activity => activity.type === 'quiz' && activity.subject === name);
    const submitted = activities.filter(
      activity => activity.type === 'assignment' && activity.subject === name
    );
    return {
      name,
      videos,
      quizzes,
      submitted,
      open: videos.filter(lesson => !submitted.some(item => item.videoId === lesson.videoId))
    };
  });
  const assignmentsSubmitted = watchedGroups.reduce((sum, group) => sum + group.submitted.length, 0);
  const assignmentsOpen = watchedGroups.reduce((sum, group) => sum + group.open.length, 0);
  const gradedQuizzes = watchedGroups
    .flatMap(group => group.quizzes)
    .filter(activity => typeof activity.score === 'number');
  const quizAverage = gradedQuizzes.length
    ? Math.round(gradedQuizzes.reduce((sum, activity) => sum + activity.score, 0) / gradedQuizzes.length)
    : null;
  const quizCount = watchedGroups.reduce((sum, group) => sum + group.quizzes.length, 0);
  // What the student actually did, newest first. The sample rows that ship with the app
  // carry no timestamp, so they are never shown as this student's own activity.
  const recentActivity = activities
    .filter(activity => activity.createdAt)
    .sort((a, b) => b.createdAt - a.createdAt);

  // Topic insights are per subject, from the quiz scores and assignment marks alone.
  const insights = subjectInsights(activities);
  const insightText = insightAdvice(insights);
  const weakTopics = insights.filter(item => item.average < 75).slice(0, 3);
  const masteredTopics = insights.filter(item => item.average >= 90).slice(0, 3);
  const insightRows = items =>
    items.map(item => (
      <div className="topic-row" key={item.subject}>
        <div>
          <span>{item.subject}</span>
          <em>
            {countOf(item.quizzes, 'quiz', 'quizzes')} ·{' '}
            {countOf(item.assignments, 'assignment', 'assignments')}
          </em>
        </div>
        <b>{item.average}%</b>
      </div>
    ));

  // Which watched subject has an internet quiz open on the Quizzes page, and which
  // lesson has an assignment brief open on the Assignments page.
  const [quizFor, setQuizFor] = useState(null);
  const [assignmentFor, setAssignmentFor] = useState(null);

  useEffect(() => {
    if (page !== 'quizzes') setQuizFor(null);
    if (page !== 'assignments') setAssignmentFor(null);
  }, [page]);
  // Remember which card was opened so returning from a syllabus page keeps its class.
  const [browseSubjectId, setBrowseSubjectId] = useState(() => loadSaved('learnhunt-browse-subject', null));
  const [browseChange, setBrowseChange] = useState(false);
  // A CBSE subject card whose class (track) is being changed; null otherwise.
  const [changingCbseKey, setChangingCbseKey] = useState(null);

  useEffect(() => {
    if (browseSubjectId) localStorage.setItem('learnhunt-browse-subject', JSON.stringify(browseSubjectId));
  }, [browseSubjectId]);

  // Live catalogue: published subjects, plus every course of the chosen subjects.
  const catalogue = useSubjects({ published: 'true', limit: 50 });
  // Subjects that exist in the CBSE curriculum; only those get a class picker.
  const curriculum = useTracks();
  const cbseSubjectNames = new Set(
    curriculum.tracks.flatMap(track => (track.subjects || []).map(subject => subject.name))
  );
  // Chosen subjects, catalogue and CBSE alike, are the account's saved study setup, so
  // My subjects reads and writes one list.
  const mySubjects = catalogue.subjects.filter(subject => selected.includes(subject.id));
  // A CBSE pick is a key in `selected`, resolved here to the class that teaches it.
  const cbseSubjects = selected.flatMap(key => {
    const parsed = parseCbseKey(key);
    if (!parsed) return [];
    const track = curriculum.tracks.find(item => item.id === parsed.trackId);
    const subject = (track?.subjects || []).find(item => item.id === parsed.subjectId);
    if (!track || !subject) return [];
    return [{ key, trackId: track.id, trackLabel: track.label, subject }];
  });
  const toggleSubject = id =>
    setSelected(chosen => (chosen.includes(id) ? chosen.filter(item => item !== id) : [...chosen, id]));

  const addActivity = (type, title, subject, detail, score, videoId) => {
    const now = Date.now();
    setActivities([
      { id: now, type, title, subject, detail, score, ...(videoId ? { videoId } : {}), date: 'Just now', createdAt: now },
      ...activities
    ]);
    setRewards(prev => awardActivity(prev, type));
  };

  // A marked assignment keeps the lesson's video id and its real marks, so the row
  // shows as submitted for that lesson and the progress charts count earned work.
  const recordSubmission = (subject, lesson, submission) =>
    addActivity(
      'assignment',
      'Assignment · ' + lessonTopic(lesson),
      subject,
      'Marked ' + submission.marks + '/' + submission.outOf,
      Math.round((submission.marks / submission.outOf) * 100),
      lesson.videoId
    );

  // A finished internet quiz keeps its real score and the lesson it belongs to, so the
  // quiz average is earned data and the attempt stays tied to the watched video.
  const recordQuiz = (subject, lesson, score, total) =>
    addActivity(
      'quiz',
      'Quiz · ' + lessonTopic(lesson),
      subject,
      score + ' of ' + total + ' correct',
      Math.round((score / total) * 100),
      lesson.videoId
    );

  // Ids from an older catalogue (or a deleted subject) can survive in the saved setup;
  // drop anything the API no longer knows.
  useEffect(() => {
    if (catalogue.status !== 'ready' || !catalogue.subjects.length) return;
    const known = new Set(catalogue.subjects.map(subject => subject.id));
    setSelected(current => {
      // CBSE picks are keys, not catalogue ids, so they are kept as they are.
      const next = current.filter(id => known.has(id) || Boolean(parseCbseKey(id)));
      return next.length === current.length ? current : next;
    });
    setSubjectClasses(current => {
      const next = Object.fromEntries(Object.entries(current).filter(([id]) => known.has(id)));
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [catalogue.status, catalogue.subjects, setSelected, setSubjectClasses]);

  if (page === 'classes') {
    // Full-screen syllabus browser, opened from My subjects; back returns to that list.
    if (changingCbseKey) {
      const parsed = parseCbseKey(changingCbseKey);
      const track = curriculum.tracks.find(item => item.id === parsed?.trackId);
      const subject = (track?.subjects || []).find(item => item.id === parsed?.subjectId);
      return (
        <div className="screen-view">
          <div className="screen-view-inner">
            <BrowseClasses
              subjectName={subject?.name}
              trackId={browseChange ? '' : parsed?.trackId || ''}
              onSelectTrack={track => {
                const newKey = cbseKey(track.id, parsed.subjectId);
                setSelected(chosen => [
                  ...chosen.filter(key => key !== changingCbseKey),
                  ...(chosen.includes(newKey) ? [] : [newKey])
                ]);
                setChangingCbseKey(null);
                setBrowseChange(false);
                setPage('subjects');
              }}
              onChangeClass={() => setBrowseChange(true)}
              onOpenSyllabus={(trackId, subjectId) => {
                setChangingCbseKey(null);
                goSyllabus(trackId, subjectId);
              }}
              onBack={() => {
                setChangingCbseKey(null);
                setBrowseChange(false);
                setPage('subjects');
              }}
            />
          </div>
        </div>
      );
    }
    const chosen = subjectClasses[browseSubjectId || 'last'];
    const browsedCard = catalogue.subjects.find(subject => subject.id === browseSubjectId) || null;
    return (
      <div className="screen-view">
        <div className="screen-view-inner">
          <BrowseClasses
            subjectName={browsedCard?.name}
            trackId={browseChange ? '' : chosen?.trackId || ''}
            onSelectTrack={track => {
              setSubjectClasses(previous => ({
                ...previous,
                [browseSubjectId || 'last']: { trackId: track.id, label: track.label }
              }));
              setBrowseChange(false);
            }}
            onChangeClass={() => setBrowseChange(true)}
            onOpenSyllabus={goSyllabus}
            onBack={() => setPage('subjects')}
          />
        </div>
      </div>
    );
  }

  if (page === 'discover') {
    return (
      <>
        <Heading
          tag="FIND YOUR NEXT SUBJECT"
          title="Explore subjects"
          subtitle="Search, filter and page through the live catalogue, then choose what you want to learn."
        />
        <SubjectBrowser
          filters={{ published: 'true' }}
          selectable
          chosenIds={selected}
          onToggle={toggleSubject}
          onOpenCourse={goCourse}
          coursesPreview={false}
          emptyTitle="No subjects match"
          emptyText="Try a different search term or category."
        />
        <CbseSubjectBrowser
          onOpenSyllabus={goSyllabus}
          chosenIds={selected}
          onToggle={toggleSubject}
        />
      </>
    );
  }

  if (page === 'subjects') {
    return (
      <>
        <Heading
          tag="YOUR LEARNING SPACE"
          title="My subjects"
          subtitle="Every subject you chose, from the catalogue and the CBSE curriculum."
        />
        {catalogue.status === 'loading' && <p className="muted">Loading your subjects…</p>}
        {catalogue.status === 'error' && <p className="error-notice">{catalogue.error}</p>}
        <div className="subject-grid">
          {mySubjects.map(subject => {
            // Computer Science, Web Development and the like have no CBSE syllabus.
            const hasCbseSyllabus = cbseSubjectNames.has(subject.name);
            return (
              <SubjectCard
                key={subject.id}
                subject={subject}
                chosen
                classLabel={subjectClasses[subject.id]?.label}
                onToggle={() => toggleSubject(subject.id)}
                onCourses={
                  hasCbseSyllabus
                    ? () => {
                        setChangingCbseKey(null);
                        setBrowseSubjectId(subject.id);
                        setBrowseChange(false);
                        setPage('classes');
                      }
                    : undefined
                }
                onChangeClass={
                  hasCbseSyllabus
                    ? () => {
                        setChangingCbseKey(null);
                        setBrowseSubjectId(subject.id);
                        setBrowseChange(true);
                        setPage('classes');
                      }
                    : undefined
                }
              />
            );
          })}
          {cbseSubjects.map(({ key, trackId, trackLabel, subject }) => (
            <SubjectCard
              key={key}
              subject={{
                id: key,
                name: subject.name,
                category: trackLabel,
                description: `The CBSE ${trackLabel} units and chapters for 2025-26.`,
                published: true
              }}
              chosen
              classLabel={trackLabel}
              onToggle={() => toggleSubject(key)}
              onCourses={() => goSyllabus(trackId, subject.id)}
              onChangeClass={() => {
                setChangingCbseKey(key);
                setBrowseChange(true);
                setPage('classes');
              }}
              coursesLabel="View syllabus"
            />
          ))}
        </div>
        {catalogue.status === 'ready' &&
          !mySubjects.length &&
          !cbseSubjects.length && (
            <Empty title="No subjects selected" text="Explore the catalogue and choose what you would like to study." action={() => setPage('discover')} />
          )}
      </>
    );
  }

  if (page === 'videos') {
    // Completed lessons are ids; the watch history is the activity feed, which carries
    // the titles. Both are shown so the total never looks smaller than the list.
    const watched = watchedVideos;
    return (
      <>
        <button className="link-btn back-btn" onClick={() => setPage('overview')}>
          <ArrowLeft size={14} /> Back to overview
        </button>
        <Heading
          tag="YOUR WATCHED LESSONS"
          title="Videos completed"
          subtitle="Every unit lesson you have opened, newest first."
        />
        <div className="stats-grid">
          <Stat icon={Video} label="Videos completed" value={watched.length} note="Lessons you have opened" />
          <Stat icon={Flame} label="Day streak" value={rewards.streak} note="Watch one today to keep it" />
          <Stat icon={Zap} label="XP earned" value={rewards.xp} note="A video lesson earns 20 XP" />
        </div>
        <section className="panel">
          <div className="panel-head">
            <div><small>WATCH HISTORY</small><h2>Completed videos</h2></div>
            <small>{watched.length} {watched.length === 1 ? 'video' : 'videos'}</small>
          </div>
          {watched.length ? (
            <div className="video-list">
              {watched.map(activity => (
                <div className="video-done" key={activity.id}>
                  <span className="video-done-check"><Check size={14} /></span>
                  <div>
                    <b>{activity.title}</b>
                    <small>{activity.subject} · {activity.detail}</small>
                  </div>
                  <time>{activityWhen(activity)}</time>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">
              Nothing watched yet. Open a subject’s syllabus, pick a unit and play one of its videos.
            </p>
          )}
        </section>
      </>
    );
  }

  if (page === 'quizzes') {
    return (
      <>
        <button className="link-btn back-btn" onClick={() => setPage('overview')}>
          <ArrowLeft size={14} /> Back to overview
        </button>
        <Heading
          tag="YOUR QUIZ PRACTICE"
          title="Quizzes"
          subtitle="One quiz for every lesson you have watched. Its questions are written for that chapter on the internet, and your score is saved as a quiz attempt."
        />
        <div className="stats-grid">
          <Stat
            icon={ListChecks}
            label="Quiz average"
            value={quizAverage != null ? quizAverage + '%' : '—'}
            note={
              gradedQuizzes.length
                ? 'Across ' + gradedQuizzes.length + ' graded ' + (gradedQuizzes.length === 1 ? 'attempt' : 'attempts')
                : 'No graded attempt yet'
            }
          />
          <Stat icon={BookOpen} label="Subjects covered" value={watchedGroups.length} note="From your watched lessons" />
          <Stat icon={Brain} label="Quizzes attempted" value={quizCount} note="In those subjects" />
        </div>
        {watchedGroups.map(group => {
          const open = group.videos.find(lesson => lesson.id === quizFor);
          return (
          <section className="panel" key={group.name}>
            <div className="panel-head">
              <div><small>QUIZZES</small><h2>{group.name}</h2></div>
              <small>
                {group.videos.length} {group.videos.length === 1 ? 'lesson' : 'lessons'} watched ·{' '}
                {group.quizzes.length} {group.quizzes.length === 1 ? 'quiz' : 'quizzes'}
              </small>
            </div>
            <div className="video-list">
              {group.videos.map(lesson => {
                const attempts = group.quizzes.filter(quiz => quiz.videoId === lesson.videoId);
                const best = attempts.reduce(
                  (top, quiz) => (typeof quiz.score === 'number' && quiz.score > top ? quiz.score : top),
                  0
                );
                return (
                  <div className="video-done" key={lesson.id}>
                    <span className="video-done-check quiz"><ListChecks size={14} /></span>
                    <div>
                      <b>{lessonTopic(lesson)}</b>
                      <small>
                        {lesson.title} ·{' '}
                        {attempts.length
                          ? attempts.length + ' attempt' + (attempts.length === 1 ? '' : 's') + ' · best ' + best + '%'
                          : 'no attempt yet'}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setQuizFor(quizFor === lesson.id ? null : lesson.id)}
                    >
                      {quizFor === lesson.id ? 'Close quiz' : 'Start quiz'}
                    </button>
                    <time>{activityWhen(lesson)}</time>
                  </div>
                );
              })}
            </div>
            {open && (
              <QuizBox
                key={open.id}
                subject={group.name}
                topic={lessonTopic(open)}
                videoTitle={open.title}
                token={token}
                onClose={() => setQuizFor(null)}
                onFinish={(score, total) => recordQuiz(group.name, open, score, total)}
              />
            )}
          </section>
          );
        })}
        {!watchedGroups.length && (
          <div className="empty">
            <ListChecks />
            <h3>No quiz subjects yet</h3>
            <p>Open a subject’s syllabus, pick a unit and watch a lesson. Its quizzes appear here.</p>
            <button className="btn primary" onClick={() => setPage('subjects')}>Open my subjects</button>
          </div>
        )}
        <p className="muted quiz-source">
          Quizzes are generated for each chapter and saved so the same chapter reuses them.
        </p>
      </>
    );
  }

  if (page === 'assignments') {
    return (
      <>
        <button className="link-btn back-btn" onClick={() => setPage('overview')}>
          <ArrowLeft size={14} /> Back to overview
        </button>
        <Heading
          tag="YOUR ASSIGNMENTS"
          title="Assignments"
          subtitle="One assignment for each lesson you have watched, written for that chapter. Submit your answer to have it marked out of 10."
        />
        <div className="stats-grid">
          <Stat icon={FileText} label="Submitted" value={assignmentsSubmitted} note="In your watched subjects" />
          <Stat icon={BookOpen} label="Subjects covered" value={watchedGroups.length} note="From your watched lessons" />
          <Stat icon={ClipboardCheck} label="Waiting to submit" value={assignmentsOpen} note="Open a brief to start" />
        </div>
        {watchedGroups.map(group => {
          const open = group.videos.find(lesson => lesson.id === assignmentFor);
          return (
            <section className="panel" key={group.name}>
              <div className="panel-head">
                <div><small>ASSIGNMENTS</small><h2>{group.name}</h2></div>
                <small>
                  {group.videos.length} {group.videos.length === 1 ? 'lesson' : 'lessons'} ·{' '}
                  {group.submitted.length} submitted
                </small>
              </div>
              <div className="video-list">
                {group.videos.map(lesson => {
                  const done = group.submitted.find(item => item.videoId === lesson.videoId);
                  return (
                    <div className="video-done" key={lesson.id}>
                      <span className={'video-done-check' + (done ? '' : ' assignment')}>
                        <FileText size={14} />
                      </span>
                      <div>
                        <b>{lessonTopic(lesson)}</b>
                        <small>{lesson.title}</small>
                      </div>
                      {done && <strong className="quiz-score">{done.detail}</strong>}
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setAssignmentFor(assignmentFor === lesson.id ? null : lesson.id)}
                      >
                        {assignmentFor === lesson.id
                          ? 'Close brief'
                          : done
                            ? 'View marks'
                            : 'Open brief'}
                      </button>
                      <time>{activityWhen(lesson)}</time>
                    </div>
                  );
                })}
              </div>
              {open && (
                <AssignmentBox
                  key={open.id}
                  subject={group.name}
                  topic={lessonTopic(open)}
                  videoTitle={open.title}
                  token={token}
                  onMarked={submission => recordSubmission(group.name, open, submission)}
                  onClose={() => setAssignmentFor(null)}
                />
              )}
            </section>
          );
        })}
        {!watchedGroups.length && (
          <div className="empty">
            <FileText />
            <h3>No assignments yet</h3>
            <p>Open a subject’s syllabus, pick a unit and watch a lesson. Its assignment appears here.</p>
            <button className="btn primary" onClick={() => setPage('subjects')}>Open my subjects</button>
          </div>
        )}
        <p className="muted quiz-source">
          Assignments are authored for each chapter and saved so the same chapter reuses them. Marks come from the submitted answer.
        </p>
      </>
    );
  }

  if (page === 'account') {
    // Full-screen account interface, opened from the name in the sidebar.
    return (
      <Account
        user={user}
        selected={selected}
        activities={activities}
        rewards={rewards}
        onBack={() => setPage('overview')}
        onOpenSettings={() => setPage('settings')}
        onSignOut={onSignOut}
      />
    );
  }

  if (page === 'settings') {
    return (
      <Settings
        user={user}
        token={token}
        selected={selected}
        activities={activities}
        rewards={rewards}
        onReset={onResetLearning}
        onProfileSaved={updateUser}
        onBack={() => setPage('account')}
      />
    );
  }

  if (page === 'courses') {
    return <StudentCourses token={token} goCourse={id => navigate(`/${role}/player/${id}`)} />;
  }
  if (page === 'courseplayer') {
    // hidden; handled by isCourseOutline already
    return null;
  }
  if (page === 'assessments') {
    return <Assessments token={token} />;
  }
  if (page === 'analytics') {
    return <StudentAnalytics token={token} />;
  }
  if (page === 'achievements') {
    return <Achievements token={token} />;
  }
  if (page === 'flashcards') {
    return <Flashcards token={token} />;
  }
  if (page === 'inbox') {
    return <Inbox token={token} />;
  }

  if (page === 'progress') {
    return (
      <>
        <Heading tag="YOUR LEARNING INSIGHTS" title="My progress" subtitle="See your video, quiz, assignment and test activity separately." />
        <div className="stats-grid">
          <Stat icon={Video} label="Videos completed" value={watchedVideos.length} note="See what you watched" onClick={() => setPage('videos')} />
          <Stat icon={ChartNoAxesCombined} label="Overall progress" value={Math.min(100, Math.round(watchedVideos.length / 6 * 100)) + '%'} note="Based on completed videos" />
          <Stat
            icon={ListChecks}
            label="Quiz average"
            value={quizAverage != null ? quizAverage + '%' : '—'}
            note={gradedQuizzes.length ? 'See the quizzes you attempted' : 'Watch a lesson to unlock quizzes'}
            onClick={() => setPage('quizzes')}
          />
          <Stat
            icon={ClipboardCheck}
            label="Assignments"
            value={assignmentsSubmitted}
            note={assignmentsOpen ? assignmentsOpen + ' lesson brief' + (assignmentsOpen === 1 ? '' : 's') + ' to open' : 'Every brief submitted'}
            onClick={() => setPage('assignments')}
          />
        </div>
        <section className="panel">
          <div className="panel-head">
            <div>
              <small>YOUR ACTIVITY</small>
              <h2>Recent learning activity</h2>
            </div>
            <small>
              {recentActivity.length} {recentActivity.length === 1 ? 'event' : 'events'}
            </small>
          </div>
          {recentActivity.length ? (
            <ActivityFeed items={recentActivity} />
          ) : (
            <p className="muted">
              Nothing recorded yet. Watch a lesson, take a quiz or submit an assignment and it
              shows up here, newest first.
            </p>
          )}
        </section>
      </>
    );
  }

  return (
    <>
      <Heading tag="STUDENT OVERVIEW" title={'Welcome, ' + firstName(user?.name)} subtitle="Keep your curiosity moving. Every completed lesson is progress." />
      <div className="stats-grid">
        <Stat icon={BookOpen} label="Selected subjects" value={selected.length} note="Open My subjects" onClick={() => setPage('subjects')} />
        <Stat icon={Video} label="Videos completed" value={watchedVideos.length} note="See what you watched" onClick={() => setPage('videos')} />
        <Stat
          icon={ListChecks}
          label="Quiz average"
          value={quizAverage != null ? quizAverage + '%' : '—'}
          note={gradedQuizzes.length ? 'See the quizzes you attempted' : 'Watch a lesson to unlock quizzes'}
          onClick={() => setPage('quizzes')}
        />
        <Stat
          icon={ClipboardCheck}
          label="Assignments"
          value={assignmentsSubmitted}
          note={assignmentsOpen ? assignmentsOpen + ' lesson brief' + (assignmentsOpen === 1 ? '' : 's') + ' to open' : 'Watch a lesson to unlock'}
          onClick={() => setPage('assignments')}
        />
      </div>
      <div className="two-col day4-grid">
        <section className="panel rewards-panel">
          <div className="panel-head">
            <div>
              <small>DAY 4 · LEARNING REWARDS</small>
              <h2>Level {level} learner <span className="xp-pill"><Zap size={13} /> {rewards.xp} XP</span></h2>
            </div>
            <span className="streak-chip"><Flame size={16} /> {rewards.streak} day streak</span>
          </div>
          <div className="xp-track"><div className="xp-track-fill" style={{ width: (rewards.xp % 250) / 250 * 100 + '%' }} /></div>
          <small className="xp-caption">{rewards.xp % 250} / 250 XP to Level {level + 1}</small>
          <div className="badge-row">
            {badges.map(({ name, icon: BadgeIcon, earned }) => (
              <span className={'earned-badge ' + (earned ? 'earned' : '')} key={name}><BadgeIcon size={15} />{name}</span>
            ))}
          </div>
        </section>
        <section className="panel mission-panel">
          <small>DAILY MISSIONS</small>
          <h2>Today's goals</h2>
          <div className="mission-line"><span><Video size={14} /> Complete 2 lessons</span><b>{Math.min(daily.video, 2)}/2</b></div>
          <Bar value={Math.min(daily.video / 2 * 100, 100)} />
          <div className="mission-line"><span><ListChecks size={14} /> Attempt 1 quiz</span><b>{Math.min(daily.quiz, 1)}/1</b></div>
          <Bar value={Math.min(daily.quiz * 100, 100)} />
          <div className="mission-line"><span><Target size={14} /> Complete 3 activities</span><b>{Math.min(daily.total, 3)}/3</b></div>
          <Bar value={Math.min(daily.total / 3 * 100, 100)} />
        </section>
      </div>
      <section className="panel insight-panel">
        <div className="panel-head">
          <div><small>QUIZ &amp; ASSIGNMENT INSIGHTS</small><h2><Brain size={17} /> Topic insights</h2></div>
          <span className="insight-note">From your quiz scores and assignment marks</span>
        </div>
        <p className="insight-advice">{insightText}</p>
        <div className="insight-columns">
          <div>
            <b className="insight-title weak-title">Needs attention</b>
            {weakTopics.length ? insightRows(weakTopics) : <small className="muted">Nothing below 75% — keep it up.</small>}
          </div>
          <div>
            <b className="insight-title mastered-title">Strong subjects</b>
            {masteredTopics.length ? insightRows(masteredTopics) : <small className="muted">Score 90%+ or 9/10 to master a subject.</small>}
          </div>
        </div>
      </section>
      <section className="panel">
        <small>THIS WEEK</small>
        <h2>Learning snapshot</h2>
        <div className="big-number">{Math.min(100, Math.round(watchedVideos.length / 6 * 100))}%<small>overall demo progress</small></div>
        <Bar value={Math.min(watchedVideos.length / 6 * 100, 100)} />
        <div className="metric"><span>Quiz average</span><b>{quizAverage != null ? quizAverage + '%' : '—'}</b></div>
        <div className="metric"><span>Assignments submitted</span><b>{assignmentsSubmitted}</b></div>
        <button className="btn secondary full" onClick={() => setPage('progress')}>View detailed progress <ArrowRight size={14} /></button>
      </section>
    </>
  );
}

function Teacher({ page, setPage, user, token, students, goCourse }) {
  const [type, setType] = useState('Quiz');
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [notice, setNotice] = useState('');

  // The API owns the relationship: "teacher=me" returns the subjects you own.
  const mine = useSubjects({ teacher: 'me', limit: 50 });
  const subjects = mine.subjects;
  const activeSubject = subjects.find(subject => subject.id === subjectId) || subjects[0] || null;

  if (page === 'students') {
    return (
      <>
        <Heading tag="LEARNER SUPPORT" title="Your students" subtitle="Review learner engagement and identify who may need extra support." />
        <section className="panel"><h2>Student overview</h2><Table students={students} /></section>
      </>
    );
  }

  if (page === 'courses') {
    return <TeacherCourses token={token} goCourse={goCourse} />;
  }
  if (page === 'review') {
    return <TeacherReview token={token} />;
  }
  if (page === 'announcements') {
    return <TeacherAnnouncements token={token} />;
  }
  if (page === 'analytics') {
    return (
      <>
        <Heading tag="CLASS ANALYTICS" title="Course analytics" subtitle="Real statistics from your courses." />
        <p className="muted">Open a course to view its analytics.</p>
      </>
    );
  }

  if (page === 'assessments') {
    return (
      <>
        <Heading tag="CHECK UNDERSTANDING" title="Assessments" subtitle="Create practice activities and review student submissions." />
        <div className="two-col">
          <section className="panel">
            <h2>Create an assessment</h2>
            <div className="type-picker">
              {['Quiz', 'Assignment', 'Test'].map(item => (
                <button className={type === item ? 'active' : ''} onClick={() => setType(item)} key={item}>{item}</button>
              ))}
            </div>
            <label className="field">Assessment title<input value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. Chapter 1 checkpoint" /></label>
            <label className="field">
              Subject
              <select value={activeSubject?.id || ''} onChange={event => setSubjectId(event.target.value)} disabled={!subjects.length}>
                {subjects.length ? subjects.map(subject => (
                  <option value={subject.id} key={subject.id}>{subject.name}</option>
                )) : <option value="">No subjects yet</option>}
              </select>
            </label>
            <button
              className="btn primary"
              onClick={() => {
                if (!title.trim()) { setNotice('Enter a title first.'); return; }
                setNotice(type + ' “' + title + '” added to the demo workspace.');
                setTitle('');
              }}
            >
              <Plus size={15} /> Create {type.toLowerCase()}
            </button>
            {notice && <p className="notice">{notice}</p>}
          </section>
          <section className="panel">
            <h2>Recent submissions</h2>
            <ActivityFeed items={[
              { id: 11, type: 'assignment', subject: 'Physics', title: 'Motion worksheet', detail: 'Submitted by Arjun', date: 'Today' },
              { id: 12, type: 'quiz', subject: 'Mathematics', title: 'Algebra checkpoint', detail: '12 students completed', score: 82, date: 'Yesterday' },
              { id: 13, type: 'test', subject: 'Physics', title: 'Forces unit test', detail: '8 submissions to review', date: 'Monday' }
            ]} />
          </section>
        </div>
      </>
    );
  }

  if (page === 'subjects') {
    return (
      <>
        <Heading tag="YOUR CLASSROOM" title="My subjects" subtitle="The subjects where you are the teacher, with their live course outline." />
        <SubjectBrowser
          filters={{ teacher: 'me' }}
          onOpenCourse={goCourse}
          emptyTitle="No subjects yet"
          emptyText="A developer makes you the teacher of a subject, and it appears here."
        />
      </>
    );
  }

  return (
    <>
      <Heading tag="TEACHER WORKSPACE" title={'Good morning, ' + firstName(user?.name)} subtitle="Plan lessons, support learners and see how your classes are progressing." />
      <div className="stats-grid">
        <Stat icon={BookOpen} label="Subjects teaching" value={mine.total} note="Your classroom" />
        <Stat icon={Users} label="Subjects teaching" value={mine.total} note="Your classroom" />
        <Stat icon={ClipboardCheck} label="To review" value="—" note="Open submissions" />
        <Stat icon={ChartNoAxesCombined} label="Class average" value="—" note="From real attempts" />
      </div>
      <div className="two-col">
        <section className="panel">
          <div className="panel-head">
            <h2>Teaching subjects</h2>
            <button className="link-btn" onClick={() => setPage('subjects')}>View all <ArrowRight size={14} /></button>
          </div>
          {mine.status === 'loading' && <p className="muted">Loading subjects…</p>}
          {mine.status === 'error' && <p className="error-notice">{mine.error}</p>}
          {subjects.map(subject => {
            const style = styleFor(subject);
            return (
              <div className="teacher-row" key={subject.id}>
                <span className={'course-symbol ' + style.color}><SubjectIcon name={style.icon} /></span>
                <div><b>{subject.name}</b><small>{subject.category}</small></div>
                <span className={subject.published ? 'published' : 'draft'}>{subject.published ? 'Published' : 'Draft'}</span>
              </div>
            );
          })}
          {mine.status === 'ready' && !subjects.length && <p className="muted">No subjects are assigned to you yet.</p>}
        </section>
        <section className="panel">
          <small>QUICK ACTION</small>
          <h2>Build an activity</h2>
          <p className="muted">Create a quiz, assignment or test for one of your subjects.</p>
          <button className="btn primary full" onClick={() => setPage('assessments')}>Create assessment <ArrowRight size={14} /></button>
          <button className="btn secondary full" onClick={() => setPage('students')}>Review students <Users size={14} /></button>
        </section>
      </div>
      <section className="panel">
        <div className="panel-head">
          <h2>Student progress</h2>
          <button className="link-btn" onClick={() => setPage('students')}>Open student list <ArrowRight size={14} /></button>
        </div>
        <Table students={students.slice(0, 3)} />
      </section>
    </>
  );
}

function Developer({ page, setPage, token, students, user, goCourse }) {
  const catalogue = useSubjects({ limit: 50 });
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Technology');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [browserVersion, setBrowserVersion] = useState(0);

  const addSubject = async event => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) { setNotice('Enter a subject name first.'); return; }

    setSaving(true);
    try {
      await api.createSubject({ name: cleanName, category }, token);
      setNotice(cleanName + ' added as a draft subject.');
      setName('');
      catalogue.reload();
      setBrowserVersion(version => version + 1);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setSaving(false);
    }
  };

  if (page === 'control') {
    return <DeveloperControl token={token} />;
  }

  if (page === 'users') {
    return (
      <>
        <Heading tag="PLATFORM ACCESS" title="User management" subtitle="Review the accounts and role access across Learn Hunt." />
        <section className="panel">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
            <tbody>
              {[user, ...students.map(student => ({ ...student, role: 'student' }))].map(account => (
                <tr key={account.email}>
                  <td>{account.name}</td>
                  <td>{account.email}</td>
                  <td>{roleLabel(account.role || 'student')}</td>
                  <td><span className="published">Active</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </>
    );
  }

  if (page === 'subjects') {
    return (
      <>
        <Heading tag="PLATFORM CATALOGUE" title="Subject catalogue" subtitle="Every subject in MongoDB, with server-side search, filters and pagination." />
        <SubjectBrowser
          key={browserVersion}
          showPublishedFilter
          onOpenCourse={goCourse}
          emptyTitle="The catalogue is empty"
          emptyText="Add the first subject with the form below."
        />
        <div className="two-col">
          <section className="panel">
            <small>QUICK ACTION</small>
            <h2>Add a subject</h2>
            <form onSubmit={addSubject}>
              <label className="field">Subject name<input value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Biology" /></label>
              <label className="field">
                Category
                <select value={category} onChange={event => setCategory(event.target.value)}>
                  <option>Technology</option>
                  <option>Science</option>
                  <option>Languages</option>
                  <option>Business</option>
                </select>
              </label>
              <button className="btn primary full" type="submit" disabled={saving}>
                <Plus size={15} /> {saving ? 'Adding…' : 'Add draft subject'}
              </button>
            </form>
            {notice && <p className="notice">{notice}</p>}
            <p className="muted">POST /api/subjects keeps the subject as a draft until a teacher publishes it.</p>
          </section>
          <section className="panel">
            <h2>Role permissions</h2>
            <div className="permissions">
              <div><ShieldCheck /><b>Developer</b><small>Manage users, subjects and reports.</small></div>
              <div><BookOpen /><b>Teacher</b><small>Manage assigned subjects and assessments.</small></div>
              <div><GraduationCap /><b>Student</b><small>Choose subjects, learn and view progress.</small></div>
            </div>
          </section>
        </div>
      </>
    );
  }

  if (page === 'reports') {
    return (
      <>
        <Heading tag="PLATFORM HEALTH" title="Platform reports" subtitle="High-level usage signals for the platform." />
        <div className="stats-grid">
          <Stat icon={Users} label="Registered users" value="—" note="See control room" />
          <Stat icon={BookOpen} label="Subjects" value={catalogue.total} note="Live catalogue total" />
          <Stat icon={Activity} label="Learning activities" value="—" note="From real records" />
          <Stat icon={ChartNoAxesCombined} label="Average completion" value="—" note="From real attempts" />
        </div>
        <section className="panel">
          <h2>Platform activity</h2>
          {[['Video lessons', 78], ['Quizzes', 64], ['Assignments', 52], ['Tests', 41]].map(([label, value]) => (
            <div className="report-row" key={label}><span>{label}</span><Bar value={value} /><b>{value}%</b></div>
          ))}
        </section>
      </>
    );
  }

  return (
    <>
      <Heading tag="DEVELOPER CONSOLE" title="Platform overview" subtitle="Manage the learning catalogue, role access and platform health." />
      <div className="stats-grid">
        <Stat icon={Users} label="Total users" value="—" note="See control room" />
        <Stat icon={BookOpen} label="Subjects" value={catalogue.total} note="In the catalogue" />
        <Stat icon={ShieldCheck} label="Platform roles" value="3" note="Developer · Teacher · Student" />
        <Stat icon={Activity} label="Learning activity" value="—" note="From real records" />
      </div>
      <div className="two-col">
        <section className="panel">
          <div className="panel-head">
            <h2>Subject catalogue</h2>
            <button className="link-btn" onClick={() => setPage('subjects')}>View catalogue <ArrowRight size={14} /></button>
          </div>
          {catalogue.status === 'loading' && <p className="muted">Loading subjects…</p>}
          {catalogue.status === 'error' && <p className="error-notice">{catalogue.error}</p>}
          {catalogue.subjects.slice(0, 5).map(subject => {
            const style = styleFor(subject);
            return (
              <div className="teacher-row" key={subject.id}>
                <span className={'course-symbol ' + style.color}><SubjectIcon name={style.icon} /></span>
                <div><b>{subject.name}</b><small>{subject.category}</small></div>
                <span className={subject.published ? 'published' : 'draft'}>{subject.published ? 'Published' : 'Draft'}</span>
              </div>
            );
          })}
          {catalogue.status === 'ready' && !catalogue.subjects.length && <p className="muted">The catalogue is empty. Add a subject from the catalogue page.</p>}
        </section>
        <section className="panel">
          <small>QUICK ACTION</small>
          <h2>Add a subject</h2>
          <form onSubmit={addSubject}>
            <label className="field">Subject name<input value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Biology" /></label>
            <label className="field">
              Category
              <select value={category} onChange={event => setCategory(event.target.value)}>
                <option>Technology</option>
                <option>Science</option>
                <option>Languages</option>
                <option>Business</option>
              </select>
            </label>
            <button className="btn primary full" type="submit" disabled={saving}>
              <Plus size={15} /> {saving ? 'Adding…' : 'Add draft subject'}
            </button>
          </form>
          {notice && <p className="notice">{notice}</p>}
          <p className="muted">New subjects remain drafts until a teacher is assigned and content is ready.</p>
        </section>
      </div>
      <section className="panel">
        <h2>Role permissions</h2>
        <div className="permissions">
          <div><ShieldCheck /><b>Developer</b><small>Manage users, subjects and reports.</small></div>
          <div><BookOpen /><b>Teacher</b><small>Manage assigned subjects and assessments.</small></div>
          <div><GraduationCap /><b>Student</b><small>Choose subjects, learn and view progress.</small></div>
        </div>
      </section>
    </>
  );
}

/** "Today" is only true for a day, so a stored watch shows a real date once it ages. */
function activityWhen(activity) {
  if (!activity?.createdAt) return activity?.date || '';
  const day = localDayKey(new Date(activity.createdAt));
  const today = localDayKey();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === today) return 'Today';
  if (day === localDayKey(yesterday)) return 'Yesterday';
  return new Date(activity.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function loadSaved(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

// The rewards document a new account starts with, and what a learning-data reset leaves.
function blankRewards() {
  return { xp: 0, streak: 0, lastActive: null, daily: { date: localDayKey(), ...EMPTY_DAY } };
}

function Portal() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, token, logout: clearSession, updateUser } = useAuth();
  const role = user?.role || 'student';
  // The local cache is namespaced per account: signing in as someone else on this
  // browser must never inherit the previous student's subjects or progress.
  const savedKey = name => `learnhunt-${user?.id || 'anonymous'}-${name}`;
  const [mobile, setMobile] = useState(false);
  const [selected, setSelected] = useState(() => loadSaved(savedKey('selected'), []));
  // The class chosen for each My subjects card; synced to the account below.
  const [subjectClasses, setSubjectClasses] = useState(() => loadSaved(savedKey('subject-classes'), {}));
  // Saving stays off until this account's saved study has actually loaded.
  const [studyLoaded, setStudyLoaded] = useState(false);
  const [studyError, setStudyError] = useState(null);
  // Bumped by the warning's retry button to run the load again.
  const [studyAttempt, setStudyAttempt] = useState(0);
  const latestStudy = useRef(null);
  // Set when a load for this account failed, so the next one merges instead of
  // replacing whatever was done in the meantime.
  const studyFailed = useRef(false);
  const studyUserId = useRef(null);
  // Videos recorded in this session, by id, for the double-click guard above.
  const watchedKeys = useRef(new Set());
  const [activities, setActivities] = useState(() => loadSaved(savedKey('activities'), initialActivities));
  const [rewards, setRewards] = useState(() => loadSaved(savedKey('rewards'), blankRewards()));

  // Everything the account keeps: chosen subjects, class picks and learning progress.
  const studyPayload = () => ({
    selected,
    classes: subjectClasses,
    progress: { activities, rewards }
  });
  // The merge needs the state as it is when the answer arrives, not the render
  // that started the request.
  useEffect(() => {
    latestStudy.current = studyPayload();
  });

  // Restore this account's saved study setup and progress. Saving is only enabled
  // once this load succeeds, so a failed request can never replace the account's
  // own progress with whichever defaults this browser happens to hold.
  useEffect(() => {
    if (!user?.id || !token) {
      setStudyLoaded(false);
      return undefined;
    }
    let active = true;
    let attempt = 0;
    let timer;
    setStudyLoaded(false);
    setStudyError(null);
    if (studyUserId.current !== user.id) {
      studyUserId.current = user.id;
      studyFailed.current = false;
    }

    const load = () => {
      api
        .study(token)
        .then(({ study }) => {
          if (!active) return;
          // A fresh account keeps whatever this browser already had, ready for the first save.
          const hasSaved =
            study.selected.length ||
            Object.keys(study.classes).length ||
            study.activities.length ||
            study.rewards.xp ||
            study.rewards.streak;
          const local = latestStudy.current;
          // A retry after a failure, or a cache that is ahead of the account,
          // means this browser holds work the server does not: merge, never replace.
          const changedLocally =
            studyFailed.current || hasLocalProgressBeyond(study, local);
          if (!hasSaved && !changedLocally) return;
          const next = changedLocally ? mergeStudy(study, local) : study;
          setSelected(next.selected);
          setSubjectClasses(next.classes);
          setActivities(next.activities);
          setRewards(next.rewards);
          setStudyError(null);
          studyFailed.current = false;
        })
        .then(() => { if (active) setStudyLoaded(true); })
        .catch(() => {
          if (!active) return;
          attempt += 1;
          // A restarting API answers 401/ECONNREFUSED for a moment; try again
          // before giving up rather than losing what the account already has.
          if (attempt < 3) {
            timer = setTimeout(load, attempt * 1000);
            return;
          }
          studyFailed.current = true;
          setStudyError('Your saved progress could not be loaded.');
        });
    };

    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // studyPayload and the merge helpers are rebuilt on every render; this effect
    // reads them through latestStudy, so it only re-runs for a new account or retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, token, studyAttempt]);

  // Save changes to the account (and the browser) so signing out keeps them.
  useEffect(() => {
    if (!studyLoaded || !token) return undefined;
    const timer = setTimeout(() => {
      localStorage.setItem(savedKey('selected'), JSON.stringify(selected));
      localStorage.setItem(savedKey('subject-classes'), JSON.stringify(subjectClasses));
      api.saveStudy(studyPayload(), token).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
    // studyPayload reads these values; it is rebuilt on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studyLoaded, selected, subjectClasses, activities, rewards, token]);

  useEffect(() => { localStorage.setItem(savedKey('activities'), JSON.stringify(activities)); }, [activities]);
  useEffect(() => { localStorage.setItem(savedKey('rewards'), JSON.stringify(rewards)); }, [rewards]);

  const nav = portalFor(role);
  const segments = pathname.split('/').filter(Boolean);
  const isCourseOutline = segments[1] === 'courses' && Boolean(segments[2]);
  const isCoursePlayer = segments[1] === 'player' && Boolean(segments[2]);
  const isSyllabus = segments[1] === 'syllabus' && Boolean(segments[2]) && Boolean(segments[3]);
  // One unit of that syllabus: /syllabus/:trackId/:subjectId/unit/:index
  const isUnitVideos =
    isSyllabus && segments[4] === 'unit' && /^\d+$/.test(segments[5] || '');
  const page = segments[1] || 'overview';
  const allowed =
    segments[0] === role &&
    (isCourseOutline || isCoursePlayer || isUnitVideos || isSyllabus || isPortalPage(role, page));
  const title = isCourseOutline
    ? 'Course outline'
    : isCoursePlayer
      ? 'Course player'
      : isUnitVideos
      ? 'Unit videos'
      : isSyllabus
        ? 'Syllabus'
        : pageTitle(role, page);
  const initials = user.name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase();
  const setPage = id => navigate(`/${role}/${id}`);
  const goCourse = id => navigate(`/${role}/courses/${id}`);
  const goSyllabus = (trackId, subjectId) => navigate(`/${role}/syllabus/${trackId}/${subjectId}`);
  const retryStudy = () => {
    setStudyError(null);
    setStudyAttempt(value => value + 1);
  };
  // Clear the account's study and the copy held here, so the next save writes the
  // empty setup instead of putting back what was just removed.
  const resetLearning = async () => {
    await api.resetStudy(token);
    setSelected([]);
    setSubjectClasses({});
    setActivities([]);
    setRewards(blankRewards());
  };

  // Opening a lesson on a unit page is the completion signal the embed gives us;
  // it becomes a video activity, which is what "Videos completed" lists.
  const recordWatchedVideo = video => {
    if (!video?.title) return;
    // The video id is the identity: two lessons can share a title, and a rewatch is
    // not a new completion. The ref catches a second click before React has applied
    // the first one, so a double click cannot pay out twice.
    const key = video.id || video.title;
    const sameVideo = item =>
      item.type === 'video' && (video.id ? item.videoId === video.id : item.title === video.title);
    if (watchedKeys.current.has(key) || activities.some(sameVideo)) return;
    watchedKeys.current.add(key);

    const now = Date.now();
    setActivities(current => {
      if (current.some(sameVideo)) return current;
      return [
        {
          id: now,
          type: 'video',
          title: video.title,
          subject: video.subject || 'YouTube lesson',
          // The chapter is what its quizzes are about, so it is stored with the watch.
          ...(video.chapter ? { chapter: video.chapter } : {}),
          detail: video.unit ? 'Watched in ' + video.unit : 'Watched on YouTube',
          videoId: video.id || '',
          date: 'Today',
          createdAt: now
        },
        ...current
      ];
    });
    // A first watch is a video activity like any other: same XP, same streak rule.
    setRewards(prev => awardActivity(prev, 'video'));
  };

  const logout = () => {
    // Flush the latest picks and progress before the session goes away. If the
    // account's copy never loaded, flushing defaults would overwrite it instead.
    if (token && studyLoaded) api.saveStudy(studyPayload(), token).catch(() => {});
    clearSession();
    navigate('/login', { replace: true });
  };

  if (!allowed) return <Navigate to={`/${role}/overview`} replace />;

  return (
    <div className="app-shell">
      <aside className={'sidebar ' + (mobile ? 'open' : '')}>
        <Brand />
        <small className="side-caption">{role.toUpperCase()} PORTAL</small>
        <nav>
          {nav.map(([id, label, Icon]) => (
            <button
              key={id}
              className={!isCourseOutline && page === id ? 'active' : ''}
              onClick={() => { setPage(id); setMobile(false); }}
            >
              <Icon size={18} />{label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-box"><b>Need a hand?</b><small>Explore the demo workspace</small></div>
          <div className="user-box">
            {role === 'student' ? (
              <button
                type="button"
                className="user-open"
                onClick={() => { setPage('account'); setMobile(false); }}
                title="Open your account"
                aria-label="Open your account"
              >
                <span className={'avatar ' + role}>{initials}</span>
                <span><b>{user.name}</b><small>{roleLabel(role)} account</small></span>
              </button>
            ) : (
              <>
                <span className={'avatar ' + role}>{initials}</span>
                <div><b>{user.name}</b><small>{roleLabel(role)} account</small></div>
              </>
            )}
            <button onClick={logout} title="Sign out"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>
      {mobile && <button className="backdrop" onClick={() => setMobile(false)} aria-label="Close menu" />}
      <main className="main">
        <header className="topbar">
          <button className="menu" onClick={() => setMobile(true)}><Menu /></button>
          <div className="crumb">Learn Hunt <span>/</span> <b>{title}</b></div>
          <div className="top-actions">
            <span>{role} portal</span>
            <button aria-label="Notifications"><Bell size={18} /></button>
            {role === 'student' ? (
              <button
                type="button"
                className={'avatar ' + role}
                onClick={() => setPage('account')}
                title="Open your account"
                aria-label="Open your account"
              >
                {initials}
              </button>
            ) : (
              <span className={'avatar ' + role}>{initials}</span>
            )}
          </div>
        </header>
        <div className="content">
          {studyError && (
            <div className="sync-warning" role="status">
              <CloudOff size={14} />
              <span>
                {studyError} Saving is paused, and anything you do now stays on this device
                until it reconnects.
              </span>
              <button type="button" className="link-btn" onClick={retryStudy}>Try again</button>
            </div>
          )}
          {isCourseOutline ? (
            <CourseDetail courseId={segments[2]} onBack={() => setPage('courses')} />
          ) : isCoursePlayer ? (
            <CoursePlayer courseId={segments[2]} token={token} onBack={() => setPage('courses')} />
          ) : isUnitVideos ? (
            <UnitVideos
              trackId={segments[2]}
              subjectId={segments[3]}
              unitIndex={Number(segments[5])}
              token={token}
              onWatch={recordWatchedVideo}
              onBack={() => navigate(`/${role}/syllabus/${segments[2]}/${segments[3]}`)}
            />
          ) : isSyllabus ? (
            <Syllabus
              trackId={segments[2]}
              subjectId={segments[3]}
              onBack={() => setPage('classes')}
              onOpenUnit={index =>
                navigate(`/${role}/syllabus/${segments[2]}/${segments[3]}/unit/${index}`)
              }
            />
          ) : role === 'student' ? (
            <Student
              page={page}
              setPage={setPage}
              user={user}
              token={token}
              selected={selected}
              setSelected={setSelected}
              subjectClasses={subjectClasses}
              setSubjectClasses={setSubjectClasses}
              activities={activities}
              setActivities={setActivities}
              rewards={rewards}
              setRewards={setRewards}
              onResetLearning={resetLearning}
              updateUser={updateUser}
              onSignOut={logout}
              goCourse={goCourse}
              goSyllabus={goSyllabus}
            />
          ) : role === 'teacher' ? (
            <Teacher page={page} setPage={setPage} user={user} token={token} students={demoStudents} goCourse={goCourse} />
          ) : (
            <Developer page={page} setPage={setPage} token={token} students={demoStudents} user={user} goCourse={goCourse} />
          )}
          <footer>© 2026 Learn Hunt <span>Catalogue data comes from the Learn Hunt API</span></footer>
        </div>
      </main>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/*" element={<RequireAuth><Portal /></RequireAuth>} />
    </Routes>
  );
}

export default App;
