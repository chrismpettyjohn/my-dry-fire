import {api} from '../lib/api';
import {day, db} from '../lib/format';
import {useNavigate} from '@solidjs/router';
import type {Weapon} from '@dryfire/shared';
import {Glyph, TILE} from '../components/icons';
import {createSignal, For, Show} from 'solid-js';
import {refetchWeapons, weapons} from '../lib/weapons';
import {NotificationSection} from '../components/NotificationSection';
import {ActionSheet, Cell, createAction, FormSheet, formValue, IconTile, ListSection, PageHead, Row} from '@ex-operato/design-kit';

export default function Settings() {
  const nav = useNavigate();
  const [picked, setPicked] = createSignal<Weapon | null>(null);
  const [renaming, setRenaming] = createSignal<Weapon | null>(null);
  const {error, run} = createAction();

  const remove = (w: Weapon) =>
    run(async () => {
      if (!confirm(`Delete ${w.name}? Its sessions stay in your history.`)) return;
      await api(`/weapons/${w.id}`, {method: 'DELETE'});
      await refetchWeapons();
    });

  const rename = async (w: Weapon, e: SubmitEvent) => {
    await api(`/weapons/${w.id}`, {method: 'PUT', body: {name: formValue(e, 'name')}});
    await refetchWeapons();
    setRenaming(null);
  };

  return (
    <div>
      <PageHead title="Settings" />
      <ListSection
        title={
          <Row gap={8}>
            <IconTile color={TILE.weapons}>{Glyph.target()}</IconTile>
            Weapons
          </Row>
        }
        foot={
          <Show when={error()} fallback="Recalibrate if you train somewhere new or shots are being missed.">
            {e => <span class="dk-error">{e()}</span>}
          </Show>
        }
      >
        <For each={weapons()}>
          {w => (
            <Cell chevron onClick={() => setPicked(w)} title={w.name} detail={`Calibrated ${day(w.calibratedAt)} · threshold ${db(w.thresholdDb)}`} />
          )}
        </For>
        <Cell action onClick={() => nav('/calibrate')}>
          Calibrate a Weapon
        </Cell>
      </ListSection>

      <NotificationSection />

      <ActionSheet
        open={!!picked()}
        onClose={() => setPicked(null)}
        title={picked()?.name}
        actions={[
          {label: 'Recalibrate', run: () => nav(`/calibrate/${picked()!.id}`)},
          {label: 'Rename', run: () => setRenaming(picked())},
          {label: 'Delete', danger: true, run: () => void remove(picked()!)},
        ]}
      />

      <FormSheet open={!!renaming()} title="Rename Weapon" onClose={() => setRenaming(null)} onSubmit={e => rename(renaming()!, e)}>
        <Cell>
          <input name="name" required maxlength={60} aria-label="Weapon name" value={renaming()?.name ?? ''} />
        </Cell>
      </FormSheet>
    </div>
  );
}
