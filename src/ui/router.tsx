import { useCallback, useEffect, useState } from 'react';

export interface ParsedRoute {
  full: string;
  path: string;
  param: string | null;
  subParam: string | null;
}

export function parseHashRoute(): ParsedRoute {
  const raw = window.location.hash.replace(/^#/, '');
  const clean = raw.startsWith('/') ? raw : '/dashboard';
  const [base] = clean.split('?');
  const parts = base.split('/').filter(Boolean);
  const path = parts.length ? `/${parts[0]}` : '/dashboard';
  return {
    full: clean,
    path,
    param: parts[1] ? decodeURIComponent(parts[1]) : null,
    subParam: parts[2] ? decodeURIComponent(parts[2]) : null,
  };
}

export function useRoute(): [string, (to: string) => void, ParsedRoute] {
  const [parsed, setParsed] = useState<ParsedRoute>(parseHashRoute);

  useEffect(() => {
    const onChange = () => setParsed(parseHashRoute());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const nav = useCallback((to: string) => {
    window.location.hash = to;
    window.scrollTo({ top: 0 });
  }, []);

  return [parsed.path, nav, parsed];
}

export function navigate(to: string) {
  window.location.hash = to;
  window.scrollTo({ top: 0 });
}
