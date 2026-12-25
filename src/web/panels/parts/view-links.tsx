import { useRouter } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { usePanelVisit } from '../visit.ts';

/** How a link looks. */
interface LinkLook {
  readonly className?: string;
  readonly title?: string | undefined;
  readonly children: ReactNode;
}

/** Props of {@link ViewLink}. */
interface ViewLinkProps extends LinkLook {
  readonly address: string;
  /** The name of the view that it stands on, when the panel it opens should lead back there. */
  readonly backTo?: string;
}

/** Props of {@link ItemLink}. */
interface ItemLinkProps extends LinkLook {
  readonly itemId: number;
  readonly backTo: string;
}

/** Props of {@link MobLink}. */
interface MobLinkProps extends LinkLook {
  readonly mobId: number;
  /** The name of the view that it stands on, or none when an item's panel leads to it. */
  readonly backTo?: string;
}

/** Whether the player wants a link in another tab or window. */
const isForAnotherTab = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean => button !== 0 || metaKey || ctrlKey || shiftKey || altKey;

/** A link within the page. A loot table has hundreds of them, and the router's own take twice as long to draw. */
const ViewLink = ({ address, backTo, children, ...look }: ViewLinkProps) => {
  const { history } = useRouter();
  const open = (event: MouseEvent) => {
    if (isForAnotherTab(event)) return;
    event.preventDefault();
    history.push(address, backTo === undefined ? {} : { backTo });
  };
  return <a href={address} onClick={open} {...look}>{children}</a>;
};

const ItemLink = ({ itemId, ...rest }: ItemLinkProps) => <ViewLink address={`/${usePanelVisit().tab}/item/${itemId}`} {...rest} />;
const MobLink = ({ mobId, ...rest }: MobLinkProps) => <ViewLink address={`/${usePanelVisit().tab}/mob/${mobId}`} {...rest} />;

export { ItemLink, MobLink };
