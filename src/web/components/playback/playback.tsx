import type { ReactNode } from 'react';
import classes from './playback.module.css';

/** Props of {@link Playback}. */
interface PlaybackProps {
  /** What it plays, such as `run`. */
  readonly noun: string;
  /** Whether the way back to the start comes after the time. */
  readonly isRestartLast?: boolean;
  readonly isPlaying: boolean;
  /** How much of it is over, from 0 to 1. */
  readonly progress: number;
  readonly onPlay: () => void;
  readonly onPause: () => void;
  readonly onRestart: () => void;
  readonly onSeek: (progress: number) => void;
  /** The time, and what else changes with it. */
  readonly children: ReactNode;
}

const PLAY = 'M4 2l12 7-12 7z';
const PAUSE = 'M3 2h4v14H3zM11 2h4v14h-4z';
const STEPS = 1000;

/** Goes back to the start. */
const RestartButton = ({ onRestart }: Pick<PlaybackProps, 'onRestart'>) => (
  <button type="button" aria-label="Back to the start" title="Back to the start" onClick={onRestart}>
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M2.2 2.2v4h4z" />
    </svg>
  </button>
);

/** Plays something on a map, and moves through it. */
const Playback = ({ noun, isRestartLast = false, isPlaying, progress, onPlay, onPause, onRestart, onSeek, children }: PlaybackProps) => (
  <div className={classes.playback}>
    <button type="button" aria-label={isPlaying ? 'Pause' : `Play the ${noun}`} onClick={isPlaying ? onPause : onPlay}>
      <svg viewBox="0 0 18 18" aria-hidden="true"><path d={isPlaying ? PAUSE : PLAY} /></svg>
    </button>
    {!isRestartLast && <RestartButton onRestart={onRestart} />}
    <input type="range" min={0} max={STEPS} value={Math.round(progress * STEPS)} aria-label={`Time in the ${noun}`} onChange={(event) => onSeek(Number(event.currentTarget.value) / STEPS)} />
    <span className={classes.time}>{children}</span>
    {isRestartLast && <RestartButton onRestart={onRestart} />}
  </div>
);

export { Playback };
