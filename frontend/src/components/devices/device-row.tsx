import type { ReactNode } from 'react';
import { Text } from '@/components/ui/text';
import { Timestamp } from '@/components/ui/timestamp';

type DeviceRowProps = {
  /** The name given at sign-in. */
  name: string;
  /** When the device was last used, ISO 8601; not shown while it is connected. */
  lastUsed: string;
  /** A page of the device is open now. */
  connected: boolean;
  /** How it signed in, or that it is this one. */
  note?: string;
  /** The button that signs it out. */
  action?: ReactNode;
};

/** One signed-in device: its name, its last use and the way to end it. */
export function DeviceRow({ name, lastUsed, connected, note, action }: DeviceRowProps) {
  return (
    <div className="flex min-h-(--row-height) flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline py-2">
      <div className="grid min-w-0 flex-1 basis-48 gap-0.5">
        <Text variant="label" render={<span className="wrap-anywhere" />}>
          {name}
        </Text>
        <Text variant="meta">
          Last used {connected ? 'now' : <Timestamp value={lastUsed} />}
          {note && ` · ${note}`}
        </Text>
      </div>
      {action}
    </div>
  );
}
