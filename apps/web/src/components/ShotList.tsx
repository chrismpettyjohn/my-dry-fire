import {secs} from '../lib/format';
import {createSignal, For, type JSX, Show} from 'solid-js';
import {Badge, Cell, CellContent, ListSection, SwipeRow} from '@ex-operato/design-kit';

export function ShotList(props: {
  shots: readonly {timeMs: number | null}[];
  total?: number;
  title?: string;
  onRemove?: (index: number) => void;
  busy?: boolean;
}) {
  const [swiped, setSwiped] = createSignal<number | null>(null);
  const best = () => Math.min(...props.shots.map(s => s.timeMs ?? Infinity));
  const pending = () => Math.max(0, (props.total ?? props.shots.length) - props.shots.length);
  const removable = () => !!props.onRemove && props.shots.length > 1;

  const time = (s: {timeMs: number | null}): JSX.Element => (
    <Show when={s.timeMs != null} fallback={<span class="shot-miss">No shot heard</span>}>
      <span class="shot-time">
        <Show when={props.shots.length > 1 && s.timeMs === best()}>
          <Badge tone="ok">Best</Badge>
        </Show>
        {secs(s.timeMs)}s
      </span>
    </Show>
  );

  return (
    <ListSection
      title={props.title ?? 'Shots'}
      foot={removable() ? 'Swipe a shot left to remove it if something else was heard as the shot.' : undefined}
    >
      <For each={props.shots}>
        {(s, i) => (
          <Show when={removable()} fallback={<Cell title={`Shot ${i() + 1}`} trailing={time(s)} />}>
            <SwipeRow
              open={swiped() === i()}
              onOpen={open => setSwiped(open ? i() : null)}
              onAction={() => {
                setSwiped(null);
                props.onRemove!(i());
              }}
              actionLabel="Remove"
              busy={props.busy}
            >
              <CellContent title={`Shot ${i() + 1}`} trailing={time(s)} />
            </SwipeRow>
          </Show>
        )}
      </For>
      <For each={Array.from({length: pending()})}>
        {(_, i) => <Cell title={`Shot ${props.shots.length + i() + 1}`} trailing={<span class="shot-miss">—</span>} />}
      </For>
    </ListSection>
  );
}
