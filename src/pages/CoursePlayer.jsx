import React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Play, SkipBack, SkipForward } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';

function loadYT() {
  return new Promise(resolve => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
  });
}

export default function CoursePlayer({ courseId, token, onBack }) {
  const [course, setCourse] = useState(null);
  const [progress, setProgress] = useState(null);
  const [active, setActive] = useState(null); // {sectionIndex, lessonIndex}
  const [error, setError] = useState(null);
  const playerRef = useRef(null);
  const containerRef = useRef(null);
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  const timerRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.course(courseId, token), api.courseProgress(courseId, token)])
      .then(([c, p]) => {
        if (cancelled) return;
        setCourse(c.course);
        setProgress(p.progress || { lessons: {} });
        // resume: first incomplete lesson
        const lessons = flatten(c.course);
        const firstIncomplete = lessons.find(l => !(p.progress?.lessons?.[l.id]?.completed));
        setActive(firstIncomplete || lessons[0] || null);
      })
      .catch(e => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [courseId, token]);

  const lessons = course ? flatten(course) : [];
  const currentIndex = active ? lessons.findIndex(l => l.id === active.id) : -1;

  const save = useCallback(async (completed) => {
    if (!active) return;
    try {
      const res = await api.saveLessonProgress(courseId, active.id, {
        positionSeconds: Math.floor(positionRef.current),
        durationSeconds: Math.floor(durationRef.current || active.durationMinutes * 60 || 0),
        completed
      }, token);
      setProgress(res.progress);
    } catch {}
  }, [active, courseId, token]);

  // init player when active changes
  useEffect(() => {
    if (!active?.videoId) return;
    let player;
    let cancelled = false;
    loadYT().then(YT => {
      if (cancelled || !containerRef.current) return;
      containerRef.current.innerHTML = '';
      const div = document.createElement('div');
      containerRef.current.appendChild(div);
      const resumeAt = progress?.lessons?.[active.id]?.positionSeconds || 0;
      player = new YT.Player(div, {
        videoId: active.videoId,
        playerVars: { rel: 0, modestbranding: 1, start: resumeAt },
        events: {
          onReady: () => {
            playerRef.current = player;
            // poll
            timerRef.current = setInterval(() => {
              try {
                const cur = player.getCurrentTime();
                const dur = player.getDuration();
                positionRef.current = cur;
                durationRef.current = dur;
                if (dur > 0 && cur / dur >= 0.9) {
                  save(true);
                } else {
                  save(false);
                }
              } catch {}
            }, 5000);
          },
          onError: () => setError('This video is unavailable or cannot be embedded.')
        }
      });
    });
    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
      try { player?.destroy(); } catch {}
      playerRef.current = null;
    };
  }, [active]);

  const go = (delta) => {
    const next = lessons[currentIndex + delta];
    if (next) { save(false); setActive(next); }
  };

  if (error) return <div className="empty"><p>{error}</p><button className="btn" onClick={onBack}>Back</button></div>;
  if (!course) return <p className="muted">Loading course…</p>;

  return (
    <div className="course-player">
      <button className="link-btn back-btn" onClick={onBack}><ArrowLeft size={14} /> Back</button>
      <header className="course-hero">
        <div>
          <small>{course.title}</small>
          <h1>{active?.title || 'Select a lesson'}</h1>
          <p>{active?.content || ''}</p>
        </div>
      </header>
      {active?.videoId ? (
        <div className="video-frame" ref={containerRef} style={{ aspectRatio: '16/9', background: '#000' }} />
      ) : (
        <div className="empty"><p>No video attached to this lesson.</p></div>
      )}
      <div className="player-controls">
        <button className="btn secondary" onClick={() => go(-1)} disabled={currentIndex <= 0}><SkipBack size={14} /> Previous</button>
        <span className="muted">{currentIndex + 1} / {lessons.length}</span>
        <button className="btn primary" onClick={() => go(1)} disabled={currentIndex >= lessons.length - 1}>Next <SkipForward size={14} /></button>
        {progress?.lessons?.[active?.id]?.completed && <span className="chip"><CheckCircle2 size={12} /> Completed</span>}
      </div>
      <section className="panel">
        <h2>Lessons</h2>
        <ol className="lesson-list">
          {lessons.map((l, i) => (
            <li key={l.id} className={l.id === active?.id ? 'active' : ''}>
              <button className="link-btn" onClick={() => { save(false); setActive(l); }}>
                {i + 1}. {l.title} {progress?.lessons?.[l.id]?.completed && '✓'}
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function flatten(course) {
  const out = [];
  (course.sections || []).forEach(section => {
    (section.lessons || []).forEach(lesson => out.push({ ...lesson, sectionTitle: section.title }));
  });
  return out;
}

