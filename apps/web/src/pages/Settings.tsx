import {api} from '../lib/client';
import {day} from '../lib/format';
import {useLocation} from 'wouter';
import type {Weapon} from '@dryfire/shared';
import {useState, type FormEvent} from 'react';
import {Glyph, TILE} from '../components/icons';
import {refetchWeapons, useWeapons} from '../lib/weapons';
import {ActionSheet, Cell, FormSheet, formValue, IconTile, ListSection, PageHead, Row, useAction} from '@ex-operato/design-kit';

export default function Settings() {
  const [, nav] = useLocation();
  const weapons = useWeapons(s => s.data);
  const [picked, setPicked] = useState<Weapon | null>(null);
  const [renaming, setRenaming] = useState<Weapon | null>(null);
  const {error, run} = useAction();

  const remove = (w: Weapon) =>
    run(async () => {
      if (!confirm(`Delete ${w.name}? Its sessions stay in your history.`)) return;
      await api(`/weapons/${w.id}`, {method: 'DELETE'});
      await refetchWeapons();
    });

  const rename = async (w: Weapon, e: FormEvent<HTMLFormElement>) => {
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
          error ? (
            <span className="dk-error">{error}</span>
          ) : (
            'Recheck the room if you train somewhere new. Recalibrate the holster or shot on its own if one is being mistaken for the other.'
          )
        }
      >
        {weapons?.map(w => (
          <Cell key={w.id} chevron onClick={() => setPicked(w)} title={w.name} detail={calibrationStatus(w)} />
        ))}
        <Cell action onClick={() => nav('/calibrate')}>
          Calibrate a Weapon
        </Cell>
      </ListSection>

      <ActionSheet
        open={!!picked}
        onClose={() => setPicked(null)}
        title={picked?.name}
        actions={
          picked
            ? [
                {label: 'Calibrate', run: () => nav(`/calibrate/${picked.id}`)},
                {label: 'Rename', run: () => setRenaming(picked)},
                {label: 'Delete', danger: true, run: () => void remove(picked)},
              ]
            : []
        }
      />

      <FormSheet open={!!renaming} title="Rename Weapon" onClose={() => setRenaming(null)} onSubmit={e => rename(renaming!, e)}>
        <Cell>
          <input key={renaming?.id} name="name" required maxLength={60} aria-label="Weapon name" defaultValue={renaming?.name ?? ''} />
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
