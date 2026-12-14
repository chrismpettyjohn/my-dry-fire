import {api} from '../lib/api';
import {day} from '../lib/format';
import {useNavigate} from '@solidjs/router';
import type {Weapon} from '@dryfire/shared';
import {Glyph, TILE} from '../components/icons';
import {createSignal, For, Show} from 'solid-js';
import {refetchWeapons, weapons} from '../lib/weapons';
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
          <Show
            when={error()}
            fallback="Recheck the room if you train somewhere new. Recalibrate the holster or shot on its own if one is being mistaken for the other."
          >
            {e => <span class="dk-error">{e()}</span>}
          </Show>
        }
      >
        <For each={weapons()}>{w => <Cell chevron onClick={() => setPicked(w)} title={w.name} detail={calibrationStatus(w)} />}</For>
        <Cell action onClick={() => nav('/calibrate')}>
          Calibrate a Weapon
        </Cell>
      </ListSection>

      <ActionSheet
        open={!!picked()}
        onClose={() => setPicked(null)}
        title={picked()?.name}
        actions={[
          {label: 'Calibrate', run: () => nav(`/calibrate/${picked()!.id}`)},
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

function calibrationStatus(w: Weapon) {
  if (!w.holster) return 'Holster not calibrated';
  if (!w.shot) return 'Shot not calibrated';
  const latest = [w.room.calibratedAt, w.holster.calibratedAt, w.shot.calibratedAt].sort().at(-1)!;
  return `Calibrated ${day(latest)}`;
}
