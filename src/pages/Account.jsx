import { ArrowLeft, BookOpen, LogOut, Settings as SettingsIcon, Video, Zap } from 'lucide-react';

/**
 * The student's account screen, opened from their name in the sidebar. It is the home
 * of account-level actions, so Settings lives here instead of in the portal's nav.
 */
export default function Account({
  user,
  selected,
  activities,
  rewards,
  onBack,
  onOpenSettings,
  onSignOut
}) {
  const initials = (user.name || '')
    .split(/\s+/)
    .filter(Boolean)
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const watchedVideos = activities.filter(activity => activity.type === 'video' && activity.videoId).length;
  const recordedActivities = activities.filter(activity => activity.createdAt).length;

  return (
    <div className="screen-view">
      <div className="screen-view-inner">
        <button type="button" className="link-btn back-btn" onClick={onBack}>
          <ArrowLeft size={14} /> Back to overview
        </button>

        <section className="account-hero">
          <span className="account-avatar">{initials}</span>
          <div>
            <small>YOUR ACCOUNT</small>
            <h1>{user.name}</h1>
            <p>{user.email} · Student account</p>
          </div>
          <div className="account-actions">
            <button className="btn primary" type="button" onClick={onOpenSettings}>
              <SettingsIcon size={14} /> Account settings
            </button>
            <button className="btn secondary" type="button" onClick={onSignOut}>
              <LogOut size={14} /> Sign out
            </button>
          </div>
        </section>

        <div className="stats-grid">
          <div className="stat">
            <span><BookOpen size={19} /></span>
            <div><small>Chosen subjects</small><b>{selected.length}</b><em>On My subjects</em></div>
          </div>
          <div className="stat">
            <span><Video size={19} /></span>
            <div><small>Videos completed</small><b>{watchedVideos}</b><em>Watched lessons</em></div>
          </div>
          <div className="stat">
            <span><Zap size={19} /></span>
            <div><small>XP earned</small><b>{rewards.xp}</b><em>Level {Math.floor(rewards.xp / 250) + 1}</em></div>
          </div>
          <div className="stat">
            <span><Video size={19} /></span>
            <div><small>Day streak</small><b>{rewards.streak}</b><em>Keep it going</em></div>
          </div>
        </div>

        <section className="panel account-panel">
          <small>LEARNING ON THIS ACCOUNT</small>
          <h2>Snapshot</h2>
          <div className="metric"><span>Recorded activities</span><b>{recordedActivities}</b></div>
          <div className="metric"><span>Chosen subjects</span><b>{selected.length}</b></div>
          <div className="metric"><span>XP</span><b>{rewards.xp}</b></div>
        </section>
      </div>
    </div>
  );
}
