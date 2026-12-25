import type { MobRank } from '../../../schema/mob.ts';
import { Badge, type BadgeColor } from './badge.tsx';

/** Props of {@link RankBadge}. */
interface RankBadgeProps {
  readonly rank: MobRank;
}

const RANKS: Readonly<Record<Exclude<MobRank, 'normal'>, readonly [label: string, color: BadgeColor]>> = {
  elite: ['Elite', 'gold'],
  rareElite: ['Rare elite', 'silver'],
  boss: ['Boss', 'red'],
  rare: ['Rare', 'silver'],
};

/** The badge of a mob that is more than a normal one. */
const RankBadge = ({ rank }: RankBadgeProps) => {
  if (rank === 'normal') return null;
  const [label, color] = RANKS[rank];
  return <Badge color={color}>{label}</Badge>;
};

export { RankBadge };
