import {Mic} from '../audio/mic';
import {secs} from '../lib/format';
import {useWeapons} from '../lib/weapons';
import {Glyph} from '../components/icons';
import {keepAwake} from '../lib/wakeLock';
import {api, useRealtime} from '../lib/client';
import {ShotList} from '../components/ShotList';
import {useEffect, useRef, useState} from 'react';
import {LevelMeter} from '../components/LevelMeter';
import {DELAYS, type DelayKey, setPref, usePrefs} from '../lib/prefs';
import {detectorLevels, roomTooLoud, signatureOf} from '../audio/calibration';
import {type DrillPhase, type DrillShot, runDrill, shotPicker} from '../audio/drill';
import {SHOT_COUNTS, type SessionDetail, type ShotInput, type TrainingStats, type Weapon} from '@dryfire/shared';
import {Button, Cell, EmptyState, IconTile, ListSection, PageHead, Segmented, Stat, StatGrid, useAction, useResource} from '@ex-operato/design-kit';

const SHOT_OPTIONS = SHOT_COUNTS.map(n => ({value: String(n), label: String(n)}));
const toShot = (s: DrillShot): ShotInput => ({timeMs: s.timeMs, peakDb: s.peakDb});
const DELAY_OPTIONS = (Object.keys(DELAYS) as DelayKey[]).map(k => ({value: k, label: DELAYS[k].label}));

function calibrationGap(w: Weapon) {
  if (!w.shot)
    return w.holster ? 'Calibrate the shot to train with this weapon.' : 'Calibrate the holster, then the shot, to train with this weapon.';
  if (!w.holster) return 'Calibrate the holster so drawing and holstering aren’t taken for shots.';
  if (roomTooLoud(w.room.noiseFloorDb, w.shot)) return 'The room was loud at the last check. Recheck it, or recalibrate the shot.';
  return null;
}

