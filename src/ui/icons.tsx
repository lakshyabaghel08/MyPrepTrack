import React from 'react';

export type IconName =
  | 'today'
  | 'timer'
  | 'forest'
  | 'tasks'
  | 'calendar'
  | 'testCentre'
  | 'topic'
  | 'smart'
  | 'mistakes'
  | 'revision'
  | 'syllabus'
  | 'lectures'
  | 'tests'
  | 'answers'
  | 'affairs'
  | 'hours'
  | 'analytics'
  | 'bank'
  | 'settings'
  | 'search'
  | 'sun'
  | 'moon'
  | 'cloud'
  | 'sync'
  | 'download'
  | 'expand'
  | 'pip'
  | 'volume'
  | 'volumeOff'
  | 'plus'
  | 'play'
  | 'pause'
  | 'menu'
  | 'chevronLeft'
  | 'chevronRight'
  | 'check'
  | 'flame'
  | 'close'
  | 'help'
  | 'alert';

const PATHS: Record<IconName, React.ReactNode> = {
  today: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" />
      <rect x="13" y="10" width="8" height="11" rx="1.5" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5" />
      <path d="M9 2h6" />
      <path d="M12 2v3" />
    </>
  ),
  forest: (
    <>
      <path d="M12 3 5 13h4l-3 6h12l-3-6h4L12 3Z" />
      <path d="M12 19v3" />
    </>
  ),
  tasks: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2.5" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  testCentre: (
    <>
      <path d="M6 3h9l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M15 3v4h4M8 12h8M8 16h5" />
    </>
  ),
  topic: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  smart: (
    <>
      <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
      <path d="M19 17v4M17 19h4" />
    </>
  ),
  mistakes: (
    <>
      <path d="M5 21V4" />
      <path d="M5 5h11l-2.5 4L16 13H5" />
    </>
  ),
  revision: (
    <>
      <path d="M3 12a9 9 0 0 1 15.5-6.3L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16" />
      <path d="M3 21v-5h5" />
    </>
  ),
  syllabus: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16H6.5A2.5 2.5 0 0 0 4 21V5.5Z" />
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H19" />
      <path d="M8 7h7M8 11h7" />
    </>
  ),
  lectures: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m10 9.5 5 2.5-5 2.5v-5Z" fill="currentColor" stroke="none" />
    </>
  ),
  tests: (
    <>
      <path d="M4 19h16" />
      <path d="M7 15v-5M12 15V7M17 15v-3" />
    </>
  ),
  answers: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </>
  ),
  affairs: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 8h10M7 12h6M7 16h10" />
    </>
  ),
  hours: (
    <>
      <path d="M4 19h16" />
      <rect x="6" y="10" width="3" height="6" rx="0.8" />
      <rect x="10.5" y="6" width="3" height="10" rx="0.8" />
      <rect x="15" y="12" width="3" height="4" rx="0.8" />
    </>
  ),
  analytics: (
    <>
      <path d="M3 3v18h18" />
      <path d="m7 15 4-4 3 3 5-6" />
    </>
  ),
  bank: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
      <path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.65 1.65 0 0 0-1.8-.3 1.65 1.65 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.65 1.65 0 0 0-1-1.5 1.65 1.65 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.65 1.65 0 0 0 .3-1.8 1.65 1.65 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.65 1.65 0 0 0 1.5-1 1.65 1.65 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.65 1.65 0 0 0 1.8.3h.1a1.65 1.65 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.65 1.65 0 0 0 1 1.5 1.65 1.65 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.65 1.65 0 0 0-.3 1.8v.1a1.65 1.65 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.65 1.65 0 0 0-1.5 1Z" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </>
  ),
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />,
  cloud: <path d="M17.5 19H9a5 5 0 0 1-.8-9.9A6 6 0 0 1 19.8 11a4 4 0 0 1-2.3 8Z" />,
  sync: (
    <>
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
      <path d="M3 21v-5h5" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12m0 0-4-4m4 4 4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </>
  ),
  expand: <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />,
  pip: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  volume: (
    <>
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.5 6a8.5 8.5 0 0 1 0 12" />
    </>
  ),
  volumeOff: (
    <>
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <path d="m22 9-6 6M16 9l6 6" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  play: <path d="m7 4 13 8-13 8V4Z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
      <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  chevronLeft: <path d="m15 18-6-6 6-6" />,
  chevronRight: <path d="m9 18 6-6-6-6" />,
  check: <path d="m5 12 4.5 4.5L19 7" />,
  flame: <path d="M12 22c4.4 0 7-3.1 7-7 0-4.2-3.3-7.6-5.6-10.5-.3-.4-.9-.2-1 .3-.3 1.7-1.2 3.1-2.5 3.9-.2.1-.5 0-.5-.3 0-1.6-.6-3-1.4-4-.3-.3-.8-.2-.9.2C5.6 8.3 5 11.4 5 15c0 3.9 2.6 7 7 7Z" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5" />
      <circle cx="12" cy="16.8" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  alert: (
    <>
      <path d="M12 9v4" />
      <circle cx="12" cy="16.5" r="0.7" fill="currentColor" stroke="none" />
      <path d="M10.3 3.9 2.4 17.5a1.8 1.8 0 0 0 1.6 2.7h16a1.8 1.8 0 0 0 1.6-2.7L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z" />
    </>
  ),
};

export function Icon({ name, size = 16, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <span className={`icon ${className}`} aria-hidden="true" style={{ width: size, height: size, flexBasis: size }}>
      <svg viewBox="0 0 24 24" width={size} height={size} focusable="false">
        {PATHS[name]}
      </svg>
    </span>
  );
}
