// The light/dark choice is a browser preference, so it lives in localStorage next to
// the account's offline study copy rather than on the server.
const THEME_KEY = 'learnhunt-theme';

export function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Paint the theme by switching the attribute every [data-theme="dark"] rule hangs on. */
export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
}

export function saveTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Storage can be unavailable (private mode); the theme still applies for this visit.
  }
  applyTheme(next);
  return next;
}
