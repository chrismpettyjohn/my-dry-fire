import {api} from '../lib/client';
import {ShotList} from './ShotList';
import {secs, when} from '../lib/format';
import type {SessionDetail} from '@dryfire/shared';
import {Cell, ListSection, Sheet, Stat, StatGrid, useAction, useResource} from '@ex-operato/design-kit';

export function SessionSheet(props: {id: string | null; onClose: () => void; onChanged: () => void}) {
  const {id, onClose, onChanged} = props;
  const {data, mutate} = useResource(id, sid => api<SessionDetail>(`/sessions/${sid}`));
  const session = data && data.id === id ? data : undefined;
  const {busy, error, run} = useAction();

  const removeShot = (sid: string, index: number) =>
    run(async () => {
      mutate(await api<SessionDetail>(`/sessions/${sid}/shots/${index}`, {method: 'DELETE'}));
      onChanged();
    });

  const remove = (sid: string) =>
    run(async () => {
      await api(`/sessions/${sid}`, {method: 'DELETE'});
      onChanged();
      onClose();
    });

  return (
    <Sheet open={!!id} onClose={onClose} title={session ? when(session.startedAt) : 'Session'}>
      {session && (
        <>
          <StatGrid columns={2}>
            <Stat label="Average" value={secs(session.avgMs)} unit="s" />
            <Stat label="Best" value={secs(session.bestMs)} unit="s" />
          </StatGrid>
          <ListSection>
            <Cell title="Weapon" value={session.weaponName} />
            <Cell title="Delay before beep" value={`${session.delayMinMs / 1000}–${session.delayMaxMs / 1000}s`} />
          </ListSection>
          <ShotList shots={session.shots} onRemove={i => void removeShot(session.id, i)} busy={busy} />
          <ListSection foot={error && <span className="dk-error">{error}</span>}>
            <Cell danger disabled={busy} onClick={() => void remove(session.id)}>
              Delete Session
            </Cell>
          </ListSection>
        </>
      )}
    </Sheet>
  );
}
