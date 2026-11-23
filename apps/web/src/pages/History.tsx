import {api} from '../lib/api';
import {weapons} from '../lib/weapons';
import {secs, when} from '../lib/format';
import {onRealtime} from '../lib/realtime';
import {SessionSheet} from '../components/SessionSheet';
import type {SessionsPage, SessionSummary, TrainingStats} from '@dryfire/shared';
import {createEffect, createResource, createSignal, For, on, Show} from 'solid-js';
import {Button, Cell, createAction, ListSection, PageHead, Stat, StatGrid} from '@ex-operato/design-kit';

const PAGE = 30;

export default function History() {
  const [weaponId, setWeaponId] = createSignal('');
  const [items, setItems] = createSignal<SessionSummary[]>([]);
  const [next, setNext] = createSignal<string | null>(null);
  const [open, setOpen] = createSignal<string | null>(null);
  const {busy, error, run} = createAction();
  let generation = 0;

  const query = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams(extra);
    if (weaponId()) q.set('weaponId', weaponId());
    return q;
  };

  const [stats, {refetch: refetchStats}] = createResource(weaponId, () => api<TrainingStats>(`/stats?${query()}`));

  const load = (reset: boolean) => {
    const mine = reset ? ++generation : generation;
    return run(async () => {
      const q = query({limit: String(PAGE)});
      if (!reset && next()) q.set('cursor', next()!);
      const page = await api<SessionsPage>(`/sessions?${q}`);
      if (mine !== generation) return;
      setItems(reset ? page.sessions : [...items(), ...page.sessions]);
      setNext(page.next);
    });
  };

  const refresh = () => {
    void load(true);
    void refetchStats();
  };

  createEffect(on(weaponId, () => void load(true)));
  onRealtime('sessions', refresh);

  return (
    <div>
      <PageHead title="History" sub="Every session and how long each shot took after the beep." />

      <ListSection>
        <Cell
          title="Weapon"
          trailing={
            <select aria-label="Weapon" value={weaponId()} onChange={e => setWeaponId(e.currentTarget.value)}>
              <option value="">All weapons</option>
              <For each={weapons()}>{w => <option value={w.id}>{w.name}</option>}</For>
            </select>
          }
        />
      </ListSection>

      <Show when={stats()}>
        {s => (
          <StatGrid columns={4}>
            <Stat label="Average shot" value={secs(s().avgMs)} unit="s" />
            <Stat label="Best shot" value={secs(s().bestMs)} unit="s" />
            <Stat label="Sessions" value={s().sessions} />
            <Stat label="Shots heard" value={`${s().hits}/${s().shots}`} />
          </StatGrid>
        )}
      </Show>

      <ListSection title="Sessions" foot={<Show when={error()}>{e => <span class="dk-error">{e()}</span>}</Show>}>
        <For each={items()} fallback={<Cell detail={busy() ? 'Loading…' : 'No sessions yet. Press play on the Train page to start one.'} />}>
          {s => (
            <Cell
              chevron
              onClick={() => setOpen(s.id)}
              title={when(s.startedAt)}
              detail={`${s.weaponName} · ${s.hitCount}/${s.shotCount} shots · best ${secs(s.bestMs)}s`}
              value={`${secs(s.avgMs)}s avg`}
            />
          )}
        </For>
      </ListSection>

      <Show when={next()}>
        <Button variant="gray" class="more-btn" disabled={busy()} onClick={() => void load(false)}>
          {busy() ? 'Loading…' : 'Load more'}
        </Button>
      </Show>

      <SessionSheet id={open()} onClose={() => setOpen(null)} onDeleted={refresh} />
    </div>
  );
}
