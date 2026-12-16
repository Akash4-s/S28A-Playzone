import { useEffect, useId, useRef, useState } from 'react';
import { adminApi } from './api';
import { Icon } from '../../shared/icons';
import type { IndiaJourney, IndiaTrainItem, StationMeta } from './types';

interface StationPickerProps {
  label: string;
  icon: 'station' | 'flag';
  value: StationMeta | null;
  onPick: (s: StationMeta) => void;
}

function StationPicker({ label, icon, value, onPick }: StationPickerProps) {
  const [text, setText] = useState('');
  const [items, setItems] = useState<StationMeta[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [hiIdx, setHiIdx] = useState(0);
  const seq = useRef(0);
  const inputId = useId();
  const listId = useId();

  useEffect(() => {
    if (value) setText(`${value.name} (${value.stationCode})`);
  }, [value]);

  useEffect(() => {
    const q = text.trim();
    if (!open || q.length < 2) {
      setItems([]);
      setSearching(false);
      return;
    }
    const mine = ++seq.current;
    setSearching(true);
    const t = window.setTimeout(() => {
      adminApi
        .searchIndiaStations(q)
        .then((r) => {
          if (mine !== seq.current) return;
          setItems(r.items);
          setHiIdx(0);
          setFailed(r.items.length === 0 ? 'No matching station found' : null);
        })
        .catch((e: Error) => {
          if (mine === seq.current) setFailed(`Station search failed: ${e.message}`);
        })
        .finally(() => {
          if (mine === seq.current) setSearching(false);
        });
    }, 170);
    return () => window.clearTimeout(t);
  }, [text, open]);

  const choose = (s: StationMeta) => {
    onPick(s);
    setText(`${s.name} (${s.stationCode})`);
    setOpen(false);
  };

  return (
    <div className="lb-picker">
      <label className="lb-picker-lbl" htmlFor={inputId}>
        <Icon name={icon} size={15} />
        <span>{label}</span>
      </label>
      <div className="lb-input-box">
        <input
          id={inputId}
          role="combobox"
          aria-expanded={open && (items.length > 0 || Boolean(failed))}
          aria-controls={listId}
          aria-autocomplete="list"
          value={text}
          placeholder="Search station name or code..."
          onFocus={(e) => {
            setOpen(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setFailed(null);
          }}
          onKeyDown={(e) => {
            if (!open || items.length === 0) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHiIdx((i) => (i + 1) % items.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHiIdx((i) => (i - 1 + items.length) % items.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              choose(items[hiIdx] ?? items[0]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 160)}
        />
      </div>
      {open && text.trim().length >= 2 && (searching || (failed && items.length === 0)) && (
        <div className="lb-suggest" id={listId} role="listbox">
          <div className="lb-suggest-item" aria-disabled="true">
            {searching ? 'Searching stations...' : failed}
          </div>
        </div>
      )}
      {open && items.length > 0 && (
        <div className="lb-suggest" id={listId} role="listbox">
          {items.map((s, idx) => (
            <button
              key={s.stationCode}
              type="button"
              role="option"
              aria-selected={idx === hiIdx}
              className={`lb-suggest-item ${idx === hiIdx ? 'active' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(s);
              }}
            >
              <span>
                <strong>{s.stationCode}</strong> · {s.name}
              </span>
              <small>
                {s.state ? `${s.state} · ` : ''}
                {s.platformCount} PF{s.platformCountSource === 'ESTIMATED_FROM_TRAFFIC' ? ' (est.)' : ''}
              </small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface JourneyPlannerProps {
  board: StationMeta | null;
  dest: StationMeta | null;
  selectedTrain: string;
  journey?: IndiaJourney | null;
  platformOf?: (trainNumber: string, code: string, platformCount: number) => number;
  onBoard: (s: StationMeta) => void;
  onDest: (s: StationMeta) => void;
  onSwap: () => void;
  onSelectTrain: (trainNumber: string) => void;
  onTrainsLoaded: (trains: IndiaTrainItem[]) => void;
}

export function JourneyPlanner({
  board,
  dest,
  selectedTrain,
  journey,
  platformOf,
  onBoard,
  onDest,
  onSwap,
  onSelectTrain,
  onTrainsLoaded,
}: JourneyPlannerProps) {
  const [trains, setTrains] = useState<IndiaTrainItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [viewTab, setViewTab] = useState<'TRAINS' | 'STOPS'>('TRAINS');

  useEffect(() => {
    if (!board || !dest) return;
    if (board.stationCode === dest.stationCode) {
      setTrains([]);
      setErr('Boarding and destination stations must be different.');
      return;
    }
    let live = true;
    setLoading(true);
    setErr(null);
    adminApi
      .searchIndiaTrains(board.stationCode, dest.stationCode)
      .then((r) => {
        if (!live) return;
        setTrains(r.items);
        onTrainsLoaded(r.items);
        if (r.items.length === 0) setErr('No direct train found between these stations in the dataset.');
      })
      .catch((e: Error) => {
        if (live) setErr(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board?.stationCode, dest?.stationCode]);

  const f = filter.trim().toLowerCase();
  const shown = f
    ? trains.filter((t) => t.trainNumber.toLowerCase().includes(f) || t.name.toLowerCase().includes(f))
    : trains;
  const dur = (m?: number) => (m === undefined ? '--' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);

  return (
    <div className="lb-planner">
      <div className="lb-station-pair">
        <StationPicker label="Boarding Station" icon="station" value={board} onPick={onBoard} />
        <button
          type="button"
          className="lb-swap-btn"
          title="Swap boarding and destination stations"
          aria-label="Swap boarding and destination stations"
          disabled={!board || !dest}
          onClick={onSwap}
        >
          <Icon name="swap" size={18} />
        </button>
        <StationPicker label="Destination Station" icon="flag" value={dest} onPick={onDest} />
      </div>

      <div className="lb-list-bar">
        <div className="lb-list-tabs" role="tablist" aria-label="Journey details view">
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'TRAINS'}
            className={`lb-tab-chip ${viewTab === 'TRAINS' ? 'on' : ''}`}
            onClick={() => setViewTab('TRAINS')}
          >
            <Icon name="train" size={15} />
            <span>
              Trains {board && dest ? `${board.stationCode} → ${dest.stationCode}` : ''} ({trains.length})
            </span>
          </button>
          {journey && (
            <button
              type="button"
              role="tab"
              aria-selected={viewTab === 'STOPS'}
              className={`lb-tab-chip ${viewTab === 'STOPS' ? 'on' : ''}`}
              onClick={() => setViewTab('STOPS')}
            >
              <Icon name="pin" size={15} />
              <span>Stops ({journey.timetable.stops.length})</span>
            </button>
          )}
        </div>

        {viewTab === 'TRAINS' && (
          <div className="lb-input-box with-icon lb-filter-wrap">
            <span className="lb-input-ico">
              <Icon name="search" size={15} />
            </span>
            <input
              type="search"
              placeholder="Filter by number / name"
              aria-label="Filter trains by number or name"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className="lb-train-scroll">
        {viewTab === 'TRAINS' ? (
          <>
            {loading && <div className="lb-empty">Searching trains between {board?.stationCode} and {dest?.stationCode}...</div>}
            {!loading && err && <div className="lb-empty">{err}</div>}
            {!loading && !err && shown.length === 0 && (
              <div className="lb-empty">No trains match &ldquo;{filter}&rdquo;.</div>
            )}
            {!loading &&
              shown.map((t) => (
                <button
                  key={t.trainNumber}
                  type="button"
                  className={`lb-train-row ${selectedTrain === t.trainNumber ? 'selected' : ''}`}
                  aria-pressed={selectedTrain === t.trainNumber}
                  onClick={() => onSelectTrain(t.trainNumber)}
                >
                  <span className="lb-tr-num">{t.trainNumber}</span>
                  <span className="lb-tr-name">
                    <span>{t.name}</span>
                    {t.type && <span className="lb-type-badge">{t.type}</span>}
                  </span>
                  <span className="lb-tr-meta">
                    {dur(t.durationMinutes)} · {t.distanceKm} km · {t.halts ?? 0} halts
                  </span>
                  <span className="lb-tr-times">
                    {t.boardingTime ?? '--:--'} → {t.arrivalTime ?? '--:--'}
                    {t.dayOffset ? ` (+${t.dayOffset}d)` : ''}
                  </span>
                  <span className="lb-tr-chev" aria-hidden="true">
                    <Icon name="chevronRight" size={15} />
                  </span>
                </button>
              ))}
          </>
        ) : (
          journey && (
            <div>
              {journey.timetable.stops.map((st) => {
                const stMeta = journey.stations[st.stationCode];
                const pfCount = stMeta?.platformCount ?? 1;
                const pf = platformOf ? platformOf(journey.train.trainNumber, st.stationCode, pfCount) : 1;
                return (
                  <div key={st.sequence} className="lb-stop-row">
                    <span>
                      {st.sequence}. <strong>{st.stationCode}</strong> {stMeta?.name ?? ''} · <small>PF {pf}/{pfCount}</small>
                    </span>
                    <span>
                      {st.arrival ?? 'Start'} / {st.departure ?? 'End'}
                      {st.dayOffset ? ` (+${st.dayOffset}d)` : ''}
                    </span>
                    <small>{st.distanceFromOriginKm} km</small>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      <div className="lb-journey-foot">
        {journey ? (
          <>
            <span>
              <strong>{journey.train.trainNumber} {journey.train.officialName}</strong> · {journey.timetable.stops.length} stops ·{' '}
              {journey.timetable.totalDistanceKm} km · {journey.formation.vehicles.length}-car consist
            </span>
            <span title="datameet/railways open data (CC0, c.2015-16); platform counts estimated where unverified">
              CC0 Rail Data · Simulated PF
            </span>
          </>
        ) : (
          <span>Select boarding, destination, and a train to prepare route graph.</span>
        )}
      </div>
    </div>
  );
}
