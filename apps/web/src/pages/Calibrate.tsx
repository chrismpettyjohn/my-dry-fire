import {api} from '../lib/api';
import {Mic} from '../audio/mic';
import {setWeaponPref} from '../lib/prefs';
import {day, db, secs} from '../lib/format';
import type {DrillPhase} from '../audio/drill';
import {LevelMeter} from '../components/LevelMeter';
import {refetchWeapons, weapons} from '../lib/weapons';
import {useNavigate, useParams} from '@solidjs/router';
import {createSignal, For, type JSX, Match, onCleanup, Show, Switch} from 'solid-js';
import {Button, Cell, createAction, ListSection, PageHead, Stat, StatGrid} from '@ex-operato/design-kit';
import {
  CALIBRATION_DRAWS,
  CALIBRATION_HOLSTERS,
  CALIBRATION_SHOTS,
  type HolsterCalibration,
  type RoomCalibration,
  type ShotCalibration,
  type Weapon,
} from '@dryfire/shared';
import {
  detectorLevels,
  type HeardDraw,
  type HeardMove,
  type HeardShot,
  holsterCalibration,
  holsterMove,
  listenForDraws,
  listenForHolster,
  listenForShots,
  measureNoiseFloor,
  QUIET_S,
  readyShots,
  roomTooLoud,
  type Separation,
  separation,
  shotCalibration,
  signatureOf,
  soundsOf,
} from '../audio/calibration';

type Step = 'start' | 'quiet' | 'holster' | 'shots' | 'draws' | 'review';
interface Plan {
  holster: boolean;
  shot: boolean;
}
interface Result {
  room: RoomCalibration;
  holster?: HolsterCalibration;
  shot?: ShotCalibration;
}

const EVERYTHING: Plan = {holster: true, shot: true};
const ROOM_ONLY: Plan = {holster: false, shot: false};

