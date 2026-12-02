import { useState } from 'react';
import { ArrowLeft, KeyRound, RotateCcw, Save, SunMoon, UserRound } from 'lucide-react';
import { api } from '../lib/api.js';
import { readTheme, saveTheme } from '../lib/theme.js';

/** A failed request: the API's message plus any field-level validation lines. */
function FormError({ error }) {
  if (!error) return null;
  return (
    <div className="error" role="alert">
      {error.message}
      {error.errors?.length ? (
        <ul className="field-error">
          {error.errors.map(line => <li key={line}>{line}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * The student's account settings: the name and email shown across the portal, the
 * password used to sign in, and one button that clears the learning data saved on
 * the account.
 */
export default function Settings({ user, token, selected, activities, rewards, onReset, onProfileSaved, onBack }) {
  const [profile, setProfile] = useState({ name: user.name, email: user.email });
  const [profileState, setProfileState] = useState({ busy: false, error: null, notice: '' });

  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [passwordState, setPasswordState] = useState({ busy: false, error: null, notice: '' });

  const [confirmReset, setConfirmReset] = useState(false);
  const [resetState, setResetState] = useState({ busy: false, error: null, notice: '' });
  const [theme, setTheme] = useState(readTheme);

  const recordedActivities = activities.filter(activity => activity.createdAt).length;

  async function saveProfile(event) {
    event.preventDefault();
    setProfileState({ busy: true, error: null, notice: '' });
    try {
      const payload = await api.updateProfile({ name: profile.name, email: profile.email }, token);
      onProfileSaved(payload.user);
      setProfileState({ busy: false, error: null, notice: 'Your account details were saved.' });
    } catch (error) {
      setProfileState({ busy: false, error, notice: '' });
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    if (passwords.next !== passwords.confirm) {
      setPasswordState({
        busy: false,
        error: { message: 'The new passwords do not match.', errors: [] },
        notice: ''
      });
      return;
    }
    setPasswordState({ busy: true, error: null, notice: '' });
    try {
      await api.changePassword(
        { currentPassword: passwords.current, newPassword: passwords.next },
        token
      );
      setPasswords({ current: '', next: '', confirm: '' });
      setPasswordState({ busy: false, error: null, notice: 'Your password was changed.' });
    } catch (error) {
      setPasswordState({ busy: false, error, notice: '' });
    }
  }

  async function resetLearning() {
    setResetState({ busy: true, error: null, notice: '' });
    try {
      await onReset();
      setConfirmReset(false);
      setResetState({ busy: false, error: null, notice: 'Your learning data was reset.' });
    } catch (error) {
      setResetState({ busy: false, error, notice: '' });
    }
  }

  return (
    <>
      <button type="button" className="link-btn back-btn" onClick={onBack}>
        <ArrowLeft size={14} /> Back to account
      </button>
      <div className="heading">
        <small>YOUR ACCOUNT</small>
        <h1>Settings</h1>
        <p>Change the details you sign in with, and clear the learning data saved on this account.</p>
      </div>

      <div className="two-col">
        <section className="panel">
          <small>ACCOUNT</small>
          <h2><UserRound size={16} /> Name and email</h2>
          <form onSubmit={saveProfile}>
            <label className="field">
              Full name
              <input
                value={profile.name}
                onChange={event => setProfile(current => ({ ...current, name: event.target.value }))}
                autoComplete="name"
                required
              />
            </label>
            <label className="field">
              Email
              <input
                type="email"
                value={profile.email}
                onChange={event => setProfile(current => ({ ...current, email: event.target.value }))}
                autoComplete="email"
                required
              />
            </label>
            <FormError error={profileState.error} />
            {profileState.notice && <div className="notice" role="status">{profileState.notice}</div>}
            <div className="actions">
              <button className="btn primary" disabled={profileState.busy}>
                <Save size={14} /> {profileState.busy ? 'Saving…' : 'Save details'}
              </button>
            </div>
          </form>
        </section>

        <section className="panel">
          <small>SECURITY</small>
          <h2><KeyRound size={16} /> Password</h2>
          <form onSubmit={savePassword}>
            <label className="field">
              Current password
              <input
                type="password"
                value={passwords.current}
                onChange={event => setPasswords(current => ({ ...current, current: event.target.value }))}
                autoComplete="current-password"
                required
              />
            </label>
            <label className="field">
              New password
              <input
                type="password"
                value={passwords.next}
                onChange={event => setPasswords(current => ({ ...current, next: event.target.value }))}
                autoComplete="new-password"
                required
              />
            </label>
            <label className="field">
              Confirm new password
              <input
                type="password"
                value={passwords.confirm}
                onChange={event => setPasswords(current => ({ ...current, confirm: event.target.value }))}
                autoComplete="new-password"
                required
              />
            </label>
            <small className="muted">
              At least 8 characters, with uppercase, lowercase and a number.
            </small>
            <FormError error={passwordState.error} />
            {passwordState.notice && <div className="notice" role="status">{passwordState.notice}</div>}
            <div className="actions">
              <button className="btn primary" disabled={passwordState.busy}>
                <Save size={14} /> {passwordState.busy ? 'Updating…' : 'Change password'}
              </button>
            </div>
          </form>
        </section>
      </div>

      <section className="panel">
        <small>APPEARANCE</small>
        <h2><SunMoon size={16} /> Theme</h2>
        <p className="muted">Choose how Learn Hunt looks. Your choice is saved in this browser.</p>
        <div className="type-picker theme-picker">
          <button
            type="button"
            className={theme === 'light' ? 'active' : ''}
            aria-pressed={theme === 'light'}
            onClick={() => setTheme(saveTheme('light'))}
          >
            Light
          </button>
          <button
            type="button"
            className={theme === 'dark' ? 'active' : ''}
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme(saveTheme('dark'))}
          >
            Dark
          </button>
        </div>
      </section>

      <section className="panel">
        <small>LEARNING DATA</small>
        <h2><RotateCcw size={16} /> Reset learning data</h2>
        <p className="muted">
          This clears the subjects you chose, your class picks, watch history, quiz and
          assignment scores, XP, streak and daily missions.
        </p>
        <div className="metric"><span>Chosen subjects</span><b>{selected.length}</b></div>
        <div className="metric"><span>Recorded activities</span><b>{recordedActivities}</b></div>
        <div className="metric"><span>XP</span><b>{rewards.xp}</b></div>
        <FormError error={resetState.error} />
        {resetState.notice && <div className="notice" role="status">{resetState.notice}</div>}
        {confirmReset ? (
          <div className="actions">
            <button className="btn primary" type="button" disabled={resetState.busy} onClick={resetLearning}>
              <RotateCcw size={14} /> {resetState.busy ? 'Resetting…' : 'Yes, clear everything'}
            </button>
            <button
              className="btn secondary"
              type="button"
              disabled={resetState.busy}
              onClick={() => setConfirmReset(false)}
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="actions">
            <button className="btn secondary" type="button" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={14} /> Reset learning data
            </button>
          </div>
        )}
      </section>
    </>
  );
}
