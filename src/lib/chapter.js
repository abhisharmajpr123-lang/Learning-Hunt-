// The chapter of a unit that a YouTube lesson covers. The unit page knows the unit's
// chapters from the syllabus, and a lesson title names its chapter ("A Letter to God |
// Class 10 English Chapter 1"), so the chapter whose words the title shares is the one
// the student watched. Keeping this out of the page makes it testable on its own.
const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'about', 'class', 'chapter', 'full', 'video',
  'part', 'lesson', 'cbse', 'ncert', 'explained', 'summary', 'in', 'of', 'a', 'an', 'to', 'on'
]);

const words = text =>
  String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(word => word.length > 2 && !STOPWORDS.has(word));

/** The chapter a lesson title covers, or '' when the title names none of them. */
export function chapterFor(videoTitle, chapters) {
  const inTitle = new Set(words(videoTitle));
  if (!inTitle.size || !Array.isArray(chapters) || !chapters.length) return '';

  let best = null;
  for (const chapter of chapters) {
    const parts = words(chapter);
    if (!parts.length) continue;
    const hits = parts.filter(word => inTitle.has(word)).length;
    const ratio = hits / parts.length;
    if (!best || ratio > best.ratio || (ratio === best.ratio && hits > best.hits)) {
      best = { chapter, hits, ratio };
    }
  }
  // Most of a chapter's words in the title means it is that chapter; one shared common
  // word is a coincidence.
  return best && best.ratio >= 0.6 ? best.chapter : '';
}
