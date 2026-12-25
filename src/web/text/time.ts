const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;

/** A length of time in its largest useful unit, such as `6 min`. */
const formatDuration = (seconds: number): string => {
  if (seconds < 90) return `${Math.round(seconds)} s`;
  if (seconds < 90 * MINUTE) return `${Math.round(seconds / MINUTE)} min`;
  if (seconds < 2 * DAY) return `${Number((seconds / HOUR).toFixed(seconds < 10 * HOUR ? 1 : 0))} h`;
  return `${Math.round(seconds / DAY)} days`;
};

/** Seconds as a stopwatch shows them, such as `1:02`. */
const formatStopwatch = (seconds: number): string => `${Math.floor(seconds / MINUTE)}:${String(Math.floor(seconds % MINUTE)).padStart(2, '0')}`;

/** The UTC time of day of a Unix time, such as `20:14`. */
const formatClock = (time: number): string => new Date(time * 1000).toISOString().slice(11, 16);

/** The UTC day and time of a Unix time, such as `Dec 18 11:32`. */
const formatDayAndClock = (time: number): string => {
  const day = new Date(time * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `${day} ${formatClock(time)}`;
};

/** How long before `now` a Unix time was. */
const formatAge = (time: number, now: number): string => {
  const minutes = Math.max(0, Math.round((now - time) / MINUTE));
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 2 * 24 * 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min ago` : `${Math.floor(minutes / (24 * 60))} days ago`;
};

export { formatAge, formatClock, formatDayAndClock, formatDuration, formatStopwatch };
