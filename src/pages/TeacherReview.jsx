import { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { api } from '../lib/api.js';

export default function TeacherReview({ token }) {
  const [subs, setSubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [marks, setMarks] = useState({});
  const load = () => {
    api.submissions({ status: 'pending_review' }, token).then(p => setSubs(p.submissions || p.attempts || [])).finally(() => setLoading(false));
  };
  useEffect(load, [token]);
  const review = async () => {
    if (!selected) return;
    try {
      await api.reviewAttempt(selected.assessment.id || selected.assessment, selected.id, { feedback, marks, release: true }, token);
      setSelected(null); setFeedback(''); setMarks({}); load();
    } catch (e) { alert(e.message); }
  };
  if (loading) return <p className="muted">Loading…</p>;
  return (
    <>
      <h1 className="page-title">Submissions to review</h1>
      <div className="two-col">
        <section className="panel">
          {subs.map(s => (
            <div className="teacher-row" key={s.id}>
              <div><b>{s.assessmentTitle || 'Assessment'}</b><small>{s.student?.name || 'Student'} · {s.status}</small></div>
              <button className="link-btn" onClick={() => { setSelected(s); setFeedback(s.feedback || ''); }}>Review</button>
            </div>
          ))}
          {!subs.length && <p className="muted">No pending submissions.</p>}
        </section>
        {selected && (
          <section className="panel">
            <h2>Review</h2>
            <p className="muted">Answers:</p>
            <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(selected.answers, null, 2)}</pre>
            <label className="field">Feedback<textarea value={feedback} onChange={e => setFeedback(e.target.value)} rows={3} /></label>
            <button className="btn primary" onClick={review}>Release marks & feedback</button>
          </section>
        )}
      </div>
    </>
  );
}
