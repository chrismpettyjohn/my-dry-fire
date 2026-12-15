import {useState} from 'react';
import {secs} from '../lib/format';
import {Badge, Cell, CellContent, ListSection, SwipeRow} from '@ex-operato/design-kit';

export function ShotList(props: {
  shots: readonly {timeMs: number | null}[];
  total?: number;
  title?: string;
  onRemove?: (index: number) => void;
  busy?: boolean;
}) {
  const {shots, onRemove} = props;
  const [swiped, setSwiped] = useState<number | null>(null);
  const best = Math.min(...shots.map(s => s.timeMs ?? Infinity));
  const pending = Math.max(0, (props.total ?? shots.length) - shots.length);
  const removable = !!onRemove && shots.length > 1;

  const time = (s: {timeMs: number | null}) =>
    s.timeMs == null ? (
      <span className="shot-miss">No shot heard</span>
    ) : (
      <span className="shot-time">
        {shots.length > 1 && s.timeMs === best && <Badge tone="ok">Best</Badge>}
        {secs(s.timeMs)}s
      </span>
    );

  return (
    <ListSection
      title={props.title ?? 'Shots'}
      foot={removable ? 'Swipe a shot left to remove it if something else was heard as the shot.' : undefined}
    >
      {shots.map((s, i) =>
        removable ? (
          <SwipeRow
            key={i}
            open={swiped === i}
            onOpen={open => setSwiped(open ? i : null)}
            onAction={() => {
              setSwiped(null);
              onRemove(i);
            }}
            actionLabel="Remove"
            busy={props.busy}
          >
            <CellContent title={`Shot ${i + 1}`} trailing={time(s)} />
          </SwipeRow>
        ) : (
          <Cell key={i} title={`Shot ${i + 1}`} trailing={time(s)} />
        ),
      )}
      {Array.from({length: pending}, (_, i) => (
        <Cell key={`pending-${i}`} title={`Shot ${shots.length + i + 1}`} trailing={<span className="shot-miss">—</span>} />
      ))}
    </ListSection>
  );
}
