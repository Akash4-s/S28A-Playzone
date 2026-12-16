import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../shared/icons';
import { navigate } from '../shared/router';
import { GameArt } from './GameArt';
import { PlayZoneShell, useCareer } from './PlayZoneShell';
import { canPlay, GAMES, getGame, type GameDef } from './registry';
import './gameHub.css';

const SEL_KEY = 'railverse.hub.selected';
const FEATURE_ICON: Record<GameDef['features'][number]['icon'], IconName> = {
  gamepad: 'gamepad', map: 'map', award: 'award', signal: 'signal', gauge: 'gauge', train: 'train',
};

function Cover({ g }: { g: GameDef }) {
  return g.art === 'image' ? <img src={g.cover} alt="" loading="lazy" /> : <GameArt kind={g.art} accent={g.accent} />;
}

/** Splits "Headline sentence! Rest of the text." into [headline, rest]. */
function splitDescription(text: string): [string, string] {
  const m = text.match(/^(.+?[.!?])\s+(.*)$/);
  return m ? [m[1], m[2]] : [text, ''];
}

export function GameHub() {
  const [selectedId, setSelectedId] = useState<string>(() => {
    try { return window.localStorage.getItem(SEL_KEY) || GAMES[0].id; } catch { return GAMES[0].id; }
  });
  const { career } = useCareer();
  const [moreBelow, setMoreBelow] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const selected = getGame(selectedId);
  const available = selected.status === 'AVAILABLE';
  const playable = canPlay(selected); // Coming Soon games are playable only on localhost
  const [headline, rest] = splitDescription(selected.description);

  useEffect(() => {
    const prev = document.title;
    document.title = 'S28A PlayZone — Choose your game';
    return () => { document.title = prev; };
  }, []);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('.gh-item.sel')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [selectedId]);

  // show a "more below" chevron while the sidebar list can still scroll down
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const check = () => setMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 12 && el.scrollHeight > el.clientHeight + 4);
    check();
    el.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => { el.removeEventListener('scroll', check); window.removeEventListener('resize', check); };
  }, []);

  const select = (g: GameDef) => {
    setSelectedId(g.id);
    try { window.localStorage.setItem(SEL_KEY, g.id); } catch { /* ignore */ }
  };
  /** True if the URL answers within 5 s (opaque no-cors probe: only network failure/timeout counts as down). */
  const reachable = async (url: string) => { const ctl = new AbortController(); const t = window.setTimeout(() => ctl.abort(), 5000); try { await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: ctl.signal }); return true; } catch { return false; } finally { window.clearTimeout(t); } };
  const launch = async (g: GameDef) => {
    if (g.externalUrl && g.status === 'AVAILABLE') { const url = g.fallbackUrl && !(await reachable(g.externalUrl)) ? g.fallbackUrl : g.externalUrl; window.location.assign(url); }
    else navigate(g.route);
  };
  const play = () => { if (playable) launch(selected); };

  return (
    <PlayZoneShell career={career} rail={false}>
      <main className="gh-main">
        <aside className="gh-side" aria-label="Available games">
          <div className="gh-side-head">
            <h2><Icon name="gamepad" size={30} /> Available Games</h2>
            <span className="gh-count">{GAMES.length} {GAMES.length === 1 ? 'Game' : 'Games'}</span>
          </div>
          <div className="gh-list" ref={listRef} role="listbox" aria-label="Games">
            {GAMES.map((g) => {
              const sel = g.id === selected.id;
              const ok = g.status === 'AVAILABLE';
              return (
                <button
                  key={g.id}
                  type="button"
                  role="option"
                  aria-selected={sel}
                  className={`gh-item ${sel ? 'sel' : ''} ${ok ? '' : 'soon'}`}
                  onClick={() => select(g)}
                  onDoubleClick={() => { select(g); if (canPlay(g)) launch(g); }}
                >
                  <span className="gh-thumb"><Cover g={g} /></span>
                  <span className="gh-item-txt">
                    <strong>{g.name}</strong>
                    <small>{g.short}</small>
                  </span>
                  <span className={`gh-pill ${ok ? 'ok' : ''}`}>{ok ? <><Icon name="play" size={12} /> Available</> : <><Icon name="clock" size={14} /> Coming Soon</>}</span>
                  {sel && <span className="gh-check" aria-hidden="true"><Icon name="check" size={20} /></span>}
                </button>
              );
            })}
          </div>
          {moreBelow && <div className="gh-more" aria-hidden="true"><Icon name="chevDown" size={26} /></div>}
        </aside>

        <section className="gh-detail" key={selected.id} style={{ ['--accent' as string]: selected.accent }} aria-live="polite">
          <div className="gh-stage">
            <div className="gh-hero">
              <Cover g={selected} />
              {selected.credit && <span className="gh-credit">{selected.credit}</span>}
            </div>
            <svg className="gh-slash" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="100" y1="0" x2="86" y2="100" /></svg>
            <div className="gh-info">
              <span className={`gh-status ${available ? 'ok' : ''}`}><i /> {available ? 'Available' : 'Coming Soon'}</span>
              <div className="gh-title-row"><span className="gh-title-ico"><Icon name={selected.id === 'train' ? 'train' : 'route'} size={54} /></span><h2>{selected.name}</h2></div>
              <p className="gh-headline">{headline}</p>
              <i className="gh-swoosh" aria-hidden="true" />
              {rest && <p className="gh-desc">{rest}</p>}
              <div className="gh-features">
                {selected.features.map((f) => (
                  <div key={f.label}><Icon name={FEATURE_ICON[f.icon]} size={38} /><span>{f.label}</span></div>
                ))}
              </div>
            </div>
          </div>
          <div className="gh-about">
            <div className="gh-about-txt">
              <h3><Icon name="info" size={26} /> About This Game</h3>
              <p>{selected.about}</p>
            </div>
            <button type="button" className={`gh-play ${playable ? '' : 'soon'} ${!available && playable ? 'dev' : ''}`} disabled={!playable} onClick={play} title={!available && playable ? 'Dev preview — only enabled on localhost' : undefined}>
              {playable ? <><Icon name="play" size={28} /><span>{available ? 'Play Game' : 'Play (Dev Preview)'}</span><Icon name="chevronRight" size={24} /></> : <><Icon name="lock" size={22} /><span>Coming Soon</span></>}
            </button>
          </div>
        </section>
      </main>
    </PlayZoneShell>
  );
}
