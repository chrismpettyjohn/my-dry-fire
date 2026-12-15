import {secs, when} from '../lib/format';
import {useWeapons} from '../lib/weapons';
import {api, useRealtime} from '../lib/client';
import {SessionSheet} from '../components/SessionSheet';
import {useCallback, useEffect, useRef, useState} from 'react';
import type {SessionsPage, SessionSummary, TrainingStats} from '@dryfire/shared';
import {Button, Cell, ListSection, PageHead, Stat, StatGrid, useAction, useResource} from '@ex-operato/design-kit';

const PAGE = 30;

const query = (weaponId: string, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams(extra);
  if (weaponId) q.set('weaponId', weaponId);
  return q;
};

export default function History() {
  const weapons = useWeapons(s => s.data);
  const [weaponId, setWeaponId] = useState('');
  const [items, setItems] = useState<SessionSummary[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const {busy, error, run} = useAction();
  const generation = useRef(0);

  const {data: stats, refetch: refetchStats} = useResource(weaponId, id => api<TrainingStats>(`/stats?${query(id)}`));

  const load = useCallback(
    (id: string, cursor: string | null) => {
      const mine = cursor ? generation.current : ++generation.current;
      return run(async () => {
        const q = query(id, {limit: String(PAGE)});
        if (cursor) q.set('cursor', cursor);
        const page = await api<SessionsPage>(`/sessions?${q}`);
        if (mine !== generation.current) return;
        setItems(prev => (cursor ? [...prev, ...page.sessions] : page.sessions));
        setNext(page.next);
      });
    },
    [run],
  );

  useEffect(() => {
    void load(weaponId, null);
  }, [load, weaponId]);

  const refresh = () => {
    void load(weaponId, null);
    void refetchStats();
  };
  useRealtime('sessions', refresh);

  return (
    <div>
      <PageHead title="History" sub="Every session and how long each shot took after the beep." />

      <ListSection>
        <Cell
          title="Weapon"
          trailing={
            <select aria-label="Weapon" value={weaponId} onChange={e => setWeaponId(e.currentTarget.value)}>
              <option value="">All weapons</option>
              {weapons?.map(w => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          }
        />
      </ListSection>

      {stats && (
        <StatGrid columns={3}>
          <Stat label="Average shot" value={secs(stats.avgMs)} unit="s" />
          <Stat label="Best shot" value={secs(stats.bestMs)} unit="s" />
          <Stat label="Sessions" value={stats.sessions} />
        </StatGrid>
      )}

      <ListSection title="Sessions" foot={error && <span className="dk-error">{error}</span>}>
        {items.length ? (
          items.map(s => (
            <Cell
              key={s.id}
              chevron
              onClick={() => setOpen(s.id)}
              title={when(s.startedAt)}
              detail={`${s.weaponName} · ${s.hitCount}/${s.shotCount} shots · best ${secs(s.bestMs)}s`}
              value={`${secs(s.avgMs)}s avg`}
            />
          ))
        ) : (
          <Cell detail={busy ? 'Loading…' : 'No sessions yet. Press play on the Train page to start one.'} />
        )}
      </ListSection>

      {next && (
        <Button variant="gray" className="more-btn" disabled={busy} onClick={() => void load(weaponId, next)}>
          {busy ? 'Loading…' : 'Load more'}
        </Button>
      )}

      <SessionSheet id={open} onClose={() => setOpen(null)} onChanged={refresh} />
    </div>
  );
}
