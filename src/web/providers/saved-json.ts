// How the browser's storage keeps settings: as JSON that may be old, incomplete, or changed by hand.
import { z } from 'zod';

/** Reads a value that is missing or makes no sense as undefined, so that the default takes its place. */
const allowMissing = <Schema extends z.ZodType>(schema: Schema) => schema.optional().catch(undefined);
const allowOneOf = (choices: readonly number[]) => allowMissing(z.number().refine((value) => choices.includes(value)));

const storedJson = z.codec(z.string(), z.unknown(), {
  decode: (text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch (error) {
      context.issues.push({ code: 'invalid_format', format: 'json', input: text, message: String(error) });
      return z.NEVER;
    }
  },
  encode: (value) => JSON.stringify(value),
});

export { allowMissing, allowOneOf, storedJson };
