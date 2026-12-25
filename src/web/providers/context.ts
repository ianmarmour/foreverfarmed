import { type Context, use } from 'react';

/** Reads a context that a provider higher up must have filled. */
const useFilledContext = <Value>(context: Context<Value | null>, provider: string): Value => {
  const value = use(context);
  if (value === null) throw new Error(`This component must be inside ${provider}.`);
  return value;
};

export { useFilledContext };
