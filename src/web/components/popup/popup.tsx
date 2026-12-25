import { Popover } from '@mantine/core';
import { useWindowEvent } from '@mantine/hooks';
import type { ReactNode } from 'react';

/** Props of {@link Popup}. */
interface PopupProps {
  /** The element that the popup hangs under. A press on it doesn't close the popup. */
  readonly target: ReactNode;
  readonly position: 'bottom-start' | 'bottom-end';
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly className: string | undefined;
  readonly children: ReactNode;
}

/** A box under an element, which closes on Escape and on a press anywhere else. */
const Popup = ({ target, position, isOpen, onClose, className, children }: PopupProps) => {
  useWindowEvent('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) onClose();
  });
  return (
    <Popover
      opened={isOpen}
      onDismiss={onClose}
      position={position}
      middlewares={{ flip: false, shift: { padding: 14 } }}
      withinPortal={false}
      withRoles={false}
      width={null}
      transitionProps={{ duration: 0 }}
    >
      <Popover.Target>{target}</Popover.Target>
      <Popover.Dropdown className={className}>{children}</Popover.Dropdown>
    </Popover>
  );
};

export { Popup };
