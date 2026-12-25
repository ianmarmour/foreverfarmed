import type { Item } from '../../../schema/item.ts';

/** The color that the game writes an item's name in. */
const findQualityColor = (item: Item | undefined): string => `var(--q-${item?.quality ?? 'common'})`;

export { findQualityColor };
