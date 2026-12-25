import { expect, it } from 'vitest';
import { readDomain } from './site.ts';

it.each([
  ['foreverfarmed.com', 'foreverfarmed.com'],
  [' https://ForeverFarmed.com/grinding ', 'foreverfarmed.com'],
  ['', null],
  [undefined, null],
])('reads the domain in "%s"', (text, domain) => expect(readDomain(text)).toBe(domain));
