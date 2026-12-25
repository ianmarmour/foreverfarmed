import { Fragment } from 'react';
import { listCoins } from '../../text/money.ts';
import { Dash } from '../dash/dash.tsx';
import classes from './money.module.css';

/** Props of {@link Money}. */
interface MoneyProps {
  /** Copper, or null when nobody knows. */
  readonly amount: number | null;
  /** Leaves out silver when there is any gold. */
  readonly isGoldOnly?: boolean;
}

/** An amount of money with the game's coins. */
const Money = ({ amount, isGoldOnly = false }: MoneyProps) => {
  if (amount === null) return <Dash />;
  return (
    <span className={classes.money}>
      {listCoins(amount, isGoldOnly).map(({ coin, text }) => (
        <Fragment key={coin}>{text}<i className={classes[coin]} /></Fragment>
      ))}
    </span>
  );
};

export { Money };
