import { useEffect, useState } from 'react';
import { ChartNoAxesCombined } from 'lucide-react';
import { api } from '../lib/api.js';

export default function StudentAnalytics({ token }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  useEffect(() => {
    api.studentAnalytics(token).then(setData).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, [token]);
  if (loading) return <p className="muted">Loading analytics…</p>;
  if (error) return <p className="error-notice">{error}</p>;
  if (!data) return null;
  return (
    <>
      <h1 className="page-title">Progress</h1>
      <div className="stats-grid">
        <div className="stat"><b>{data.totals?.completedLessons || 0}</b><span>Lessons completed</span></div>
        <div className="stat"><b>{data.totals?.averagePercent || 0}%</b><span>Average score</span></div>
        <div className="stat"><b>{data.totals?.streak || 0}</b><span>Day streak</span></div>
        <div className="stat"><b>{data.totals?.xp || 0}</b><span>XP earned</span></div>
      </div>
      <section className="panel">
        <h2>Subject performance</h2>
        {(data.subjectPerformance || []).map(s => (
          <div className="report-row" key={s.subject}><span>{s.subject}</span><div className="bar" style={{width: (s.percent || 0) + '%'}} /><b>{s.percent || 0}%</b></div>
        ))}
        {!data.subjectPerformance?.length && <p className="muted">No data yet.</p>}
      </section>
      <section className="panel">
        <h2>Weekly activity</h2>
        {(data.week || []).map(w => (
          <div className="report-row" key={w.date}><span>{w.label}</span><b>{w.lessons} lessons · {w.assessments} tests</b></div>
        ))}
        {!data.weeklyActivity?.length && <p className="muted">No activity recorded yet.</p>}
      </section>
    </>
  );
}
