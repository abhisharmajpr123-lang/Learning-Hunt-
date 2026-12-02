// YouTube ids are what the IFrame player and lesson progress agree on, so a pasted
// link is reduced to its id and anything else is rejected.

const ID = /^[A-Za-z0-9_-]{11}$/;

export function parseVideoId(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (ID.test(raw)) return raw;

  let url;
  try {
    url = new URL(raw);
  } catch {
    return '';
  }
  const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return ID.test(id) ? id : '';
  }
  if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    const v = url.searchParams.get('v');
    if (v && ID.test(v)) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    const id = parts[1];
    return (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && ID.test(id) ? id : '';
  }
  return '';
}

/** A lesson's duration in seconds, from `durationMinutes` when it was not stored. */
export function durationSecondsFor(lesson) {
  if (Number.isFinite(lesson?.durationSeconds) && lesson.durationSeconds > 0) {
    return Math.round(lesson.durationSeconds);
  }
  return Math.round((lesson?.durationMinutes || 0) * 60);
}
