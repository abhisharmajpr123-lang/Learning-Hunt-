import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, GraduationCap, PlayCircle, ShieldCheck, Sparkles } from 'lucide-react';

export default function Landing() {
  const navigate = useNavigate();
  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="brand">Learn Hunt</div>
        <div className="landing-actions">
          <button className="btn secondary" onClick={() => navigate('/login')}>Sign in</button>
          <button className="btn primary" onClick={() => navigate('/signup')}>Get started</button>
        </div>
      </header>
      <section className="landing-hero">
        <small>TRACK A · ALTA BUILDER CHALLENGE</small>
        <h1>A cinematic learning universe for students and teachers.</h1>
        <p>Discover courses, watch lessons, take real assessments and track progress — all in one immersive platform.</p>
        <div className="landing-cta">
          <button className="btn primary" onClick={() => navigate('/signup')}>Start learning <ArrowRight size={14} /></button>
          <button className="btn secondary" onClick={() => navigate('/login')}>I already have an account</button>
        </div>
      </section>
      <section className="landing-features">
        {[
          { icon: PlayCircle, title: 'Video learning', text: 'Embedded lessons with resume and completion tracking.' },
          { icon: GraduationCap, title: 'Real assessments', text: 'Teacher-authored quizzes, tests and assignments.' },
          { icon: ShieldCheck, title: 'Secure progress', text: 'Server-validated grading and achievements.' },
          { icon: Sparkles, title: 'Revision deck', text: 'Spaced-repetition flashcards for every subject.' }
        ].map(f => (
          <div className="feature-card" key={f.title}>
            <f.icon size={24} />
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </div>
        ))}
      </section>
      <section className="landing-footer">
        <BookOpen size={14} /> Learn Hunt — free learning platform, no paid tiers.
      </section>
    </div>
  );
}
