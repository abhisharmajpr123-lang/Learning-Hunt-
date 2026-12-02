import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { api } from '../lib/api.js';

export default function TeacherAnnouncements({ token }) {
  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [list, setList] = useState([]);
  useEffect(() => {
    api.courses({ teacher: 'me' }, token).then(p => setCourses(p.courses || []));
    api.announcements({}, token).then(p => setList(p.announcements || []));
  }, [token]);
  const post = async () => {
    if (!courseId || !title.trim()) return;
    await api.postAnnouncement({ course: courseId, title, body }, token);
    setTitle(''); setBody('');
    api.announcements({}, token).then(p => setList(p.announcements || []));
  };
  return (
    <>
      <h1 className="page-title">Announcements</h1>
      <section className="panel">
        <label className="field">Course
          <select value={courseId} onChange={e => setCourseId(e.target.value)}>
            <option value="">Select course</option>
            {courses.map(c => <option key={c._id} value={c._id}>{c.title}</option>)}
          </select>
        </label>
        <label className="field">Title<input value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className="field">Message<textarea value={body} onChange={e => setBody(e.target.value)} rows={3} /></label>
        <button className="btn primary" onClick={post}><Megaphone size={14} /> Post</button>
      </section>
      <section className="panel">
        <h2>Recent</h2>
        {list.map(a => <div className="teacher-row" key={a._id}><div><b>{a.title}</b><small>{a.body}</small></div></div>)}
        {!list.length && <p className="muted">No announcements.</p>}
      </section>
    </>
  );
}
