import { useState, useEffect } from 'react';
import { Layers, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useSubjects } from '../hooks/useCatalogue.js';

export default function TeacherCourses({ token, goCourse }) {
  const { subjects } = useSubjects({ teacher: 'me', limit: 50 });
  const [selectedSubject, setSelectedSubject] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [course, setCourse] = useState(null);
  const [courses, setCourses] = useState([]);
  const [sectionTitle, setSectionTitle] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonVideo, setLessonVideo] = useState('');
  const [lessonDuration, setLessonDuration] = useState(10);
  const [activeSection, setActiveSection] = useState('');
  const [notice, setNotice] = useState('');

  const loadCourses = () => {
    api.courses({ teacher: 'me' }, token).then(p => setCourses(p.courses || [])).catch(() => {});
  };
  useEffect(loadCourses, [token]);

  const createCourse = async () => {
    if (!title.trim() || !selectedSubject) { setNotice('Enter title and subject.'); return; }
    try {
      const r = await api.createCourse({ title, description, subject: selectedSubject }, token);
      setCourse(r.course);
      setNotice('Course created.');
      setTitle(''); setDescription('');
      loadCourses();
    } catch (e) { setNotice(e.message); }
  };

  const openCourse = async id => {
    try { const r = await api.course(id, token); setCourse(r.course); } catch (e) { setNotice(e.message); }
  };

  const addSection = async () => {
    if (!course || !sectionTitle.trim()) return;
    try {
      const r = await api.addSection(course._id, { title: sectionTitle }, token);
      setCourse(r.course); setSectionTitle('');
    } catch (e) { setNotice(e.message); }
  };

  const addLesson = async () => {
    if (!course || !activeSection || !lessonTitle.trim()) return;
    try {
      const r = await api.addLesson(course._id, activeSection, { title: lessonTitle, videoId: lessonVideo, durationMinutes: Number(lessonDuration) }, token);
      setCourse(r.course); setLessonTitle(''); setLessonVideo('');
    } catch (e) { setNotice(e.message); }
  };

  const publish = async () => {
    if (!course) return;
    try {
      const r = await api.updateCourse(course._id, { published: !course.published }, token);
      setCourse(r.course); loadCourses();
    } catch (e) { setNotice(e.message); }
  };

  return (
    <>
      <h1 className="page-title">Course builder</h1>
      {notice && <p className="notice">{notice}</p>}
      <div className="two-col">
        <section className="panel">
          <h2>Create course</h2>
          <label className="field">Title<input value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label className="field">Description<textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} /></label>
          <label className="field">
            Subject
            <select value={selectedSubject} onChange={e => setSelectedSubject(e.target.value)}>
              <option value="">Select subject</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <button className="btn primary" onClick={createCourse}><Plus size={14} /> Create</button>
        </section>
        <section className="panel">
          <h2>Your courses</h2>
          {courses.map(c => (
            <div className="teacher-row" key={c._id}>
              <div><b>{c.title}</b><small>{c.published ? 'Published' : 'Draft'}</small></div>
              <button className="link-btn" onClick={() => openCourse(c._id)}>Edit</button>
            </div>
          ))}
          {!courses.length && <p className="muted">No courses yet.</p>}
        </section>
      </div>

      {course && (
        <section className="panel">
          <div className="panel-head">
            <h2>{course.title}</h2>
            <button className="btn secondary" onClick={publish}>{course.published ? 'Unpublish' : 'Publish'}</button>
          </div>
          <div className="meta-chips">
            <span className="chip">{course.sectionCount} sections</span>
            <span className="chip">{course.lessonCount} lessons</span>
          </div>
          <label className="field">New section<input value={sectionTitle} onChange={e => setSectionTitle(e.target.value)} /></label>
          <button className="btn secondary" onClick={addSection}><Plus size={14} /> Add section</button>

          {(course.sections || []).map(sec => (
            <div className="outline-section" key={sec.id}>
              <header className="outline-head">
                <b>{sec.title}</b>
                <button className="link-btn" onClick={() => setActiveSection(sec.id)}>Add lesson here</button>
              </header>
              <ol className="lesson-list">
                {(sec.lessons || []).map(l => (
                  <li key={l.id}><b>{l.title}</b> {l.videoId && <small className="muted">({l.videoId})</small>}</li>
                ))}
              </ol>
            </div>
          ))}

          {activeSection && (
            <div className="two-col">
              <label className="field">Lesson title<input value={lessonTitle} onChange={e => setLessonTitle(e.target.value)} /></label>
              <label className="field">YouTube video id or URL<input value={lessonVideo} onChange={e => setLessonVideo(e.target.value)} /></label>
              <label className="field">Duration (min)<input type="number" value={lessonDuration} onChange={e => setLessonDuration(e.target.value)} /></label>
              <button className="btn primary" onClick={addLesson}><Plus size={14} /> Add lesson</button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
