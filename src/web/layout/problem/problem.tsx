import type { ErrorComponentProps } from '@tanstack/react-router';
import classes from './problem.module.css';

/** What makes an error boundary try again. The page keeps what failed, so trying again takes a reload. */
const getResetKey = (): string => 'reload';

/** Stands in for a part of the page that is better left out than explained. */
const Nothing = () => null;

/** Stands in for a part of the page whose data couldn't be loaded. */
const Problem = ({ error }: ErrorComponentProps) => (
  <div className={classes.problem} role="alert">
    <p>{error instanceof Error ? error.message : String(error)}</p>
    <button type="button" onClick={() => window.location.reload()}>Try again</button>
  </div>
);

export { Nothing, Problem, getResetKey };
