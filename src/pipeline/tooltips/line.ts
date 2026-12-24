import type { TooltipColor, TooltipLine } from '../../schema/catalog.ts';

/** One line of a tooltip, or none when there is nothing to say. */
const createLine = (color: TooltipColor, text: string, end = ''): readonly TooltipLine[] => (text || end ? [{ color, text, end: end || null }] : []);

export { createLine };
