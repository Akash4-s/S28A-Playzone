import { useEffect, useState } from 'react';

/** Tiny History-API router for the standalone app. Paths are relative to Vite's BASE_URL (VITE_BASE_PATH). */
export type FlightView = 'home' | 'missions' | 'airports' | 'hangar' | 'plan' | 'fly' | 'results' | 'history' | 'settings';
const VIEWS: FlightView[] = ['home', 'missions', 'airports', 'hangar', 'plan', 'fly', 'results', 'history', 'settings'];
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
const EVT = 'flight:navigate';

export const currentPath = (): string => { const p = window.location.pathname; const rel = BASE && p.startsWith(BASE) ? p.slice(BASE.length) : p; return rel.replace(/\/+$/, '') || '/'; };
export function viewFromPath(path: string): FlightView | 'notfound' { if (path === '/') return 'home'; const v = path.slice(1) as FlightView; return VIEWS.includes(v) ? v : 'notfound'; }
export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  const target = path === '/' ? '/' : path.replace(/\/+$/, '');
  if (target === currentPath()) return;
  const url = `${BASE}${target === '/' ? '/' : target}`;
  if (opts.replace) window.history.replaceState({}, '', url); else window.history.pushState({}, '', url);
  window.dispatchEvent(new Event(EVT));
}
export function usePath(): string {
  const [p, setP] = useState(currentPath);
  useEffect(() => { const sync = () => setP(currentPath()); window.addEventListener('popstate', sync); window.addEventListener(EVT, sync); sync(); return () => { window.removeEventListener('popstate', sync); window.removeEventListener(EVT, sync); }; }, []);
  return p;
}
