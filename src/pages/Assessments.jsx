import { useEffect, useRef, useState } from 'react';
import { ClipboardCheck, Clock } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function Assessments({ token }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(null); // assessment id
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [remaining, setRemaining] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    api.assessments({ published: 'true' }, token)
      .then(p => setList(p.assessments || []))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  const start = async a => {
    try {
      const r = await api.startAttempt(a._id, token);
      setActive(a._id);
      setAttempt(r.attempt);
      const initial = {};
      (r.attempt.paper || []).forEach(q => {
        if (q.type === 'short') initial[q.id] = q.text || '';
        else if (q.type === 'multi') initial[q.id] = q.selected || [];
        else initial[q.id] = (q.selected && q.selected[0]) ?? (q.type === 'boolean' ? undefined : undefined);
      });
      setAnswers(initial);
      setResult(null);
      if (a.timeLimitMinutes) setRemaining(a.timeLimitMinutes * 60);
    } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    if (remaining == null || result) return;
    timerRef.current = setInterval(() => {
      setRemaining(r => {
        if (r <= 1) { clearInterval(timerRef.current); submit(); return 0; }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [remaining, result]);

  const buildAnswers = () => (attempt.paper || []).map(q => {
    let selected = [];
    if (q.type === 'boolean') {
      if (answers[q.id] === true) selected = [0];
      else if (answers[q.id] === false) selected = [1];
    } else if (Array.isArray(answers[q.id])) {
      selected = answers[q.id];
    } else if (answers[q.id] !== undefined && answers[q.id] !== '') {
      selected = [answers[q.id]];
    }
    return {
      question: q.id,
      selected,
      text: typeof answers[q.id] === 'string' ? answers[q.id] : ''
    };
  });

  const submit = async () => {
    if (!attempt) return;
    try {
      const r = await api.submitAttempt(active, attempt._id, { answers: buildAnswers() }, token);
      setResult(r.attempt);
      clearInterval(timerRef.current);
    } catch (e) { setError(e.message); }
  };

  const autosave = () => {
    if (attempt && !result) api.saveAttempt(active, attempt._id, { answers: buildAnswers() }, token).catch(() => {});
  };
  useEffect(() => { const t = setTimeout(autosave, 800); return () => clearTimeout(t); }, [answers]);

  if (active && attempt) {
    const a = list.find(x => x._id === active);
    const questions = attempt.paper?.questions || [];
    return (
      <div className="assessment-runner">
        <button className="link-btn back-btn" onClick={() => { setActive(null); setAttempt(null); }}>Back</button>
        <h1>{a?.title || 'Assessment'}</h1>
        {remaining != null && !result && <p className="muted"><Clock size={12} /> {Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')} remaining</p>}
        {error && <p className="error-notice">{error}</p>}
        {!result && questions.map((q, i) => (
          <section className="panel" key={q.id || i}>
            <p><b>Q{i+1}.</b> {q.prompt} <small className="muted">({q.marks} marks)</small></p>
            {q.type === 'single' && (q.options || []).map((opt, oi) => (
              <label key={oi} className="field-row">
                <input type="radio" name={q.id} checked={answers[q.id] === oi} onChange={() => setAnswers(prev => ({...prev, [q.id]: oi}))} /> {opt}
              </label>
            ))}
            {q.type === 'multi' && (q.options || []).map((opt, oi) => (
              <label key={oi} className="field-row">
                <input type="checkbox" checked={Array.isArray(answers[q.id]) && answers[q.id].includes(oi)} onChange={e => {
                  setAnswers(prev => {
                    const cur = Array.isArray(prev[q.id]) ? [...prev[q.id]] : [];
                    if (e.target.checked) cur.push(oi); else {
                      const idx = cur.indexOf(oi); if (idx >= 0) cur.splice(idx,1);
                    }
                    return {...prev, [q.id]: cur};
                  });
                }} /> {opt}
              </label>
            ))}
            {q.type === 'boolean' && ['True','False'].map((opt, oi) => (
              <label key={oi} className="field-row">
                <input type="radio" name={q.id} checked={answers[q.id] === (oi === 0)} onChange={() => setAnswers(prev => ({...prev, [q.id]: oi === 0}))} /> {opt}
              </label>
            ))}
            {q.type === 'short' && (
              <textarea className="field" value={answers[q.id] || ''} onChange={e => setAnswers(prev => ({...prev, [q.id]: e.target.value}))} rows={3} />
            )}
          </section>
        ))}
        {!result && <button className="btn primary" onClick={submit}>Submit assessment</button>}
        {result && (
          <section className="panel">
            <h2>Result</h2>
            <p>Score: {result.marks ?? result.score} / {result.maxMarks} ({result.maxMarks ? Math.round(((result.marks ?? result.score) / result.maxMarks) * 100) : 0}%)</p>
            {result.status === 'pending_review' && <p className="muted">Some short answers are pending teacher review.</p>}
            {(result.paper?.questions || []).map((q, i) => (
              <div key={i} className="review-block">
                <p><b>Q{i+1}.</b> {q.prompt}</p>
                {q.explanation && <p className="muted">{q.explanation}</p>}
              </div>
            ))}
          </section>
        )}
      </div>
    );
  }

  return (
    <>
      <h1 className="page-title">Assessments</h1>
      <p className="muted">Quizzes, tests and assignments authored by your teachers.</p>
      {loading && <p className="muted">Loading…</p>}
      {error && <p className="error-notice">{error}</p>}
      <div className="subject-grid">
        {list.map(a => (
          <div className="subject-card" key={a._id}>
            <h3>{a.title}</h3>
            <p className="muted">{a.description || a.kind}</p>
            <div className="meta-chips">
              <span className="chip">{a.kind}</span>
              {a.timeLimitMinutes ? <span className="chip">{a.timeLimitMinutes} min</span> : null}
              <span className="chip">{a.maxAttempts} attempts</span>
            </div>
            <button className="btn primary" onClick={() => start(a)}>Start</button>
          </div>
        ))}
      </div>
      {!loading && !list.length && <p className="muted">No assessments available.</p>}
    </>
  );
}
