// State that changes outside of React, such as while a map plays.
import { useSyncExternalStore } from 'react';

/** Some state, and who wants to know when it changes. */
interface Store<State> {
  readonly read: () => State;
  readonly change: (change: Partial<State>) => void;
  /** Calls back after every change, until the function that it returns is called. */
  readonly subscribe: (listener: () => void) => () => void;
}

const createStore = <State extends object>(initial: State): Store<State> => {
  const listeners = new Set<() => void>();
  let state = initial;
  return {
    read: () => state,
    change: (change) => {
      state = { ...state, ...change };
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
};

/** Follows a part of a store. The component only draws again when that part changes. */
const useStored = <State, Part>({ read, subscribe }: Store<State>, select: (state: State) => Part): Part =>
  useSyncExternalStore(subscribe, () => select(read()));

export { createStore, useStored };
export type { Store };
