import { type ReactNode, memo, useCallback } from 'react';
import type { KillShare } from '../../../../domain/dungeon.ts';
import { Money } from '../../../components/money/money.tsx';
import { createPullColor } from '../../../dungeons/route/colors.ts';
import type { ListedPull } from '../../../dungeons/route/engine.ts';
import type { RouteEntry } from '../../../dungeons/route/entries.ts';
import type { RouteMap } from '../../../dungeons/route/route-map.ts';
import type { RoutePull } from '../../../dungeons/route/route.ts';
import { countDone } from '../../../dungeons/route/timeline.ts';
import { useStored } from '../../../providers/store.ts';
import { formatStopwatch } from '../../../text/time.ts';
import classes from './route-list.module.css';

/** Props of {@link RouteList}. */
interface RouteListProps {
  readonly map: RouteMap;
  readonly entries: readonly RouteEntry[];
  readonly groupSize: number;
}

/** Props of {@link EntryBody}. */
interface EntryBodyProps extends KillShare {
  /** What stands before the words, or none in a list without numbers. */
  readonly mark?: ReactNode;
  readonly title?: string | null;
  readonly text?: ReactNode;
  readonly groupSize: number;
}

/** Props of {@link PullEntry}. */
interface PullEntryProps {
  readonly map: RouteMap;
  readonly index: number;
  readonly pull: RoutePull;
  readonly groupSize: number;
  readonly isDone: boolean;
  readonly isPointed: boolean;
}

/** Props of {@link PlainEntry}. */
interface PlainEntryProps {
  readonly entry: Exclude<RouteEntry, { kind: 'pull' }>;
  readonly groupSize: number;
}

const EntryBody = ({ mark, title, text, copper, seconds, groupSize }: EntryBodyProps) => (
  <>
    {mark}
    <span className={classes.words}>{title && <b>{title}</b>}{text && <span>{text}</span>}</span>
    <span className={classes.amounts}>
      {copper >= 1 && <Money amount={copper / groupSize} />}
      {seconds >= 1 && <small>{formatStopwatch(seconds)}</small>}
    </span>
  </>
);

/** A pull. The mouse makes it stand out on the map, and a click moves the map there. */
const PullEntry = memo(({ map, index, pull, groupSize, isDone, isPointed }: PullEntryProps) => (
  <li
    data-pull={index}
    className={[pull.bossName && classes.boss, isDone && classes.done, isPointed && classes.pointed].filter(Boolean).join(' ')}
    onPointerEnter={({ pointerType }) => { if (pointerType === 'mouse') map.pointAt(index); }}
    onPointerLeave={() => map.pointAt(null)}
  >
    <button type="button" onClick={() => map.showPull(index)}>
      <EntryBody
        mark={<span className={classes.number} style={{ background: createPullColor(index) }}>{index + 1}</span>}
        title={pull.bossName}
        text={(pull.text || pull.quests) && <>{pull.text}{pull.quests && <i>! {pull.quests}</i>}</>}
        copper={pull.copper}
        seconds={pull.seconds}
        groupSize={groupSize}
      />
    </button>
  </li>
));

/** A line that isn't about one place on the map to go to. */
const PlainEntry = ({ entry, groupSize }: PlainEntryProps) => {
  const isStop = entry.kind === 'stop';
  return (
    <li>
      <button type="button" disabled>
        {isStop && <EntryBody mark={<span className={`${classes.number} ${classes.quest}`}>!</span>} title={entry.stop.name} text={entry.stop.quests} copper={0} seconds={0} groupSize={groupSize} />}
        {!isStop && <EntryBody mark={entry.kind === 'rest' && <span />} groupSize={groupSize} {...entry} />}
      </button>
    </li>
  );
};

/** Scrolls the list to a pull, unless all of it is in view anyway. */
const scrollToPull = (list: HTMLElement, { pull, isSmooth }: ListedPull): void => {
  const line = list.querySelector<HTMLElement>(`[data-pull="${pull}"]`);
  if (!line || list.scrollHeight <= list.clientHeight) return;
  list.scrollTo({ top: line.offsetTop - list.clientHeight / 3, behavior: isSmooth ? 'smooth' : 'instant' });
};

/** The pulls of a run in order, along with the map, or every mob of a full clear. */
const RouteList = ({ map, entries, groupSize }: RouteListProps) => {
  const doneCount = useStored(map.status, ({ time }) => countDone(map.timeline, time));
  const pointedPull = useStored(map.status, (status) => status.pointedPull);
  const follow = useCallback((list: HTMLElement | null) => {
    if (!list) return undefined;
    let { listed } = map.status.read();
    return map.status.subscribe(() => {
      const next = map.status.read().listed;
      if (next === listed) return;
      listed = next;
      if (next) scrollToPull(list, next);
    });
  }, [map]);
  return (
    <ol ref={follow} className={`${classes.list} ${map.route.isFullClear ? classes.mobs : ''}`}>
      {entries.map((entry, position) => (entry.kind === 'pull'
        ? <PullEntry key={position} map={map} index={entry.index} pull={entry.pull} groupSize={groupSize} isDone={entry.index < doneCount} isPointed={entry.index === pointedPull} />
        : <PlainEntry key={position} entry={entry} groupSize={groupSize} />))}
    </ol>
  );
};

export { RouteList };
