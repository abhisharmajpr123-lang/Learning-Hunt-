import {
  BookOpen,
  ChartNoAxesCombined,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  Search,
  Users,
  Bell,
  Trophy,
  Layers,
  BookMarked,
  Megaphone,
  ShieldCheck
} from 'lucide-react';

export const PORTALS = {
  student: [
    ['overview', 'Overview', LayoutDashboard],
    ['courses', 'My courses', GraduationCap],
    ['subjects', 'My subjects', BookOpen],
    ['discover', 'Explore subjects', Search],
    ['assessments', 'Assessments', ClipboardCheck],
    ['analytics', 'Progress', ChartNoAxesCombined],
    ['achievements', 'Achievements', Trophy],
    ['flashcards', 'Revision deck', BookMarked],
    ['inbox', 'Inbox', Bell]
  ],
  teacher: [
    ['overview', 'Overview', LayoutDashboard],
    ['subjects', 'My subjects', BookOpen],
    ['courses', 'Course builder', Layers],
    ['assessments', 'Assessments', ClipboardCheck],
    ['review', 'Submissions', ClipboardCheck],
    ['students', 'Students', Users],
    ['announcements', 'Announcements', Megaphone],
    ['analytics', 'Analytics', ChartNoAxesCombined]
  ],
  developer: [
    ['overview', 'Overview', LayoutDashboard],
    ['subjects', 'Subject catalogue', BookOpen],
    ['users', 'User management', Users],
    ['control', 'Control room', ShieldCheck],
    ['reports', 'Platform reports', ChartNoAxesCombined]
  ]
};

export function portalFor(role) {
  return PORTALS[role] || PORTALS.student;
}

const HIDDEN_PAGES = {
  student: [
    { id: 'account', label: 'Your account' },
    { id: 'settings', label: 'Settings' },
    { id: 'classes', label: 'Browse courses' },
    { id: 'videos', label: 'Videos completed' },
    { id: 'quizzes', label: 'Quizzes' },
    { id: 'assignments', label: 'Assignments' },
    { id: 'courseplayer', label: 'Course player' }
  ],
  teacher: [
    { id: 'courseeditor', label: 'Course editor' }
  ]
};

export function isPortalPage(role, page) {
  return (
    portalFor(role).some(([id]) => id === page) ||
    (HIDDEN_PAGES[role] || []).some(item => item.id === page)
  );
}

export function pageTitle(role, page) {
  const nav = portalFor(role);
  const hidden = (HIDDEN_PAGES[role] || []).find(item => item.id === page);
  if (hidden) return hidden.label;
  return (nav.find(([id]) => id === page) || nav[0])[1];
}
