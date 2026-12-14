import {api} from '../lib/api';
import {Mic} from '../audio/mic';
import {secs} from '../lib/format';
import {weapons} from '../lib/weapons';
import {Glyph} from '../components/icons';
import {keepAwake} from '../lib/wakeLock';
import {onRealtime} from '../lib/realtime';
import {ShotList} from '../components/ShotList';
import {LevelMeter} from '../components/LevelMeter';
import {detectorLevels, roomTooLoud, signatureOf} from '../audio/calibration';
import {type DrillPhase, type DrillShot, runDrill, shotPicker} from '../audio/drill';
import {createResource, createSignal, For, Match, onCleanup, Show, Switch} from 'solid-js';
import {SHOT_COUNTS, type SessionDetail, type ShotInput, type TrainingStats, type Weapon} from '@dryfire/shared';
import {DELAYS, type DelayKey, delayPref, setDelayPref, setShotsPref, setWeaponPref, shotsPref, weaponPref} from '../lib/prefs';
import {Button, Cell, createAction, EmptyState, IconTile, ListSection, PageHead, Segmented, Stat, StatGrid} from '@ex-operato/design-kit';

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
  const selected = () => weapons()?.find(w => w.id === weaponPref()) ?? weapons()?.[0];
  const [stats, {refetch: refetchStats}] = createResource(
    () => selected()?.id,
    id => api<TrainingStats>(`/stats?weaponId=${id}`),
  );
  onRealtime('sessions', () => void refetchStats());

  const [mic, setMic] = createSignal<Mic | null>(null);
  const [phase, setPhase] = createSignal<DrillPhase | null>(null);
  const [shots, setShots] = createSignal<ShotInput[]>([]);
  const [total, setTotal] = createSignal(0);
  const [saved, setSaved] = createSignal<SessionDetail | null>(null);
  const {busy, error, run} = createAction();
  let controller: AbortController | undefined;
  let left = false;
  onCleanup(() => {
    left = true;
    controller?.abort();
  });

  const start = (weapon: Weapon) =>
    run(async () => {
      const shot = weapon.shot;
      if (!shot) return;
      const count = Number(shotsPref());
      const delay = DELAYS[delayPref()];
      setSaved(null);
      setShots([]);
      setTotal(count);
      const m = await Mic.open();
      const ctrl = (controller = new AbortController());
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
            onShot: (_, s) => setShots(list => [...list, toShot(s)]),
          },
          ctrl.signal,
        )
          .then(list => list.map(toShot))
          .catch(e => {
            if (ctrl.signal.aborted) return shots();
            throw e;
          });
      } finally {
        m.close();
        release();
        setMic(null);
        setPhase(null);
        controller = undefined;
      }
      if (left || !result.length) return;
      setSaved(
        await api<SessionDetail>('/sessions', {body: {weaponId: weapon.id, startedAt, delayMinMs: delay.min, delayMaxMs: delay.max, shots: result}}),
      );
    });

  const lastTime = () => shots().at(-1)?.timeMs;
  const threshold = () => {
    const w = selected();
    return w?.shot ? detectorLevels(w.room.noiseFloorDb, w.shot).thresholdDb : undefined;
  };

  const removeShot = (session: SessionDetail, index: number) =>
    run(async () => setSaved(await api<SessionDetail>(`/sessions/${session.id}/shots/${index}`, {method: 'DELETE'})));

  return (
    <div>
      <Switch>
        <Match when={mic()}>
          {m => (
            <div class="drill">
              <div class={`drill-light ${phase()?.kind ?? 'waiting'}`} aria-live="assertive">
                <span class="drill-cue">
                  {phase()?.kind === 'fire' ? 'Fire!' : phase()?.shot ? 'Reset, then wait for the beep' : 'Wait for the beep'}
                </span>
                <span class="drill-count">
                  Shot {Math.min(total(), (phase()?.shot ?? 0) + 1)} of {total()}
                </span>
              </div>
              <div class="drill-last">
                <span class="drill-last-value">{lastTime() === undefined ? '—' : lastTime() === null ? 'Missed' : `${secs(lastTime())}s`}</span>
                <span class="drill-last-label">Last shot</span>
              </div>
              <LevelMeter mic={m()} thresholdDb={threshold()} />
              <ShotList shots={shots()} total={total()} />
              <Button block variant="gray" onClick={() => controller?.abort()}>
                {shots().length ? 'Stop and Save' : 'Stop'}
              </Button>
            </div>
          )}
        </Match>

        <Match when={saved()}>
          {s => (
            <>
              <PageHead title="Session Complete" sub={s().weaponName} />
              <StatGrid columns={2}>
                <Stat label="Average" value={secs(s().avgMs)} unit="s" />
                <Stat label="Best" value={secs(s().bestMs)} unit="s" tone="ok" />
              </StatGrid>
              <ShotList shots={s().shots} onRemove={i => void removeShot(s(), i)} busy={busy()} />
              <Show when={error()}>{e => <p class="dk-error">{e()}</p>}</Show>
              <div class="actions">
                <Button onClick={() => setSaved(null)}>Done</Button>
                <Button variant="gray" href="/history">
                  History
                </Button>
              </div>
            </>
          )}
        </Match>

        <Match when={weapons() && !weapons()!.length}>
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
        </Match>

        <Match when={selected()}>
          {w => (
            <>
              <PageHead title="Train" sub="Press play, wait for the beep, then draw and fire." />
              <ListSection foot={<Show when={error()}>{e => <span class="dk-error">{e()}</span>}</Show>}>
                <Cell
                  title="Weapon"
                  trailing={
                    <select aria-label="Weapon" value={w().id} disabled={busy()} onChange={e => setWeaponPref(e.currentTarget.value)}>
                      <For each={weapons()}>{x => <option value={x.id}>{x.name}</option>}</For>
                    </select>
                  }
                />
                <Cell
                  title="Shots"
                  trailing={<Segmented label="Shots" value={shotsPref()} options={SHOT_OPTIONS} disabled={busy()} onChange={setShotsPref} />}
                />
                <Cell
                  title="Delay before beep"
                  trailing={
                    <Segmented label="Delay before beep" value={delayPref()} options={DELAY_OPTIONS} disabled={busy()} onChange={setDelayPref} />
                  }
                />
              </ListSection>

              <button type="button" class="play" disabled={busy() || !w().shot} onClick={() => void start(w())} aria-label="Start training">
                {Glyph.play()}
              </button>
              <Show when={calibrationGap(w())}>
                {gap => (
                  <p class="calibrate-link">
                    <span class="dk-tone-warn">{gap()}</span> <a href={`/calibrate/${w().id}`}>Calibrate {w().name}</a>
                  </p>
                )}
              </Show>

              <Show when={stats()}>
                {st => (
                  <StatGrid columns={3}>
                    <Stat label="Average shot" value={secs(st().avgMs)} unit="s" />
                    <Stat label="Best shot" value={secs(st().bestMs)} unit="s" />
                    <Stat label="Sessions" value={st().sessions} />
                  </StatGrid>
                )}
              </Show>

              <p class="calibrate-link">
                <a href={`/calibrate/${w().id}`}>Recalibrate {w().name}</a> · <a href="/calibrate">Calibrate another weapon</a>
              </p>
            </>
          )}
        </Match>
      </Switch>
    </div>
  );
}
