import {api} from '../lib/api';
import {Mic} from '../audio/mic';
import {db, secs} from '../lib/format';
import {setWeaponPref} from '../lib/prefs';
import type {DrillPhase} from '../audio/drill';
import {LevelMeter} from '../components/LevelMeter';
import {refetchWeapons, weapons} from '../lib/weapons';
import {useNavigate, useParams} from '@solidjs/router';
import {createSignal, For, Match, onCleanup, Show, Switch} from 'solid-js';
import {CALIBRATION_DRAWS, CALIBRATION_SHOTS, type Calibration, type Weapon} from '@dryfire/shared';
import {Button, Cell, createAction, ListSection, PageHead, Stat, StatGrid} from '@ex-operato/design-kit';
import {
  deriveCalibration,
  type HeardDraw,
  type HeardShot,
  listenForDraws,
  listenForShots,
  measureNoiseFloor,
  QUIET_S,
  separation,
  withDraws,
} from '../audio/calibration';

type Step = 'name' | 'quiet' | 'shots' | 'draws' | 'review';
type Separation = ReturnType<typeof separation>;

export default function Calibrate() {
  const params = useParams<{id?: string}>();
  const nav = useNavigate();
  const existing = () => (params.id ? weapons()?.find(w => w.id === params.id) : undefined);

  const [name, setName] = createSignal('');
  const [step, setStep] = createSignal<Step>('name');
  const [mic, setMic] = createSignal<Mic | null>(null);
  const [floor, setFloor] = createSignal<number | null>(null);
  const [heard, setHeard] = createSignal<HeardShot[]>([]);
  const [draws, setDraws] = createSignal<HeardDraw[]>([]);
  const [phase, setPhase] = createSignal<DrillPhase | null>(null);
  const [result, setResult] = createSignal<Calibration | null>(null);
  const [told, setTold] = createSignal<Separation | null>(null);
  const {busy, error, setError, run} = createAction();
  let controller: AbortController | undefined;
  let skipDraws: AbortController | undefined;

  const stop = () => {
    skipDraws = undefined;
    controller?.abort();
    controller = undefined;
    mic()?.close();
    setMic(null);
  };
  onCleanup(stop);

  const begin = async () => {
    if (controller) return;
    if (!existing() && !name().trim()) return setError('Give the weapon a name');
    setError('');
    setHeard([]);
    setDraws([]);
    setResult(null);
    setTold(null);
    setPhase(null);
    const ctrl = (controller = new AbortController());
    try {
      const m = await Mic.open();
      if (ctrl.signal.aborted) return m.close();
      setMic(m);
      setStep('quiet');
      const noise = await measureNoiseFloor(m, ctrl.signal);
      setFloor(noise);
      setStep('shots');
      const shots = await listenForShots(m, noise, CALIBRATION_SHOTS, {phase: setPhase, shot: d => setHeard(h => [...h, d])}, ctrl.signal);
      const fromReady = deriveCalibration(noise, shots);
      setPhase(null);
      setStep('draws');
      const skip = (skipDraws = new AbortController());
      const both = AbortSignal.any([ctrl.signal, skip.signal]);
      await listenForDraws(m, fromReady, CALIBRATION_DRAWS, {phase: setPhase, shot: d => setDraws(h => [...h, d])}, both).catch((e: unknown) => {
        if (ctrl.signal.aborted || !skip.signal.aborted) throw e;
      });
      const cal = withDraws(fromReady, shots, draws());
      setResult(cal);
      setTold(draws().length ? separation(cal.sound, shots, draws()) : null);
      setStep('review');
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
      setStep('name');
    } finally {
      if (controller === ctrl) stop();
    }
  };

  const progress = () => (step() === 'draws' ? draws().length : heard().length);

  const cancel = () => {
    stop();
    setStep('name');
  };

  const save = (calibration: Calibration) =>
    run(async () => {
      const w = existing();
      const saved = w
        ? await api<Weapon>(`/weapons/${w.id}`, {method: 'PUT', body: {calibration}})
        : await api<Weapon>('/weapons', {body: {name: name().trim(), calibration}});
      await refetchWeapons();
      setWeaponPref(saved.id);
      nav('/', {replace: true});
    });

  return (
    <div>
      <PageHead title={existing() ? `Recalibrate ${existing()!.name}` : 'Calibrate a Weapon'} />
      <Switch>
        <Match when={step() === 'name'}>
          <Show when={!existing()}>
            <ListSection title="Weapon">
              <Cell>
                <input
                  placeholder="Name, e.g. Glock 19"
                  aria-label="Weapon name"
                  maxlength={60}
                  autofocus
                  value={name()}
                  onInput={e => setName(e.currentTarget.value)}
                  onKeyDown={e => e.key === 'Enter' && void begin()}
                />
              </Cell>
            </ListSection>
          </Show>
          <ListSection title="How it works" foot={<Show when={error()}>{e => <span class="dk-error">{e()}</span>}</Show>}>
            <Cell title="1. Set up where you train" detail="Put this device where it will be during drills, with the volume up." />
            <Cell title="2. Stay quiet" detail={`MyDryFire listens to the room for ${QUIET_S} seconds.`} />
            <Cell
              title={`3. Dry fire ${CALIBRATION_SHOTS} times`}
              detail="Make sure the weapon is unloaded. Start at the ready, fire once on each beep, and reset between beeps. Only the first sound after each beep counts."
            />
            <Cell
              title={`4. Draw and fire ${CALIBRATION_DRAWS} times`}
              detail="Holster, then draw and fire on each beep, at your normal pace. Hold on target until the next beep. This teaches MyDryFire what your holster sounds like so it isn’t taken for a shot. You can skip it if you don’t train from a holster."
            />
          </ListSection>
          <Button block onClick={() => void begin()}>
            Start Calibration
          </Button>
        </Match>

        <Match when={step() === 'quiet' || step() === 'shots' || step() === 'draws'}>
          <div class="calibrate">
            <div class={`drill-light ${step() !== 'quiet' && phase()?.kind === 'fire' ? 'fire' : 'waiting'}`} aria-live="assertive">
              <span class="drill-cue">{calibrationCue(step(), phase(), progress())}</span>
              <span class="drill-count">{calibrationCount(step(), progress())}</span>
            </div>
            <ol class="cal-dots" aria-hidden="true">
              <For each={Array.from({length: step() === 'draws' ? CALIBRATION_DRAWS : CALIBRATION_SHOTS})}>
                {(_, i) => <li classList={{done: i() < progress()}} />}
              </For>
            </ol>
            <Show when={mic()}>{m => <LevelMeter mic={m()} />}</Show>
            <Show when={floor() != null && step() === 'shots'}>
              <p class="cal-note">Room noise {db(floor()!)}. If a shot isn’t picked up, move the device closer.</p>
            </Show>
            <Show when={step() === 'draws'}>
              <p class="cal-note">
                <Show when={draws().length} fallback="Holster your weapon before the first beep.">
                  {holsterNote(draws())}
                </Show>
              </p>
              <Button block variant="gray" onClick={() => skipDraws?.abort()}>
                {draws().length ? 'Finish Now' : 'Skip, I Don’t Use a Holster'}
              </Button>
            </Show>
            <Button block variant="gray" onClick={cancel}>
              Cancel
            </Button>
          </div>
        </Match>

        <Match when={step() === 'review' && result()}>
          {r => (
            <>
              <StatGrid columns={3}>
                <Stat label="Room noise" value={Math.round(r().noiseFloorDb)} unit="dB" />
                <Stat label="Quietest shot" value={Math.round(Math.min(...r().peaksDb))} unit="dB" />
                <Stat label="Shot threshold" value={Math.round(r().thresholdDb)} unit="dB" tone="ok" />
              </StatGrid>
              <Show when={r().sound.fastestDrawMs != null && r().sound}>
                {sound => (
                  <ListSection
                    title="Holster"
                    foot={
                      sound().holster
                        ? 'Sounds that match your holster better than your shot are ignored, and so is anything sooner than the shortest draw.'
                        : 'Your holster was too quiet to be mistaken for a shot. Anything sooner than the shortest draw is still ignored.'
                    }
                  >
                    <Cell title="Fastest draw" value={`${secs(sound().fastestDrawMs)}s`} />
                    <Cell title="Shortest draw counted" value={`${secs(sound().minDrawMs)}s`} />
                    <Cell title="Holster sounds heard" value={String(sound().holster?.n ?? 0)} />
                    <Show when={told()}>
                      {t => (
                        <>
                          <Show when={t().holsterTotal}>
                            <Cell
                              title="Holster sounds caught"
                              value={
                                <span
                                  class={t().holsterCaught < t().holsterTotal ? 'dk-tone-warn' : 'dk-tone-ok'}
                                >{`${t().holsterCaught} of ${t().holsterTotal}`}</span>
                              }
                            />
                          </Show>
                          <Cell
                            title="Shots recognized"
                            value={
                              <span
                                class={t().shotsKept < t().shotsTotal ? 'dk-tone-warn' : 'dk-tone-ok'}
                              >{`${t().shotsKept} of ${t().shotsTotal}`}</span>
                            }
                          />
                        </>
                      )}
                    </Show>
                  </ListSection>
                )}
              </Show>
              <ListSection
                title="Shots heard"
                foot={
                  <Show when={error()} fallback="Anything louder than the threshold that starts as sharply as your shots counts as a shot.">
                    {e => <span class="dk-error">{e()}</span>}
                  </Show>
                }
              >
                <For each={r().peaksDb}>{(p, i) => <Cell title={`Shot ${i() + 1}`} value={db(p)} />}</For>
              </ListSection>
              <div class="actions">
                <Button disabled={busy()} onClick={() => void save(r())}>
                  Save
                </Button>
                <Button variant="gray" disabled={busy()} onClick={() => void begin()}>
                  Redo
                </Button>
              </div>
            </>
          )}
        </Match>
      </Switch>
    </div>
  );
}

function calibrationCue(step: Step, phase: DrillPhase | null, done: number) {
  if (step === 'quiet') return 'Stay quiet…';
  if (step === 'draws') {
    if (phase?.kind === 'fire') return 'Draw and fire!';
    return done ? 'Reset and holster, then wait for the beep' : 'Holster, then wait for the beep';
  }
  if (phase?.kind === 'fire') return 'Fire!';
  return done ? 'Reset, then wait for the beep' : 'Wait for the beep';
}

function calibrationCount(step: Step, done: number) {
  if (step === 'quiet') return 'Listening to the room';
  if (step === 'draws') return `${done} of ${CALIBRATION_DRAWS} draws heard`;
  return `${done} of ${CALIBRATION_SHOTS} shots heard`;
}

function holsterNote(draws: HeardDraw[]) {
  const last = draws.at(-1)!;
  const others = last.holster.length;
  return `Shot heard at ${secs(last.shot.atMs)}s${others ? `, after ${others} holster ${others === 1 ? 'sound' : 'sounds'}` : ''}.`;
}
