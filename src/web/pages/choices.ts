// The choices of settings that several tabs have.
import { LAYER_SWAP_CHOICES } from '../../domain/farm.ts';

const TRAVEL_CHOICES = [
  { value: 7, label: 'Walking' },
  { value: 9.8, label: 'Travel Form (+40%)' },
  { value: 11.2, label: 'Mount (+60%)' },
  { value: 14, label: 'Epic Mount (+100%)' },
];
const LAYER_CHOICES = LAYER_SWAP_CHOICES.map((value) => ({ value, label: value === 0 ? 'Off' : String(value) }));

export { LAYER_CHOICES, TRAVEL_CHOICES };
