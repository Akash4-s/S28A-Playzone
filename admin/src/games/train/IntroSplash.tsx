import { useEffect, useRef, useState } from 'react';
import { adminApi } from './api';
import { getSavedAudioMuted, playIntroRevealAudio, setSavedAudioMuted } from './audio';
import { Icon } from '../../shared/icons';
import './lobby/intro.css';

interface IntroSplashProps {
  onComplete: () => void;
}

const PRELOAD_IMAGES = [
  '/images/railverse-logo.jpg',
  '/images/railverse-logo-sm.jpg',
  '/images/ir-station-sunset.jpg',
  '/images/career-wap7.jpg',
  '/images/premium-vande.jpg',
];

function preloadImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = src;
  });
}

export function IntroSplash({ onComplete }: IntroSplashProps) {
  const [muted, setMuted] = useState<boolean>(() => getSavedAudioMuted());
  const [completedCount, setCompletedCount] = useState(0);
  const [stageLabel, setStageLabel] = useState('Initializing engine resources...');
  const [exiting, setExiting] = useState(false);

  const audioStopRef = useRef<() => void>(() => {});
  const audioTriggeredRef = useRef(false);
  const doneRef = useRef(false);
  const totalTasks = 9; // 1 fonts + 5 branding/corridor images + 3 station/career API warmups

  const pct = Math.min(100, Math.round((completedCount / totalTasks) * 100));

  useEffect(() => {
    // Attempt cinematic audio softly (only plays if not muted and browser permits)
    if (!audioTriggeredRef.current && !muted) {
      audioTriggeredRef.current = true;
      audioStopRef.current = playIntroRevealAudio(muted);
    }
    return () => {
      audioStopRef.current();
    };
  }, [muted]);

  useEffect(() => {
    let alive = true;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const minCinematicMs = reducedMotion ? 320 : 2850;
    const minCinematicPromise = new Promise<void>((r) => window.setTimeout(r, minCinematicMs));

    const bump = (label: string) => {
      if (!alive) return;
      setCompletedCount((prev) => Math.min(totalTasks, prev + 1));
      setStageLabel(label);
    };

    const tasks: Array<Promise<unknown>> = [
      (document.fonts?.ready ?? Promise.resolve()).finally(() => bump('Typography & fonts ready')),
      ...PRELOAD_IMAGES.map((src, idx) =>
        preloadImage(src).finally(() =>
          bump(`Loading Railverse branding & scenes (${idx + 1}/${PRELOAD_IMAGES.length})`),
        ),
      ),
      adminApi
        .searchIndiaStations('NDLS')
        .catch(() => null)
        .finally(() => bump('Loading origin corridor stations')),
      adminApi
        .searchIndiaStations('ASR')
        .catch(() => null)
        .finally(() => bump('Loading terminal corridor stations')),
      adminApi
        .getCareerProfile('pilot-browser')
        .catch(() => null)
        .finally(() => bump('Syncing Career & pilot profile')),
    ];

    Promise.all([Promise.allSettled(tasks), minCinematicPromise]).then(() => {
      if (!alive || doneRef.current) return;
      doneRef.current = true;
      setStageLabel('Corridor ready');
      setExiting(true);
      window.setTimeout(() => {
        if (alive) onComplete();
      }, reducedMotion ? 160 : 520);
    });

    return () => {
      alive = false;
    };
  }, [onComplete]);

  function handleUserInteractAudio() {
    if (muted || audioTriggeredRef.current) return;
    audioTriggeredRef.current = true;
    audioStopRef.current = playIntroRevealAudio(false);
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setSavedAudioMuted(next);
    if (next) {
      audioStopRef.current();
    } else {
      audioTriggeredRef.current = true;
      audioStopRef.current = playIntroRevealAudio(false);
    }
  }

  return (
    <div
      className={`rv-intro ${exiting ? 'is-exiting' : ''}`}
      onPointerDown={handleUserInteractAudio}
      role="status"
      aria-live="polite"
      aria-label="RAILVERSE INDIA loading intro"
    >
      {/* Step 1: Realistic corridor background & track lighting */}
      <div className="rv-bg" aria-hidden="true" />
      <div className="rv-scrim" aria-hidden="true" />
      <div className="rv-particles" aria-hidden="true" />
      <div className="rv-tracks" aria-hidden="true">
        <div className="rv-rail left" />
        <div className="rv-rail right" />
        <div className="rv-rail-glow" />
      </div>

      {/* Sound toggle (respects saved preference & autoplay) */}
      <button
        type="button"
        className="rv-audio-btn"
        onClick={(e) => {
          e.stopPropagation();
          toggleMute();
        }}
        title={muted ? 'Unmute intro & game audio' : 'Mute intro & game audio'}
      >
        <Icon name={muted ? 'mute' : 'volume'} size={15} />
        <span>{muted ? 'Muted' : 'Sound On'}</span>
      </button>

      {/* Steps 2, 3, 4: Logo, Tagline & Genuine Measured Progress */}
      <div className="rv-center">
        <div className="rv-logo-stage">
          <span className="rv-glow-saffron" aria-hidden="true" />
          <span className="rv-glow-blue" aria-hidden="true" />
          <div className="rv-logo-frame">
            <img src="/images/railverse-logo.jpg" alt="RAILVERSE INDIA Official Logo" />
          </div>
        </div>

        <div className="rv-tagline">
          <h1>RAILVERSE INDIA</h1>
          <p>THE ULTIMATE INDIAN RAILWAY SIMULATOR</p>
        </div>

        <div className="rv-loader-wrap">
          <div
            className="rv-progress-track"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="rv-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="rv-progress-meta">
            <span>{stageLabel}</span>
            <span>{pct}%</span>
          </div>
        </div>
      </div>

      <div className="rv-dev-credit">Developed by AK</div>
    </div>
  );
}
