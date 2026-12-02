function cleanEmailInput(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function validateLogin({ email, password } = {}) {
  const errors = [];
  const cleanEmail = cleanEmailInput(email);
  const cleanPassword = typeof password === 'string' ? password : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) errors.push('Enter a valid email address.');
  if (!cleanPassword) errors.push('Enter your password.');
  return { errors, cleanEmail };
}

export function validateSubject({ name, category, description, published } = {}, { partial = false } = {}) {
  const errors = [];
  const clean = {};

  if (name !== undefined || !partial) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (cleanName.length < 2 || cleanName.length > 80) errors.push('Subject name must be 2–80 characters.');
    clean.name = cleanName;
  }

  if (category !== undefined || !partial) {
    const cleanCategory = typeof category === 'string' ? category.trim() : '';
    if (cleanCategory.length < 2 || cleanCategory.length > 40) errors.push('Category must be 2–40 characters.');
    clean.category = cleanCategory;
  }

  if (description !== undefined) {
    const cleanDescription = typeof description === 'string' ? description.trim() : null;
    if (cleanDescription === null || cleanDescription.length > 500) errors.push('Description must be 500 characters or fewer.');
    else clean.description = cleanDescription;
  }

  if (published !== undefined) {
    if (typeof published !== 'boolean') errors.push('Published must be true or false.');
    else clean.published = published;
  }

  return { errors, clean };
}

export const COURSE_LEVELS = ['beginner', 'intermediate', 'advanced'];

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function validateSectionInput({ title } = {}) {
  const errors = [];
  const cleanTitle = cleanText(title);

  if (cleanTitle.length < 2 || cleanTitle.length > 100) errors.push('Section title must be 2–100 characters.');
  return { errors, clean: { title: cleanTitle } };
}

export function validateLesson({ title, content, durationMinutes, videoId } = {}) {
  const errors = [];
  const clean = {};

  const cleanTitle = cleanText(title);
  if (cleanTitle.length < 2 || cleanTitle.length > 140) errors.push('Lesson title must be 2–140 characters.');
  clean.title = cleanTitle;

  if (content !== undefined) {
    const cleanContent = cleanText(content);
    if (cleanContent.length > 2000) errors.push('Lesson content must be 2000 characters or fewer.');
    else clean.content = cleanContent;
  }

  if (durationMinutes !== undefined) {
    const minutes = Number(durationMinutes);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) {
      errors.push('Lesson duration must be a whole number of minutes between 0 and 600.');
    } else {
      clean.durationMinutes = minutes;
    }
  }

  if (videoId !== undefined) {
    const raw = String(videoId || '').trim();
    let parsed = raw;
    if (raw && !/^[A-Za-z0-9_-]{11}$/.test(raw)) {
      try {
        const url = new URL(raw);
        const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '');
        if (host === 'youtu.be') parsed = url.pathname.slice(1).split('/')[0];
        else if (host.endsWith('youtube.com')) {
          const v = url.searchParams.get('v');
          if (v) parsed = v;
          else {
            const parts = url.pathname.split('/').filter(Boolean);
            if (['embed', 'shorts', 'live'].includes(parts[0])) parsed = parts[1];
          }
        }
      } catch {
        parsed = raw;
      }
    }
    if (parsed && !/^[A-Za-z0-9_-]{11}$/.test(parsed)) {
      errors.push('A lesson video must be a YouTube link or an 11-character video id.');
    } else {
      clean.videoId = parsed;
    }
  }

  return { errors, clean };
}

export function validateCourse({ title, description, level, published, sections, cover } = {}, { partial = false } = {}) {
  const errors = [];
  const clean = {};

  if (title !== undefined || !partial) {
    const cleanTitle = cleanText(title);
    if (cleanTitle.length < 2 || cleanTitle.length > 120) errors.push('Course title must be 2–120 characters.');
    clean.title = cleanTitle;
  }

  if (description !== undefined) {
    const cleanDescription = typeof description === 'string' ? description.trim() : null;
    if (cleanDescription === null || cleanDescription.length > 500) errors.push('Course description must be 500 characters or fewer.');
    else clean.description = cleanDescription;
  }

  if (level !== undefined || !partial) {
    const cleanLevel = level === undefined ? 'beginner' : String(level).trim().toLowerCase();
    if (!COURSE_LEVELS.includes(cleanLevel)) errors.push(`Level must be one of: ${COURSE_LEVELS.join(', ')}.`);
    else clean.level = cleanLevel;
  }

  if (published !== undefined) {
    if (typeof published !== 'boolean') errors.push('Published must be true or false.');
    else clean.published = published;
  }

  if (cover !== undefined) {
    const COVERS = new Set(['violet', 'amber', 'lime', 'rose', 'cyan', 'slate']);
    const cleanCover = String(cover).trim().toLowerCase();
    if (!COVERS.has(cleanCover)) errors.push('Cover must be violet, amber, lime, rose, cyan or slate.');
    else clean.cover = cleanCover;
  }

  if (sections !== undefined) {
    if (!Array.isArray(sections)) {
      errors.push('Sections must be an array.');
    } else if (sections.length > 20) {
      errors.push('A course can have at most 20 sections.');
    } else {
      clean.sections = sections.map((section, sectionIndex) => {
        const { errors: sectionErrors, clean: cleanSection } = validateSectionInput(section);
        for (const error of sectionErrors) errors.push(`Section ${sectionIndex + 1}: ${error}`);

        const rawLessons = Array.isArray(section?.lessons) ? section.lessons : [];
        if (rawLessons.length > 50) errors.push(`Section ${sectionIndex + 1}: a section can have at most 50 lessons.`);

        const lessons = rawLessons.map((lesson, lessonIndex) => {
          const { errors: lessonErrors, clean: cleanLesson } = validateLesson(lesson);
          for (const error of lessonErrors) errors.push(`Section ${sectionIndex + 1}, lesson ${lessonIndex + 1}: ${error}`);
          return cleanLesson;
        });

        return { title: cleanSection.title, lessons };
      });
    }
  }

  return { errors, clean };
}

const PASSWORD_MESSAGE =
  'Password must be at least 8 characters and include uppercase, lowercase and a number.';

function passwordIsStrong(password) {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password)
  );
}

export function validateSignup({ name, email, password } = {}) {
  const errors = [];
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = cleanEmailInput(email);
  const cleanPassword = typeof password === 'string' ? password : '';

  if (cleanName.length < 2 || cleanName.length > 60) errors.push('Name must be 2–60 characters.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) errors.push('Enter a valid email address.');
  if (!passwordIsStrong(cleanPassword)) errors.push(PASSWORD_MESSAGE);
  return { errors, cleanName, cleanEmail };
}

/** Name and email as edited on the account settings page. Both are required. */
export function validateProfile({ name, email } = {}) {
  const errors = [];
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = cleanEmailInput(email);

  if (cleanName.length < 2 || cleanName.length > 60) errors.push('Name must be 2–60 characters.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) errors.push('Enter a valid email address.');
  return { errors, clean: { name: cleanName, email: cleanEmail } };
}

/** The current password proves it is the account owner; the new one must be strong. */
export function validatePasswordChange({ currentPassword, newPassword } = {}) {
  const errors = [];
  if (typeof currentPassword !== 'string' || !currentPassword) {
    errors.push('Enter your current password.');
  }
  if (!passwordIsStrong(newPassword)) errors.push(PASSWORD_MESSAGE);
  return { errors, clean: { currentPassword, newPassword } };
}
