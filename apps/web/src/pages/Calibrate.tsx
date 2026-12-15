import {Mic} from '../audio/mic';
import {api} from '../lib/client';
import {setPref} from '../lib/prefs';
import {day, db, secs} from '../lib/format';
import {useLocation, useParams} from 'wouter';
import type {DrillPhase} from '../audio/drill';
import {LevelMeter} from '../components/LevelMeter';
import {refetchWeapons, useWeapons} from '../lib/weapons';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Button, Cell, ListSection, PageHead, Stat, StatGrid, useAction} from '@ex-operato/design-kit';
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
  const [, nav] = useLocation();
  const weapons = useWeapons(s => s.data);
  const existing = params.id ? weapons?.find(w => w.id === params.id) : undefined;

  const [name, setName] = useState('');
  const [step, setStep] = useState<Step>('start');
  const [plan, setPlan] = useState<Plan>(EVERYTHING);
  const [mic, setMic] = useState<Mic | null>(null);
  const [floor, setFloor] = useState<number | null>(null);
  const [moves, setMoves] = useState<HeardMove[]>([]);
  const [heard, setHeard] = useState<HeardShot[]>([]);
  const [draws, setDraws] = useState<HeardDraw[]>([]);
  const [phase, setPhase] = useState<DrillPhase | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [told, setTold] = useState<Separation | null>(null);
  const [canFinish, setCanFinish] = useState(false);
  const {busy, error, setError, run} = useAction();
  const controller = useRef<AbortController | undefined>(undefined);
  const finishEarly = useRef<AbortController | undefined>(undefined);
  const micRef = useRef<Mic | null>(null);

  const stop = () => {
    finishEarly.current = undefined;
    controller.current?.abort();
    controller.current = undefined;
    micRef.current?.close();
    micRef.current = null;
    setMic(null);
  };

  useEffect(
    () => () => {
      finishEarly.current = undefined;
      controller.current?.abort();
      controller.current = undefined;
      micRef.current?.close();
      micRef.current = null;
    },
    [],
  );

  const finishable = async <T,>(ctrl: AbortController, listen: (s: AbortSignal) => Promise<T[]>, sofar: T[]) => {
    const finish = (finishEarly.current = new AbortController());
    try {
      return await listen(AbortSignal.any([ctrl.signal, finish.signal]));
    } catch (e) {
      if (ctrl.signal.aborted || !finish.signal.aborted) throw e;
      return sofar;
    } finally {
      finishEarly.current = undefined;
      setCanFinish(false);
    }
  };

  const begin = async (p: Plan) => {
    if (controller.current) return;
    const w = existing;
    if (!w && !name.trim()) return setError('Give the weapon a name');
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
    const heardMoves: HeardMove[] = [];
    const heardDraws: HeardDraw[] = [];
    const ctrl = (controller.current = new AbortController());
    try {
      const m = await Mic.open();
      if (ctrl.signal.aborted) return m.close();
      micRef.current = m;
      setMic(m);
      setStep('quiet');
      const noiseFloorDb = await measureNoiseFloor(m, ctrl.signal);
      setFloor(noiseFloorDb);
      const out: Result = {room: {noiseFloorDb}};

      let holster = knownHolster;
      let movesKept: HeardMove[] = [];
      if (p.holster) {
        setStep('holster');
        movesKept = await finishable(
          ctrl,
          s =>
            listenForHolster(
              m,
              noiseFloorDb,
              CALIBRATION_HOLSTERS,
              {
                phase: setPhase,
                heard: mv => {
                  heardMoves.push(mv);
                  setMoves([...heardMoves]);
                  setCanFinish(mv.move === 'tuck');
                },
              },
              s,
            ),
          heardMoves,
        );
        holster = out.holster = holsterCalibration(movesKept);
      }

      let shots: HeardShot[] = [];
      let drawsKept: HeardDraw[] = [];
      if (p.shot) {
        setPhase(null);
        setStep('shots');
        shots = await listenForShots(m, noiseFloorDb, CALIBRATION_SHOTS, {phase: setPhase, heard: s => setHeard(h => [...h, s])}, ctrl.signal);
        setPhase(null);
        setStep('draws');
        drawsKept = await finishable(
          ctrl,
          s =>
            listenForDraws(
              m,
              noiseFloorDb,
              readyShots(shots),
              holster!,
              CALIBRATION_DRAWS,
              {
                phase: setPhase,
                heard: d => {
                  heardDraws.push(d);
                  setDraws([...heardDraws]);
                  setCanFinish(true);
                },
              },
              s,
            ),
          heardDraws,
        );
        out.shot = shotCalibration(shots, drawsKept);
      }

      const shot = out.shot ?? w?.shot;
      if (holster && shot && (p.holster || p.shot)) {
        setTold(
          separation(signatureOf(holster, shot), shot.minDrawMs, {
            draws: [...soundsOf(heardMoves, 'draw'), ...drawsKept.flatMap(d => d.holster)],
            tucks: soundsOf(heardMoves, 'tuck'),
            shots: [...shots, ...drawsKept.map(d => d.shot)],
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
      if (controller.current === ctrl) stop();
    }
  };

  const cancel = () => {
    stop();
    setStep('start');
  };

  const save = (r: Result) =>
    run(async () => {
      const w = existing;
      const saved = w
        ? await api<Weapon>(`/weapons/${w.id}`, {method: 'PUT', body: r})
        : await api<Weapon>('/weapons', {body: {name: name.trim(), ...r}});
      await refetchWeapons();
      setPref('weapon', saved.id);
      if (w) setStep('start');
      else nav('/', {replace: true});
    });

  const done = step === 'holster' ? moves.length : step === 'draws' ? draws.length : heard.length;
  const reps = step === 'holster' ? CALIBRATION_HOLSTERS : step === 'draws' ? CALIBRATION_DRAWS : CALIBRATION_SHOTS;
  const repsDone = step === 'holster' ? Math.floor(done / 2) : done;
  const errorFoot = (fallback?: ReactNode) => (error ? <span className="dk-error">{error}</span> : fallback);

  let body: ReactNode = null;
  if (step === 'start' && existing) {
    body = (
      <Parts weapon={existing} foot={errorFoot('The room is rechecked every time, so its noise level stays current.')} begin={p => void begin(p)} />
    );
  } else if (step === 'start' && !params.id) {
    body = (
      <>
        <ListSection title="Weapon">
          <Cell>
            <input
              placeholder="Name, e.g. Glock 19"
              aria-label="Weapon name"
              maxLength={60}
              autoFocus
              value={name}
              onChange={e => setName(e.currentTarget.value)}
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
      </>
    );
  } else if (step !== 'start' && step !== 'review') {
    body = (
      <div className="calibrate">
        <div className={`drill-light ${step !== 'quiet' && phase?.kind === 'fire' ? 'fire' : 'waiting'}`} aria-live="assertive">
          <span className="drill-cue">{calibrationCue(step, phase, done)}</span>
          <span className="drill-count">{calibrationCount(step, done)}</span>
        </div>
        {step !== 'quiet' && (
          <ol className="cal-dots" aria-hidden="true">
            {Array.from({length: reps}, (_, i) => (
              <li key={i} className={i < repsDone ? 'done' : undefined} />
            ))}
          </ol>
        )}
        {mic && <LevelMeter mic={mic} />}
        <p className="cal-note">{calibrationNote(step, floor, moves, draws)}</p>
        {canFinish && (
          <Button block variant="gray" onClick={() => finishEarly.current?.abort()}>
            Finish Now
          </Button>
        )}
        <Button block variant="gray" onClick={cancel}>
          Cancel
        </Button>
      </div>
    );
  } else if (result) {
    body = (
      <Review
        result={result}
        plan={plan}
        weapon={existing}
        told={told}
        error={error}
        busy={busy}
        save={() => void save(result)}
        redo={() => void begin(plan)}
        back={existing ? () => setStep('start') : undefined}
      />
    );
  }

  return (
    <div>
      <PageHead title={existing ? `Calibrate ${existing.name}` : 'Calibrate a Weapon'} />
      {body}
    </div>
  );
}

function Parts(props: {weapon: Weapon; foot: ReactNode; begin: (p: Plan) => void}) {
  const w = props.weapon;
  return (
    <>
      <ListSection title="Calibrate one part" foot={props.foot}>
        <Cell
          chevron
          title="Room"
          detail={`Noise ${db(w.room.noiseFloorDb)} · ${day(w.room.calibratedAt)}`}
          value="Recheck"
          onClick={() => props.begin(ROOM_ONLY)}
        />
        <Cell
          chevron
          title="Holster"
          detail={w.holster ? `${holsterSummary(w.holster)} · ${day(w.holster.calibratedAt)}` : 'Not calibrated'}
          value={w.holster ? 'Recalibrate' : <span className="dk-tone-warn">Calibrate</span>}
          onClick={() => props.begin({holster: true, shot: false})}
        />
        <Cell
          chevron={!!w.holster}
          disabled={!w.holster}
          title="Shot"
          detail={
            w.shot
              ? `Threshold ${db(detectorLevels(w.room.noiseFloorDb, w.shot).thresholdDb)} · fastest draw ${secs(w.shot.fastestDrawMs)}s · ${day(w.shot.calibratedAt)}`
              : w.holster
                ? 'Not calibrated'
                : 'Calibrate the holster first'
          }
          value={w.holster ? w.shot ? 'Recalibrate' : <span className="dk-tone-warn">Calibrate</span> : undefined}
          onClick={() => w.holster && props.begin({holster: false, shot: true})}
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
  const {result, told} = props;
  const floor = result.room.noiseFloorDb;
  const shot = result.shot ?? props.weapon?.shot ?? null;
  const holster = result.holster;
  return (
    <>
      <StatGrid columns={3}>
        <Stat label="Room noise" value={Math.round(floor)} unit="dB" />
        {shot && (
          <>
            <Stat label="Quietest shot" value={Math.round(Math.min(...shot.peaksDb))} unit="dB" />
            <Stat label="Shot threshold" value={Math.round(detectorLevels(floor, shot).thresholdDb)} unit="dB" tone="ok" />
          </>
        )}
      </StatGrid>
      {shot && roomTooLoud(floor, shot) && (
        <p className="cal-note dk-tone-warn">
          The room is loud enough that quieter shots may be missed. Move the device closer
          {props.plan.shot ? '.' : ', or recalibrate the shot here.'}
        </p>
      )}

      {holster && (
        <ListSection title="Holster" foot={holsterFoot(holster)}>
          <Cell title="Draw" value={holster.draw ? `${holster.draw.n} ${plural(holster.draw.n, 'sound')}` : 'Too quiet to hear'} />
          <Cell title="Tuck" value={holster.tuck ? `${holster.tuck.n} ${plural(holster.tuck.n, 'sound')}` : 'Too quiet to hear'} />
        </ListSection>
      )}

      {result.shot && (
        <ListSection title="Shot" foot="Anything louder than the threshold that starts as sharply as your shots counts as a shot.">
          <Cell title="Fastest draw" value={`${secs(result.shot.fastestDrawMs)}s`} />
          <Cell title="Shortest draw counted" value={`${secs(result.shot.minDrawMs)}s`} />
          {result.shot.peaksDb.map((p, i) => (
            <Cell key={i} title={`Shot ${i + 1} from the ready`} value={db(p)} />
          ))}
        </ListSection>
      )}

      {told && (
        <ListSection title="How well it tells them apart" foot="Holster sounds caught are ignored in drills. Every shot should be recognized.">
          {!!told.draws.total && <Cell title="Draw sounds caught" value={ratio(told.draws.caught, told.draws.total)} />}
          {!!told.tucks.total && <Cell title="Tuck sounds caught" value={ratio(told.tucks.caught, told.tucks.total)} />}
          {!!told.shots.total && <Cell title="Shots recognized" value={ratio(told.shots.kept, told.shots.total)} />}
        </ListSection>
      )}

      {props.error && <p className="cal-note dk-error">{props.error}</p>}
      <div className="actions">
        <Button disabled={props.busy} onClick={props.save}>
          Save
        </Button>
        <Button variant="gray" disabled={props.busy} onClick={props.redo}>
          Redo
        </Button>
        {props.back && (
          <Button variant="gray" disabled={props.busy} onClick={props.back}>
            Discard
          </Button>
        )}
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

const ratio = (n: number, of: number) => <span className={n < of ? 'dk-tone-warn' : 'dk-tone-ok'}>{`${n} of ${of}`}</span>;
const plural = (n: number, word: string) => (n === 1 ? word : `${word}s`);
