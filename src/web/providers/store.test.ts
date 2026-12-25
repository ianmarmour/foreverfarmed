import { expect, it, vi } from 'vitest';
import { createStore } from './store.ts';

it('changes a part of the state and tells who follows it', () => {
  const store = createStore({ time: 0, isPlaying: false });
  const listener = vi.fn<() => void>();
  const stop = store.subscribe(listener);
  store.change({ time: 5 });

  expect(store.read()).toEqual({ time: 5, isPlaying: false });
  stop();
  store.change({ isPlaying: true });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(store.read()).toEqual({ time: 5, isPlaying: true });
});
