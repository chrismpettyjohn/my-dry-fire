import {api} from '../lib/api';
import {ShotList} from './ShotList';
import {secs, when} from '../lib/format';
import {createResource, Show} from 'solid-js';
import type {SessionDetail} from '@dryfire/shared';
import {Cell, createAction, ListSection, Sheet, Stat, StatGrid} from '@ex-operato/design-kit';

export function SessionSheet(props: {id: string | null; onClose: () => void; onChanged: () => void}) {
  const [fetched, {mutate}] = createResource(
    () => props.id,
    id => api<SessionDetail>(`/sessions/${id}`),
  );
  const session = () => {
    const s = fetched();
    return s && s.id === props.id ? s : undefined;
  };
  const {busy, error, run} = createAction();

  const removeShot = (id: string, index: number) =>
    run(async () => {
      mutate(await api<SessionDetail>(`/sessions/${id}/shots/${index}`, {method: 'DELETE'}));
      props.onChanged();
    });

  const remove = (id: string) =>
    run(async () => {
      await api(`/sessions/${id}`, {method: 'DELETE'});
      props.onChanged();
      props.onClose();
    });

  return (
    <Sheet open={!!props.id} onClose={props.onClose} title={session() ? when(session()!.startedAt) : 'Session'}>
      <Show when={session()}>
        {s => (
          <>
            <StatGrid columns={2}>
              <Stat label="Average" value={secs(s().avgMs)} unit="s" />
              <Stat label="Best" value={secs(s().bestMs)} unit="s" />
            </StatGrid>
            <ListSection>
              <Cell title="Weapon" value={s().weaponName} />
              <Cell title="Delay before beep" value={`${s().delayMinMs / 1000}–${s().delayMaxMs / 1000}s`} />
            </ListSection>
            <ShotList shots={s().shots} onRemove={i => void removeShot(s().id, i)} busy={busy()} />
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
