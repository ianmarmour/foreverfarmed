import classes from './segments.module.css';

/** One button of {@link Segments}. */
interface Segment<Value extends string> {
  readonly value: Value;
  readonly label: string;
  /** The color of its label while it is chosen. */
  readonly color?: string;
}

/** Props of {@link Segments}. */
interface SegmentsProps<Value extends string> {
  /** What the choice is about, for screen readers. */
  readonly label: string;
  readonly segments: readonly Segment<Value>[];
  readonly value: Value | null;
  readonly onChange: (value: Value) => void;
  readonly className?: string;
}

/** Joined buttons of which one is chosen. */
const Segments = <Value extends string>({ label, segments, value, onChange, className = '' }: SegmentsProps<Value>) => (
  <div className={`${classes.segments} ${className}`} role="group" aria-label={label}>
    {segments.map((segment) => {
      const isChosen = segment.value === value;
      return (
        <button key={segment.value} type="button" aria-pressed={isChosen} style={isChosen ? { color: segment.color } : undefined} onClick={() => onChange(segment.value)}>
          {segment.label}
        </button>
      );
    })}
  </div>
);

export { Segments };
export type { Segment };
