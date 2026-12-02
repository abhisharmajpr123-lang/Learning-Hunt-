import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, GraduationCap } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function StudentCourses({ token, goCourse }) {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = () => {
    setLoading(true);
    api.enrollments(token)
      .then(p => { setCourses(p.enrollments || []); setError(null); })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [token]);

  const leave = async id => {
    try { await api.leaveCourse(id, token); load(); } catch (e) { setError(e.message); }
  };

  return (
    <>
      <h1 className="page-title">My courses</h1>
      <p className="muted">Courses you are enrolled in. Progress is saved automatically.</p>
      {loading && <p className="muted">Loading…</p>}
      {error && <p className="error-notice">{error}</p>}
      {!loading && !courses.length && <p className="muted">You are not enrolled in any course yet. Discover courses below.</p>}
      <div className="subject-grid">
        {courses.map(e => (
          <div className="subject-card" key={e._id}>
            <h3>{e.course?.title || 'Course'}</h3>
            <p className="muted">{e.course?.description || ''}</p>
            <div className="meta-chips">
              <span className="chip">{e.progress?.completedLessons || 0} / {e.progress?.totalLessons || 0} lessons</span>
              <span className="chip">{e.progress?.percent || 0}% complete</span>
            </div>
            <div className="row-actions">
              <button className="btn primary" onClick={() => goCourse && goCourse(e.course?._id)}>Open course</button>
              <button className="btn secondary" onClick={() => leave(e.course?._id)}>Leave</button>
            </div>
          </div>
        ))}
      </div>
      <DiscoverCourses token={token} onChanged={load} />
    </>
  );
}

function DiscoverCourses({ token, onChanged }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.courses({ published: 'true' }, token)
      .then(p => setList(p.courses || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);
  const enroll = async id => {
    try { await api.enroll(id, token); onChanged(); } catch (e) { alert(e.message); }
  };
  if (loading) return <p className="muted">Loading courses…</p>;
  if (!list.length) return null;
  return (
    <>
      <h2 className="section-title">Discover published courses</h2>
      <div className="subject-grid">
        {list.map(c => (
          <div className="subject-card" key={c._id}>
            <h3>{c.title}</h3>
            <p className="muted">{c.description || 'No description yet.'}</p>
            <div className="meta-chips">
              <span className="chip">{c.sectionCount || 0} sections</span>
              <span className="chip">{c.lessonCount || 0} lessons</span>
            </div>
            <button className="btn primary" onClick={() => enroll(c._id)}>
              <GraduationCap size={14} /> Enrol
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
