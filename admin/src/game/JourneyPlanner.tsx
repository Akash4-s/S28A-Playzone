import { useEffect, useRef, useState } from 'react';
import { adminApi } from '../api';
import type { IndiaTrainItem, StationMeta } from '../types';

interface StationPickerProps {
  label: string;
  value: StationMeta | null;
  onPick: (s: StationMeta) => void;
}

function StationPicker({ label, value, onPick }: StationPickerProps) {
  const [text, setText] = useState('');
  const [items, setItems] = useState<StationMeta[]>([]);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (value) setText(`${value.name} (${value.stationCode})`);
  }, [value]);

  useEffect(() => {
    const q = text.trim();
    if (!open || q.length < 2) {
      setItems([]);
      return;
    }
    const mine = ++seq.current;
    const t = window.setTimeout(() => {
      adminApi
        .searchIndiaStations(q)
        .then((r) => {
          if (mine === seq.current) {
            setItems(r.items);
            setFailed(r.items.length === 0 ? 'No station found' : null);
          }
        })
        .catch((e: Error) => {
          if (mine === seq.current) setFailed(`Station search failed: ${e.message}`);
        });
    }, 180);
    return () => window.clearTimeout(t);
  }, [text, open]);

  return (
    <div className="picker">
      <label className="picker-label">{label}</label>
      <input
        className="picker-input"
        value={text}
        placeholder="Type station name or code…"
        onFocus={(e) => {
          setOpen(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
      />
      {open && failed && items.length === 0 && text.trim().length >= 2 && (
        <div className="suggest">
          <div className="suggest-item" style={{ cursor: 'default' }}>{failed}</div>
        </div>
      )}
      {open && items.length > 0 && (
        <div className="suggest">
          {items.map((s) => (
            <button
              key={s.stationCode}
              type="button"
              className="suggest-item"
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(s);
                setOpen(false);
              }}
            >
              <strong>{s.stationCode}</strong> {s.name}
              <span className="suggest-meta">
                {s.state ? `${s.state} • ` : ''}
                {s.platformCount} PF{s.platformCountSource === 'ESTIMATED_FROM_TRAFFIC' ? ' (est.)' : ''}
              </span>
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
  onBoard: (s: StationMeta) => void;
  onDest: (s: StationMeta) => void;
  onSwap: () => void;
  onSelectTrain: (trainNumber: string) => void;
  onTrainsLoaded: (trains: IndiaTrainItem[]) => void;
}

export function JourneyPlanner({ board, dest, selectedTrain, onBoard, onDest, onSwap, onSelectTrain, onTrainsLoaded }: JourneyPlannerProps) {
  const [trains, setTrains] = useState<IndiaTrainItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (!board || !dest) return;
    if (board.stationCode === dest.stationCode) {
      setTrains([]);
      setErr('Boarding and destination station are the same.');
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
      .catch((e: Error) => live && setErr(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board?.stationCode, dest?.stationCode]);

  const f = filter.trim().toLowerCase();
  const shown = f ? trains.filter((t) => t.trainNumber.includes(f) || t.name.toLowerCase().includes(f)) : trains;
  const dur = (m?: number) => (m === undefined ? '' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);

  return (
    <div className="planner">
      <div className="planner-row">
        <StationPicker label="Boarding Station" value={board} onPick={onBoard} />
        <button type="button" className="btn planner-swap" title="Swap stations" onClick={onSwap}>
          ⇄
        </button>
        <StationPicker label="Destination Station" value={dest} onPick={onDest} />
      </div>

      <div className="planner-head">
        <h3 style={{ margin: 0 }}>
          Trains {board && dest ? `${board.stationCode} → ${dest.stationCode}` : ''} {trains.length > 0 && <span className="muted">({trains.length})</span>}
        </h3>
        <input className="picker-input planner-filter" placeholder="Filter by number / name" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      {loading && <div className="muted">Searching trains…</div>}
      {err && !loading && <div className="muted">{err}</div>}
      <div className="train-list">
        {shown.map((t) => (
          <button
            key={t.trainNumber}
            type="button"
            className={`train-row ${selectedTrain === t.trainNumber ? 'selected' : ''}`}
            onClick={() => onSelectTrain(t.trainNumber)}
          >
            <span className="train-num">{t.trainNumber}</span>
            <span className="train-name">
              {t.name} <span className="train-type">{t.type || '—'}</span>
            </span>
            <span className="train-times">
              {t.boardingTime} → {t.arrivalTime}
              {t.dayOffset ? ` (+${t.dayOffset}d)` : ''}
            </span>
            <span className="train-meta">
              {dur(t.durationMinutes)} • {t.distanceKm} km • {t.halts} halts
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
