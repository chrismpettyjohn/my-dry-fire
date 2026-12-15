import type {Mic} from '../audio/mic';
import {useEffect, useState} from 'react';

const FLOOR_DB = -80;
const DECAY_DB_PER_FRAME = 1.5;

const pct = (db: number) => `${Math.max(0, Math.min(100, ((db - FLOOR_DB) / -FLOOR_DB) * 100))}%`;

export function LevelMeter(props: {mic: Mic; thresholdDb?: number}) {
  const {mic, thresholdDb} = props;
  const [level, setLevel] = useState(FLOOR_DB);

  useEffect(() => {
    let pending = FLOOR_DB;
    let frame = 0;
    const off = mic.onFrame(f => {
      pending = Math.max(pending, f.peakDb);
    });
    const tick = () => {
      const peak = pending;
      pending = FLOOR_DB;
      setLevel(l => Math.max(peak, l - DECAY_DB_PER_FRAME));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [mic]);

  const over = thresholdDb != null && level >= thresholdDb;
  return (
    <div className="level" role="meter" aria-label="Microphone level" aria-valuemin={FLOOR_DB} aria-valuemax={0} aria-valuenow={Math.round(level)}>
      <span className={over ? 'level-fill over' : 'level-fill'} style={{width: pct(level)}} />
      {!!thresholdDb && <span className="level-mark" style={{left: pct(thresholdDb)}} title="Shot threshold" />}
    </div>
  );
}
