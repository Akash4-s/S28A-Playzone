import { useEffect, useState } from 'react';

/** Minimal History-API router (no extra dependency). The URL is the single source of truth for the visible screen. */
export type GameView = 'planner' | 'mission' | 'premium' | 'settings' | 'history';

export type AppRoute =
  | { kind: 'hub' }
  | { kind: 'pz'; page: 'profile' | 'pricing' | 'leaderboard' | 'help' } // S28A PlayZone platform pages
  | { kind: 'home' } // Train Simulator main menu (/train)
  | { kind: 'game'; view: GameView }
  | { kind: 'play'; sessionId: string }
  | { kind: 'results'; sessionId: string }
  | { kind: 'admin'; tab: string | null }
  | { kind: 'notfound'; path: string };

const NAV_EVENT = 'rv:navigate';

export function normalizePath(p: string): string {
  const clean = (p.split('?')[0].split('#')[0] || '/').replace(/\/{2,}/g, '/');
  return clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
}

export function parseRoute(rawPath: string): AppRoute {
  const path = normalizePath(rawPath);
  if (path === '/') return { kind: 'hub' };
  if (path === '/train') return { kind: 'home' };
  if (path === '/profile' || path === '/pricing' || path === '/leaderboard' || path === '/help') return { kind: 'pz', page: path.slice(1) as 'profile' | 'pricing' | 'leaderboard' | 'help' };
  const seg = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (seg[0] === 'admin' && seg.length <= 2) return { kind: 'admin', tab: seg[1] ?? null };
  if (seg[0] === 'game') {
    if (seg.length === 1) return { kind: 'game', view: 'planner' };
    if (seg.length === 2) {
      const v = seg[1];
      if (v === 'mission' || v === 'premium' || v === 'settings' || v === 'history') return { kind: 'game', view: v };
    }
    if (seg.length === 3 && seg[1] === 'play' && /^[\w-]{1,64}$/.test(seg[2])) return { kind: 'play', sessionId: seg[2] };
    if (seg.length === 3 && seg[1] === 'results' && /^[\w-]{1,64}$/.test(seg[2])) return { kind: 'results', sessionId: seg[2] };
  }
  return { kind: 'notfound', path };
}

export const TRAIN_HOME = '/train';
export const VIEW_PATH: Record<GameView, string> = {
  planner: '/game',
  mission: '/game/mission',
  premium: '/game/premium',
  settings: '/game/settings',
  history: '/game/history',
};
export const playPath = (id: string) => `/game/play/${encodeURIComponent(id)}`;
export const resultsPath = (id: string) => `/game/results/${encodeURIComponent(id)}`;

export function currentPath(): string {
  return typeof window === 'undefined' ? '/' : normalizePath(window.location.pathname);
}

/** Navigate without a page reload. Same-path navigations are ignored so history never gets duplicate entries. */
export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  const target = normalizePath(path);
  if (target === currentPath()) return;
  if (opts.replace) window.history.replaceState({ rv: true }, '', target);
  else window.history.pushState({ rv: true }, '', target);
  window.dispatchEvent(new Event(NAV_EVENT));
}

export function usePath(): string {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const sync = () => setPath(currentPath());
    window.addEventListener('popstate', sync);
    window.addEventListener(NAV_EVENT, sync);
    sync();
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAV_EVENT, sync);
    };
  }, []);
  return path;
}
