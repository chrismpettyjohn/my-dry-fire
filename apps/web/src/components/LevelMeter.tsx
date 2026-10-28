import type {Mic} from '../audio/mic';
import {createSignal, onCleanup, Show} from 'solid-js';

const FLOOR_DB = -80;
const DECAY_DB_PER_FRAME = 1.5;

const pct = (db: number) => `${Math.max(0, Math.min(100, ((db - FLOOR_DB) / -FLOOR_DB) * 100))}%`;

export function LevelMeter(props: {mic: Mic; thresholdDb?: number}) {
  const [level, setLevel] = createSignal(FLOOR_DB);
  let pending = FLOOR_DB;
  let frame = 0;
  const off = props.mic.onFrame(f => {
    pending = Math.max(pending, f.peakDb);
  });
  const tick = () => {
    setLevel(l => Math.max(pending, l - DECAY_DB_PER_FRAME));
    pending = FLOOR_DB;
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  onCleanup(() => {
    off();
    cancelAnimationFrame(frame);
  });

  return (
    <div class="level" role="meter" aria-label="Microphone level" aria-valuemin={FLOOR_DB} aria-valuemax={0} aria-valuenow={Math.round(level())}>
      <span class="level-fill" classList={{over: props.thresholdDb != null && level() >= props.thresholdDb}} style={{width: pct(level())}} />
      <Show when={props.thresholdDb}>{t => <span class="level-mark" style={{left: pct(t())}} title="Shot threshold" />}</Show>
    </div>
  );
}
