import { useEffect, useState } from 'react';
import { BookMarked, Plus } from 'lucide-react';
import { api } from '../lib/api.js';

export default function Flashcards({ token }) {
  const [cards, setCards] = useState([]);
  const [decks, setDecks] = useState([]);
  const [subject, setSubject] = useState('');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [reviewing, setReviewing] = useState(null);
  const load = () => {
    api.flashcards({}, token).then(p => setCards(p.flashcards || []));
    api.flashcardDecks(token).then(p => setDecks(p.decks || []));
  };
  useEffect(load, [token]);
  const create = async () => {
    if (!front.trim() || !back.trim()) return;
    await api.createFlashcard({ subject, front, back }, token);
    setFront(''); setBack(''); load();
  };
  const review = async (rating) => {
    if (!reviewing) return;
    await api.reviewFlashcard(reviewing._id, rating, token);
    setReviewing(null); load();
  };
  const due = cards.filter(c => !c.nextReviewAt || new Date(c.nextReviewAt) <= new Date());
  return (
    <>
      <h1 className="page-title">Revision deck</h1>
      <div className="two-col">
        <section className="panel">
          <h2>Create card</h2>
          <label className="field">Subject<input value={subject} onChange={e => setSubject(e.target.value)} /></label>
          <label className="field">Front<textarea value={front} onChange={e => setFront(e.target.value)} rows={2} /></label>
          <label className="field">Back<textarea value={back} onChange={e => setBack(e.target.value)} rows={2} /></label>
          <button className="btn primary" onClick={create}><Plus size={14} /> Add card</button>
        </section>
        <section className="panel">
          <h2>Decks</h2>
          {decks.map(d => <div key={d.deck} className="teacher-row"><b>{d.deck || 'General'}</b><small>{d.cards} cards · {d.due} due</small></div>)}
          {!decks.length && <p className="muted">No cards yet.</p>}
        </section>
      </div>
      <section className="panel">
        <h2>Due for review ({due.length})</h2>
        {reviewing ? (
          <div>
            <p><b>{reviewing.front}</b></p>
            <p className="muted">{reviewing.back}</p>
            <div className="row-actions">
              <button className="btn" onClick={() => review('easy')}>Easy</button>
              <button className="btn" onClick={() => review('medium')}>Medium</button>
              <button className="btn" onClick={() => review('hard')}>Hard</button>
            </div>
          </div>
        ) : (
          <button className="btn primary" disabled={!due.length} onClick={() => setReviewing(due[0])}>Start review</button>
        )}
      </section>
      <section className="panel">
        <h2>All cards ({cards.length})</h2>
        {cards.map(c => (
          <div className="teacher-row" key={c._id}>
            <div><b>{c.front}</b><small>{c.subject} · {c.back}</small></div>
            <button className="link-btn" onClick={() => api.deleteFlashcard(c._id, token).then(load)}>Delete</button>
          </div>
        ))}
      </section>
    </>
  );
}
