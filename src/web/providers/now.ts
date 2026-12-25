import { useState } from 'react';

/** When the component first showed, as a Unix time. It stands still, so that ages don't change from one render to the next. */
const useNow = (): number => useState(() => Date.now() / 1000)[0];

export { useNow };
