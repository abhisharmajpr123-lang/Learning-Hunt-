import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { api } from '../lib/api.js';

export default function Achievements({ token }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.achievements(token).then(p => setItems(p.achievements || [])).finally(() => setLoading(false));
  }, [token]);
  if (loading) return <p className="muted">Loading…</p>;
  return (
    <>
      <h1 className="page-title">Achievements</h1>
      <div className="subject-grid">
        {items.map(a => (
          <div className="subject-card" key={a._id}>
            <Trophy size={20} />
            <h3>{a.title}</h3>
            <p className="muted">{a.description}</p>
            <small>{new Date(a.awardedAt).toLocaleDateString()}</small>
          </div>
        ))}
      </div>
      {!items.length && <p className="muted">No achievements yet. Start learning to earn your first.</p>}
    </>
  );
}