export default function Calibrate() {
  const params = useParams<{id?: string}>();
  const nav = useNavigate();
  const existing = () => (params.id ? weapons()?.find(w => w.id === params.id) : undefined);

  const [name, setName] = createSignal('');
  const [step, setStep] = createSignal<Step>('start');
  const [plan, setPlan] = createSignal<Plan>(EVERYTHING);
  const [mic, setMic] = createSignal<Mic | null>(null);
  const [floor, setFloor] = createSignal<number | null>(null);
  const [moves, setMoves] = createSignal<HeardMove[]>([]);
  const [heard, setHeard] = createSignal<HeardShot[]>([]);
  const [draws, setDraws] = createSignal<HeardDraw[]>([]);
  const [phase, setPhase] = createSignal<DrillPhase | null>(null);
  const [result, setResult] = createSignal<Result | null>(null);
  const [told, setTold] = createSignal<Separation | null>(null);
  const [canFinish, setCanFinish] = createSignal(false);
  const {busy, error, setError, run} = createAction();
  let controller: AbortController | undefined;
  let finishEarly: AbortController | undefined;

  const stop = () => {
    finishEarly = undefined;
    controller?.abort();
    controller = undefined;
    mic()?.close();
    setMic(null);
  };
  onCleanup(stop);

  const finishable = async <T,>(ctrl: AbortController, listen: (s: AbortSignal) => Promise<T[]>, sofar: () => T[]) => {
    const finish = (finishEarly = new AbortController());
    try {
      return await listen(AbortSignal.any([ctrl.signal, finish.signal]));
    } catch (e) {
      if (ctrl.signal.aborted || !finish.signal.aborted) throw e;
      return sofar();
    } finally {
      finishEarly = undefined;
      setCanFinish(false);
    }
  };

  const begin = async (p: Plan) => {
    if (controller) return;
    const w = existing();
    if (!w && !name().trim()) return setError('Give the weapon a name');
    const knownHolster: HolsterCalibration | null = p.holster ? null : (w?.holster ?? null);
    if (p.shot && !p.holster && !knownHolster) return setError('Calibrate the holster before the shot.');
    setError('');
    setPlan(p);
    setMoves([]);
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
      const noiseFloorDb = await measureNoiseFloor(m, ctrl.signal);
      setFloor(noiseFloorDb);
      const out: Result = {room: {noiseFloorDb}};

      let holster = knownHolster;
      if (p.holster) {
        setStep('holster');
        const heardMoves = await finishable(
          ctrl,
          s =>
            listenForHolster(
              m,
              noiseFloorDb,
              CALIBRATION_HOLSTERS,
              {phase: setPhase, heard: mv => (setMoves(h => [...h, mv]), setCanFinish(mv.move === 'tuck'))},
              s,
            ),
          moves,
        );
        holster = out.holster = holsterCalibration(heardMoves);
      }

      let shots: HeardShot[] = [];
      let heardDraws: HeardDraw[] = [];
      if (p.shot) {
        setPhase(null);
        setStep('shots');
        shots = await listenForShots(m, noiseFloorDb, CALIBRATION_SHOTS, {phase: setPhase, heard: s => setHeard(h => [...h, s])}, ctrl.signal);
        setPhase(null);
        setStep('draws');
        heardDraws = await finishable(
          ctrl,
          s =>
            listenForDraws(
              m,
              noiseFloorDb,
              readyShots(shots),
              holster!,
              CALIBRATION_DRAWS,
              {phase: setPhase, heard: d => (setDraws(h => [...h, d]), setCanFinish(true))},
              s,
            ),
          draws,
        );
        out.shot = shotCalibration(shots, heardDraws);
      }

      const shot = out.shot ?? w?.shot;
      if (holster && shot && (p.holster || p.shot)) {
        setTold(
          separation(signatureOf(holster, shot), shot.minDrawMs, {
            draws: [...soundsOf(moves(), 'draw'), ...heardDraws.flatMap(d => d.holster)],
            tucks: soundsOf(moves(), 'tuck'),
            shots: [...shots, ...heardDraws.map(d => d.shot)],
          }),
        );
      }
      setResult(out);
      setStep('review');
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
      setStep('start');
    } finally {
      if (controller === ctrl) stop();
    }
  };

  const cancel = () => {
    stop();
    setStep('start');
  };

  const save = (r: Result) =>
    run(async () => {
      const w = existing();
      const saved = w
        ? await api<Weapon>(`/weapons/${w.id}`, {method: 'PUT', body: r})
        : await api<Weapon>('/weapons', {body: {name: name().trim(), ...r}});
      await refetchWeapons();
      setWeaponPref(saved.id);
      if (w) setStep('start');
      else nav('/', {replace: true});
    });

  const done = () => (step() === 'holster' ? moves().length : step() === 'draws' ? draws().length : heard().length);
  const reps = () => (step() === 'holster' ? CALIBRATION_HOLSTERS : step() === 'draws' ? CALIBRATION_DRAWS : CALIBRATION_SHOTS);
  const repsDone = () => (step() === 'holster' ? Math.floor(done() / 2) : done());
  const errorFoot = (fallback?: JSX.Element) => (
    <Show when={error()} fallback={fallback}>
      {e => <span class="dk-error">{e()}</span>}
    </Show>
  );

  return (
    <div>
      <PageHead title={existing() ? `Calibrate ${existing()!.name}` : 'Calibrate a Weapon'} />
      <Switch>
        <Match when={step() === 'start' && existing()}>
          {w => (
            <Parts weapon={w()} foot={errorFoot('The room is rechecked every time, so its noise level stays current.')} begin={p => void begin(p)} />
          )}
        </Match>

        <Match when={step() === 'start' && !params.id}>
          <ListSection title="Weapon">
            <Cell>
              <input
                placeholder="Name, e.g. Glock 19"
                aria-label="Weapon name"
                maxlength={60}
                autofocus
                value={name()}
                onInput={e => setName(e.currentTarget.value)}
                onKeyDown={e => e.key === 'Enter' && void begin(EVERYTHING)}
              />
            </Cell>
          </ListSection>
          <ListSection title="How it works" foot={errorFoot()}>
            <Cell
              title="1. Set up where you train"
              detail="Put this device where it will be during drills, with the volume up. Make sure the weapon is unloaded."
            />
            <Cell title="2. Room" detail={`Stay quiet for ${QUIET_S} seconds while MyDryFire listens to the room.`} />
            <Cell
              title="3. Holster"
              detail={`Start holstered. On each beep, draw and hold on target, then on the next, holster again. ${CALIBRATION_HOLSTERS} times, no firing. This teaches MyDryFire what drawing and holstering sound like so neither is taken for a shot.`}
            />
            <Cell
              title="4. Shot"
              detail={`Fire ${CALIBRATION_SHOTS} times from the ready, once on each beep. Then draw and fire ${CALIBRATION_DRAWS} times at your normal pace.`}
            />
          </ListSection>
          <Button block onClick={() => void begin(EVERYTHING)}>
            Start Calibration
          </Button>
        </Match>

        <Match when={step() !== 'start' && step() !== 'review'}>
          <div class="calibrate">
            <div class={`drill-light ${step() !== 'quiet' && phase()?.kind === 'fire' ? 'fire' : 'waiting'}`} aria-live="assertive">
              <span class="drill-cue">{calibrationCue(step(), phase(), done())}</span>
              <span class="drill-count">{calibrationCount(step(), done())}</span>
            </div>
            <Show when={step() !== 'quiet'}>
              <ol class="cal-dots" aria-hidden="true">
                <For each={Array.from({length: reps()})}>{(_, i) => <li classList={{done: i() < repsDone()}} />}</For>
              </ol>
            </Show>
            <Show when={mic()}>{m => <LevelMeter mic={m()} />}</Show>
            <p class="cal-note">{calibrationNote(step(), floor(), moves(), draws())}</p>
            <Show when={canFinish()}>
              <Button block variant="gray" onClick={() => finishEarly?.abort()}>
                Finish Now
              </Button>
            </Show>
            <Button block variant="gray" onClick={cancel}>
              Cancel
            </Button>
          </div>
        </Match>

        <Match when={result()}>
          {r => (
            <Review
              result={r()}
              plan={plan()}
              weapon={existing()}
              told={told()}
              error={error()}
              busy={busy()}
              save={() => void save(r())}
              redo={() => void begin(plan())}
              back={existing() ? () => setStep('start') : undefined}
            />
          )}
        </Match>
      </Switch>
    </div>
  );
}

