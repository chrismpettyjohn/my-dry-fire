import {secs} from '../lib/format';
import {For, Show} from 'solid-js';
import {Badge, Cell, ListSection} from '@ex-operato/design-kit';

export function ShotList(props: {shots: readonly {timeMs: number | null}[]; total?: number; title?: string}) {
  const best = () => Math.min(...props.shots.map(s => s.timeMs ?? Infinity));
  const pending = () => Math.max(0, (props.total ?? props.shots.length) - props.shots.length);
  return (
    <ListSection title={props.title ?? 'Shots'}>
      <For each={props.shots}>
        {(s, i) => (
          <Cell
            title={`Shot ${i() + 1}`}
            trailing={
              <Show when={s.timeMs != null} fallback={<span class="shot-miss">No shot heard</span>}>
                <span class="shot-time">
                  <Show when={props.shots.length > 1 && s.timeMs === best()}>
                    <Badge tone="ok">Best</Badge>
                  </Show>
                  {secs(s.timeMs)}s
                </span>
              </Show>
            }
          />
        )}
      </For>
      <For each={Array.from({length: pending()})}>
        {(_, i) => <Cell title={`Shot ${props.shots.length + i() + 1}`} trailing={<span class="shot-miss">—</span>} />}
      </For>
    </ListSection>
  );
}
