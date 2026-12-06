import {api} from '../lib/api';
import {Mic} from '../audio/mic';
import {db} from '../lib/format';
import {setWeaponPref} from '../lib/prefs';
import type {DrillPhase} from '../audio/drill';
import {LevelMeter} from '../components/LevelMeter';
import {refetchWeapons, weapons} from '../lib/weapons';
import {useNavigate, useParams} from '@solidjs/router';
import {createSignal, For, Match, onCleanup, Show, Switch} from 'solid-js';
import {CALIBRATION_SHOTS, type Calibration, type Weapon} from '@dryfire/shared';
import {Button, Cell, createAction, ListSection, PageHead, Stat, StatGrid} from '@ex-operato/design-kit';
import {deriveCalibration, type HeardShot, listenForShots, measureNoiseFloor, QUIET_S} from '../audio/calibration';

type Step = 'name' | 'quiet' | 'shots' | 'review';

export default function Calibrate() {
  const params = useParams<{id?: string}>();
  const nav = useNavigate();
  const existing = () => (params.id ? weapons()?.find(w => w.id === params.id) : undefined);

  const [name, setName] = createSignal('');
  const [step, setStep] = createSignal<Step>('name');
  const [mic, setMic] = createSignal<Mic | null>(null);
  const [floor, setFloor] = createSignal<number | null>(null);
  const [heard, setHeard] = createSignal<HeardShot[]>([]);
  const [phase, setPhase] = createSignal<DrillPhase | null>(null);
  const [result, setResult] = createSignal<Calibration | null>(null);
  const {busy, error, setError, run} = createAction();
  let controller: AbortController | undefined;

  const stop = () => {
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
    setResult(null);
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
      setResult(deriveCalibration(noise, shots));
      setStep('review');
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
      setStep('name');
    } finally {
      if (controller === ctrl) stop();
    }
  };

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
              detail="Make sure the weapon is unloaded. Fire once on each beep, and reset between beeps. Only the first sound after each beep counts."
            />
          </ListSection>
          <Button block onClick={() => void begin()}>
            Start Calibration
          </Button>
        </Match>

        <Match when={step() === 'quiet' || step() === 'shots'}>
          <div class="calibrate">
            <div class={`drill-light ${step() === 'shots' && phase()?.kind === 'fire' ? 'fire' : 'waiting'}`} aria-live="assertive">
              <span class="drill-cue">{calibrationCue(step(), phase(), heard().length)}</span>
              <span class="drill-count">
                {step() === 'quiet' ? 'Listening to the room' : `${heard().length} of ${CALIBRATION_SHOTS} shots heard`}
              </span>
            </div>
            <ol class="cal-dots" aria-hidden="true">
              <For each={Array.from({length: CALIBRATION_SHOTS})}>{(_, i) => <li classList={{done: i() < heard().length}} />}</For>
            </ol>
            <Show when={mic()}>{m => <LevelMeter mic={m()} />}</Show>
            <Show when={floor() != null && step() === 'shots'}>
              <p class="cal-note">Room noise {db(floor()!)}. If a shot isn’t picked up, move the device closer.</p>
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

function calibrationCue(step: Step, phase: DrillPhase | null, heard: number) {
  if (step === 'quiet') return 'Stay quiet…';
  if (phase?.kind === 'fire') return 'Fire!';
  return heard ? 'Reset, then wait for the beep' : 'Wait for the beep';
}
