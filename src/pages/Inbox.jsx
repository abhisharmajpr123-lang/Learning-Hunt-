import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from '../lib/api.js';

export default function Inbox({ token }) {
  const [notes, setNotes] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const load = () => {
    api.notifications(token).then(p => setNotes(p.notifications || []));
    api.announcements({}, token).then(p => setAnnouncements(p.announcements || []));
  };
  useEffect(load, [token]);
  return (
    <>
      <h1 className="page-title">Inbox</h1>
      <section className="panel">
        <h2>Notifications</h2>
        {notes.map(n => (
          <div className="teacher-row" key={n.id}>
            <div><b>{n.title}</b><small>{n.body}</small></div>
            {!n.read && <button className="link-btn" onClick={() => api.readNotification(n.id, token).then(load)}>Mark read</button>}
          </div>
        ))}
        {!notes.length && <p className="muted">No notifications.</p>}
      </section>
      <section className="panel">
        <h2>Announcements</h2>
        {announcements.map(a => (
          <div className="teacher-row" key={a.id}>
            <div><b>{a.title}</b><small>{a.body}</small></div>
          </div>
        ))}
        {!announcements.length && <p className="muted">No announcements.</p>}
      </section>
    </>
  );
}