export default function Train() {
  const weapons = useWeapons(s => s.data);
  const prefs = usePrefs();
  const selected = weapons?.find(w => w.id === prefs.weapon) ?? weapons?.[0];
  const {data: stats, refetch: refetchStats} = useResource(selected?.id, id => api<TrainingStats>(`/stats?weaponId=${id}`));
  useRealtime('sessions', () => void refetchStats());

  const [mic, setMic] = useState<Mic | null>(null);
  const [phase, setPhase] = useState<DrillPhase | null>(null);
  const [shots, setShots] = useState<ShotInput[]>([]);
  const [total, setTotal] = useState(0);
  const [saved, setSaved] = useState<SessionDetail | null>(null);
  const {busy, error, run} = useAction();
  const controller = useRef<AbortController | undefined>(undefined);
  const heard = useRef<ShotInput[]>([]);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      controller.current?.abort();
    };
  }, []);

  const start = (weapon: Weapon) =>
    run(async () => {
      const shot = weapon.shot;
      if (!shot) return;
      const count = Number(prefs.shots);
      const delay = DELAYS[prefs.delay];
      setSaved(null);
      setShots((heard.current = []));
      setTotal(count);
      const m = await Mic.open();
      const ctrl = (controller.current = new AbortController());
      const release = keepAwake();
      const startedAt = new Date().toISOString();
      setMic(m);
      let result: ShotInput[];
      try {
        result = await runDrill(
          m,
          {
            levels: detectorLevels(weapon.room.noiseFloorDb, shot),
            noiseFloorDb: weapon.room.noiseFloorDb,
            shots: count,
            delayMinMs: delay.min,
            delayMaxMs: delay.max,
            picker: shotPicker(signatureOf(weapon.holster, shot), shot.minDrawMs),
            onPhase: setPhase,
            onShot: (_, s) => setShots((heard.current = [...heard.current, toShot(s)])),
          },
          ctrl.signal,
        )
          .then(list => list.map(toShot))
          .catch(e => {
            if (ctrl.signal.aborted) return heard.current;
            throw e;
          });
      } finally {
        m.close();
        release();
        setMic(null);
        setPhase(null);
        controller.current = undefined;
      }
      if (left.current || !result.length) return;
      setSaved(
        await api<SessionDetail>('/sessions', {body: {weaponId: weapon.id, startedAt, delayMinMs: delay.min, delayMaxMs: delay.max, shots: result}}),
      );
    });

  const removeShot = (session: SessionDetail, index: number) =>
    run(async () => setSaved(await api<SessionDetail>(`/sessions/${session.id}/shots/${index}`, {method: 'DELETE'})));

  const errorFoot = error && <span className="dk-error">{error}</span>;

  if (mic) {
    const lastTime = shots.at(-1)?.timeMs;
    const threshold = selected?.shot ? detectorLevels(selected.room.noiseFloorDb, selected.shot).thresholdDb : undefined;
    return (
      <div className="drill">
        <div className={`drill-light ${phase?.kind ?? 'waiting'}`} aria-live="assertive">
          <span className="drill-cue">{phase?.kind === 'fire' ? 'Fire!' : phase?.shot ? 'Reset, then wait for the beep' : 'Wait for the beep'}</span>
          <span className="drill-count">
            Shot {Math.min(total, (phase?.shot ?? 0) + 1)} of {total}
          </span>
        </div>
        <div className="drill-last">
          <span className="drill-last-value">{lastTime === undefined ? '—' : lastTime === null ? 'Missed' : `${secs(lastTime)}s`}</span>
          <span className="drill-last-label">Last shot</span>
        </div>
        <LevelMeter mic={mic} thresholdDb={threshold} />
        <ShotList shots={shots} total={total} />
        <Button block variant="gray" onClick={() => controller.current?.abort()}>
          {shots.length ? 'Stop and Save' : 'Stop'}
        </Button>
      </div>
    );
  }

  if (saved) {
    return (
      <div>
        <PageHead title="Session Complete" sub={saved.weaponName} />
        <StatGrid columns={2}>
          <Stat label="Average" value={secs(saved.avgMs)} unit="s" />
          <Stat label="Best" value={secs(saved.bestMs)} unit="s" tone="ok" />
        </StatGrid>
        <ShotList shots={saved.shots} onRemove={i => void removeShot(saved, i)} busy={busy} />
        {error && <p className="dk-error">{error}</p>}
        <div className="actions">
          <Button onClick={() => setSaved(null)}>Done</Button>
          <Button variant="gray" href="/history">
            History
          </Button>
        </div>
      </div>
    );
  }

  if (weapons && !weapons.length) {
    return (
      <EmptyState
        art={
          <IconTile color="orange" size={64}>
            {Glyph.target()}
          </IconTile>
        }
        title="Calibrate your first weapon"
        action={<Button href="/calibrate">Calibrate a Weapon</Button>}
      >
        MyDryFire listens for your dry fire click. Calibrating teaches it what your weapon sounds like in your room.
      </EmptyState>
    );
  }

  if (!selected) return null;
  const gap = calibrationGap(selected);

  return (
    <div>
      <PageHead title="Train" sub="Press play, wait for the beep, then draw and fire." />
      <ListSection foot={errorFoot}>
        <Cell
          title="Weapon"
          trailing={
            <select aria-label="Weapon" value={selected.id} disabled={busy} onChange={e => setPref('weapon', e.currentTarget.value)}>
              {weapons?.map(x => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          }
        />
        <Cell
          title="Shots"
          trailing={<Segmented label="Shots" value={prefs.shots} options={SHOT_OPTIONS} disabled={busy} onChange={v => setPref('shots', v)} />}
        />
        <Cell
          title="Delay before beep"
          trailing={
            <Segmented label="Delay before beep" value={prefs.delay} options={DELAY_OPTIONS} disabled={busy} onChange={v => setPref('delay', v)} />
          }
        />
      </ListSection>

      <button type="button" className="play" disabled={busy || !selected.shot} onClick={() => void start(selected)} aria-label="Start training">
        {Glyph.play()}
      </button>
      {gap && (
        <p className="calibrate-link">
          <span className="dk-tone-warn">{gap}</span> <a href={`/calibrate/${selected.id}`}>Calibrate {selected.name}</a>
        </p>
      )}

      {stats && (
        <StatGrid columns={3}>
          <Stat label="Average shot" value={secs(stats.avgMs)} unit="s" />
          <Stat label="Best shot" value={secs(stats.bestMs)} unit="s" />
          <Stat label="Sessions" value={stats.sessions} />
        </StatGrid>
      )}

      <p className="calibrate-link">
        <a href={`/calibrate/${selected.id}`}>Recalibrate {selected.name}</a> · <a href="/calibrate">Calibrate another weapon</a>
      </p>
    </div>
  );
}