function Parts(props: {weapon: Weapon; foot: JSX.Element; begin: (p: Plan) => void}) {
  const w = () => props.weapon;
  return (
    <>
      <ListSection title="Calibrate one part" foot={props.foot}>
        <Cell
          chevron
          title="Room"
          detail={`Noise ${db(w().room.noiseFloorDb)} · ${day(w().room.calibratedAt)}`}
          value="Recheck"
          onClick={() => props.begin(ROOM_ONLY)}
        />
        <Cell
          chevron
          title="Holster"
          detail={w().holster ? `${holsterSummary(w().holster!)} · ${day(w().holster!.calibratedAt)}` : 'Not calibrated'}
          value={w().holster ? 'Recalibrate' : <span class="dk-tone-warn">Calibrate</span>}
          onClick={() => props.begin({holster: true, shot: false})}
        />
        <Cell
          chevron={!!w().holster}
          disabled={!w().holster}
          title="Shot"
          detail={
            w().shot
              ? `Threshold ${db(detectorLevels(w().room.noiseFloorDb, w().shot!).thresholdDb)} · fastest draw ${secs(w().shot!.fastestDrawMs)}s · ${day(w().shot!.calibratedAt)}`
              : w().holster
                ? 'Not calibrated'
                : 'Calibrate the holster first'
          }
          value={w().holster ? w().shot ? 'Recalibrate' : <span class="dk-tone-warn">Calibrate</span> : undefined}
          onClick={() => w().holster && props.begin({holster: false, shot: true})}
        />
      </ListSection>
      <Button block onClick={() => props.begin(EVERYTHING)}>
        Recalibrate Everything
      </Button>
    </>
  );
}

function Review(props: {
  result: Result;
  plan: Plan;
  weapon?: Weapon;
  told: Separation | null;
  error: string;
  busy: boolean;
  save: () => void;
  redo: () => void;
  back?: () => void;
}) {
  const floor = () => props.result.room.noiseFloorDb;
  const shot = () => props.result.shot ?? props.weapon?.shot ?? null;
  const holster = () => props.result.holster;
  return (
    <>
      <StatGrid columns={3}>
        <Stat label="Room noise" value={Math.round(floor())} unit="dB" />
        <Show when={shot()}>
          {s => (
            <>
              <Stat label="Quietest shot" value={Math.round(Math.min(...s().peaksDb))} unit="dB" />
              <Stat label="Shot threshold" value={Math.round(detectorLevels(floor(), s()).thresholdDb)} unit="dB" tone="ok" />
            </>
          )}
        </Show>
      </StatGrid>
      <Show when={shot() && roomTooLoud(floor(), shot()!)}>
        <p class="cal-note dk-tone-warn">
          The room is loud enough that quieter shots may be missed. Move the device closer
          {props.plan.shot ? '.' : ', or recalibrate the shot here.'}
        </p>
      </Show>

      <Show when={holster()}>
        {h => (
          <ListSection title="Holster" foot={holsterFoot(h())}>
            <Cell title="Draw" value={h().draw ? `${h().draw!.n} ${plural(h().draw!.n, 'sound')}` : 'Too quiet to hear'} />
            <Cell title="Tuck" value={h().tuck ? `${h().tuck!.n} ${plural(h().tuck!.n, 'sound')}` : 'Too quiet to hear'} />
          </ListSection>
        )}
      </Show>

      <Show when={props.result.shot}>
        {s => (
          <ListSection title="Shot" foot="Anything louder than the threshold that starts as sharply as your shots counts as a shot.">
            <Cell title="Fastest draw" value={`${secs(s().fastestDrawMs)}s`} />
            <Cell title="Shortest draw counted" value={`${secs(s().minDrawMs)}s`} />
            <For each={s().peaksDb}>{(p, i) => <Cell title={`Shot ${i() + 1} from the ready`} value={db(p)} />}</For>
          </ListSection>
        )}
      </Show>

      <Show when={props.told}>
        {t => (
          <ListSection title="How well it tells them apart" foot="Holster sounds caught are ignored in drills. Every shot should be recognized.">
            <Show when={t().draws.total}>
              <Cell title="Draw sounds caught" value={ratio(t().draws.caught, t().draws.total)} />
            </Show>
            <Show when={t().tucks.total}>
              <Cell title="Tuck sounds caught" value={ratio(t().tucks.caught, t().tucks.total)} />
            </Show>
            <Show when={t().shots.total}>
              <Cell title="Shots recognized" value={ratio(t().shots.kept, t().shots.total)} />
            </Show>
          </ListSection>
        )}
      </Show>

      <Show when={props.error}>
        <p class="cal-note dk-error">{props.error}</p>
      </Show>
      <div class="actions">
        <Button disabled={props.busy} onClick={props.save}>
          Save
        </Button>
        <Button variant="gray" disabled={props.busy} onClick={props.redo}>
          Redo
        </Button>
        <Show when={props.back}>
          {back => (
            <Button variant="gray" disabled={props.busy} onClick={back()}>
              Discard
            </Button>
          )}
        </Show>
      </div>
    </>
  );
}

