import { useCallback, useEffect, useState, type RefObject } from 'react';

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface FullscreenController {
  isSupported: boolean;
  isFullscreen: boolean;
  immersiveMode: boolean;
  fullscreenNotice: string | null;
  canInstallApp: boolean;
  isStandalone: boolean;
  toggleFullscreen: () => Promise<void>;
  installApp: () => Promise<boolean>;
}

function activeFullscreenEl(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function checkFullscreenSupport(el: HTMLElement | null): boolean {
  if (typeof document === 'undefined') return false;
  const target = (el ?? document.documentElement) as FullscreenElement;
  const doc = document as FullscreenDocument & { fullscreenEnabled?: boolean; webkitFullscreenEnabled?: boolean };
  const apiExists = Boolean(target.requestFullscreen || target.webkitRequestFullscreen);
  if (!apiExists) return false;
  if (typeof doc.fullscreenEnabled === 'boolean') return doc.fullscreenEnabled;
  if (typeof doc.webkitFullscreenEnabled === 'boolean') return doc.webkitFullscreenEnabled;
  return true;
}

/**
 * Manages true Browser Fullscreen API state synchronized strictly via `fullscreenchange`,
 * graceful Immersive Viewport fallback when unsupported (e.g. iOS Safari), and optional PWA install prompt.
 */
export function useFullscreen(targetRef: RefObject<HTMLElement | null>): FullscreenController {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => Boolean(activeFullscreenEl()));
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [fullscreenNotice, setFullscreenNotice] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

  const isSupported = checkFullscreenSupport(targetRef.current);

  useEffect(() => {
    const sync = () => {
      const active = Boolean(activeFullscreenEl());
      setIsFullscreen(active);
      if (active) {
        setImmersiveMode(true);
        setFullscreenNotice(null);
      } else {
        setImmersiveMode(false);
      }
      window.dispatchEvent(new Event('resize'));
    };

    const onError = () => {
      setIsFullscreen(Boolean(activeFullscreenEl()));
      setFullscreenNotice('Browser blocked or unsupported fullscreen — immersive HUD mode active.');
    };

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    document.addEventListener('fullscreenerror', onError);
    document.addEventListener('webkitfullscreenerror', onError);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
      document.removeEventListener('fullscreenerror', onError);
      document.removeEventListener('webkitfullscreenerror', onError);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as FullscreenDocument;
    const el = (targetRef.current ?? document.documentElement) as FullscreenElement;

    if (activeFullscreenEl()) {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch {
        setFullscreenNotice('Could not exit fullscreen cleanly.');
      }
      setIsFullscreen(Boolean(activeFullscreenEl()));
      return;
    }

    if (!checkFullscreenSupport(el)) {
      setImmersiveMode((v) => !v);
      setFullscreenNotice('Fullscreen API unavailable on this browser — toggled immersive view (or Add to Home Screen).');
      return;
    }

    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      }
      // Lock orientation optionally if mobile browser permits (fail-safe ignore if unsupported)
      const scr = window.screen as Screen & { orientation?: { lock?: (o: string) => Promise<void> } };
      if (window.innerWidth <= 960 && scr.orientation?.lock) {
        void scr.orientation.lock('any').catch(() => {});
      }
      const nowActive = Boolean(activeFullscreenEl());
      setIsFullscreen(nowActive);
      if (!nowActive) {
        setImmersiveMode(true);
        setFullscreenNotice('Fullscreen request did not activate; immersive mode enabled.');
      }
    } catch {
      setIsFullscreen(Boolean(activeFullscreenEl()));
      setImmersiveMode(true);
      setFullscreenNotice('Fullscreen rejected by browser; using immersive theater view.');
    }
  }, [targetRef]);

  const installApp = useCallback(async () => {
    if (!installPrompt) return false;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') setInstallPrompt(null);
    return res.outcome === 'accepted';
  }, [installPrompt]);

  return {
    isSupported,
    isFullscreen,
    immersiveMode,
    fullscreenNotice,
    canInstallApp: Boolean(installPrompt) && !isStandalone,
    isStandalone,
    toggleFullscreen,
    installApp,
  };
}
