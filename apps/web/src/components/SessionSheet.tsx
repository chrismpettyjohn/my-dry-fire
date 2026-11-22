import {api} from '../lib/api';
import {ShotList} from './ShotList';
import {secs, when} from '../lib/format';
import {createResource, Show} from 'solid-js';
import type {SessionDetail} from '@dryfire/shared';
import {Cell, createAction, ListSection, Sheet, Stat, StatGrid} from '@ex-operato/design-kit';

export function SessionSheet(props: {id: string | null; onClose: () => void; onDeleted: () => void}) {
  const [fetched] = createResource(
    () => props.id,
    id => api<SessionDetail>(`/sessions/${id}`),
  );
  const session = () => {
    const s = fetched();
    return s && s.id === props.id ? s : undefined;
  };
  const {busy, error, run} = createAction();

  const remove = (id: string) =>
    run(async () => {
      await api(`/sessions/${id}`, {method: 'DELETE'});
      props.onDeleted();
      props.onClose();
    });

  return (
    <Sheet open={!!props.id} onClose={props.onClose} title={session() ? when(session()!.startedAt) : 'Session'}>
      <Show when={session()}>
        {s => (
          <>
            <StatGrid columns={3}>
              <Stat label="Average" value={secs(s().avgMs)} unit="s" />
              <Stat label="Best" value={secs(s().bestMs)} unit="s" />
              <Stat label="Shots heard" value={`${s().hitCount}/${s().shotCount}`} />
            </StatGrid>
            <ListSection>
              <Cell title="Weapon" value={s().weaponName} />
              <Cell title="Delay before beep" value={`${s().delayMinMs / 1000}–${s().delayMaxMs / 1000}s`} />
            </ListSection>
            <ShotList shots={s().shots} />
            <ListSection foot={<Show when={error()}>{e => <span class="dk-error">{e()}</span>}</Show>}>
              <Cell danger disabled={busy()} onClick={() => props.id && void remove(props.id)}>
                Delete Session
              </Cell>
            </ListSection>
          </>
        )}
      </Show>
    </Sheet>
  );
}