function calibrationCue(step: Step, phase: DrillPhase | null, done: number) {
  if (step === 'quiet') return 'Stay quiet…';
  const fire = phase?.kind === 'fire';
  if (step === 'holster') {
    const move = holsterMove(phase?.shot ?? 0);
    if (fire) return move === 'draw' ? 'Draw!' : 'Holster!';
    return move === 'draw' ? 'Holstered, wait for the beep' : 'Hold on target, wait for the beep';
  }
  if (step === 'draws') {
    if (fire) return 'Draw and fire!';
    return done ? 'Reset and holster, then wait for the beep' : 'Holster, then wait for the beep';
  }
  if (fire) return 'Fire!';
  return done ? 'Reset, then wait for the beep' : 'At the ready, wait for the beep';
}

function calibrationCount(step: Step, done: number) {
  if (step === 'quiet') return 'Listening to the room';
  if (step === 'holster') return `${Math.floor(done / 2)} of ${CALIBRATION_HOLSTERS} draws and tucks`;
  if (step === 'draws') return `${done} of ${CALIBRATION_DRAWS} draws heard`;
  return `${done} of ${CALIBRATION_SHOTS} shots heard`;
}

function calibrationNote(step: Step, floor: number | null, moves: HeardMove[], draws: HeardDraw[]) {
  if (step === 'quiet') return 'Hold still and keep the room as it is when you train.';
  if (step === 'holster') {
    const last = moves.at(-1);
    if (!last) return 'Holster your weapon. Draw on one beep, holster on the next. Don’t fire.';
    const n = last.sounds.length;
    return n ? `Heard ${n} ${plural(n, 'sound')} on that ${last.move}.` : `Nothing heard on that ${last.move}. That’s fine if your holster is quiet.`;
  }
  if (step === 'draws') {
    const last = draws.at(-1);
    if (!last) return 'Holster your weapon before the first beep.';
    const others = last.holster.length;
    return `Shot heard at ${secs(last.shot.atMs)}s${others ? `, after ${others} holster ${plural(others, 'sound')}` : ''}.`;
  }
  return floor == null ? '' : `Room noise ${db(floor)}. If a shot isn’t picked up, move the device closer.`;
}

function holsterSummary(h: HolsterCalibration) {
  if (h.draw && h.tuck) return 'Draw and tuck learned';
  if (h.draw) return 'Draw learned, tuck silent';
  if (h.tuck) return 'Tuck learned, draw silent';
  return 'Silent holster';
}

function holsterFoot(h: HolsterCalibration) {
  if (!h.draw && !h.tuck) return 'Your holster was too quiet to be mistaken for a shot. Anything sooner than the shortest draw is still ignored.';
  return 'Sounds that match your draw or tuck better than your shot are ignored.';
}

const ratio = (n: number, of: number) => <span class={n < of ? 'dk-tone-warn' : 'dk-tone-ok'}>{`${n} of ${of}`}</span>;
const plural = (n: number, word: string) => (n === 1 ? word : `${word}s`);
