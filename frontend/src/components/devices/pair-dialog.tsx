import { useEffect, useState } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import type { PairingView } from '@/lib/use-pairing';
import { QrCode } from './qr-code';

type PairDialogProps = {
  /** The dialog shows; the host keeps it mounted after the first opening. */
  open: boolean;
  /** Where the pairing stands. */
  view: PairingView;
  /** Closes the dialog (Cancel, Done, Escape, the close button); the host ends the code. */
  onClose: () => void;
  /** "New code" and "Try again". */
  onNewCode: () => void;
};

const SAYS = {
  expired: 'This code has expired.',
  locked: 'Too many wrong tries. This code no longer works.',
  silent: 'The server did not answer.'
};

/** The dialog that pairs a phone: a QR code and the eight digits, then the name of the phone that used them. */
export function PairDialog({ open, view, onClose, onNewCode }: PairDialogProps) {
  const [now, setNow] = useState(Date.now);
  const waiting = view.step === 'waiting';
  useEffect(() => {
    if (!open || !waiting) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [open, waiting]);

  const left = waiting ? Math.max(0, Math.round((view.expires - now) / 1000)) : 0;
  const code = waiting ? `${view.code.slice(0, 4)} ${view.code.slice(4)}` : '';
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      size="sm"
      title="Pair a phone"
      // The opener may be gone: the first pairing moves "Pair a phone" from the empty page to its head.
      finalFocus={() => document.querySelector<HTMLElement>('[data-pair]')}
      footer={
        <>
          {waiting && view.url && <CopyButton size="default" label="Copy link" what="the sign-in link" text={view.url} />}
          {view.step === 'paired' ? (
            <Button appearance="primary" onClick={onClose}>
              Done
            </Button>
          ) : (
            <Button onClick={onClose}>Cancel</Button>
          )}
          {(view.step === 'expired' || view.step === 'locked' || view.step === 'silent') && (
            <Button appearance="primary" onClick={onNewCode}>
              {view.step === 'silent' ? 'Try again' : 'New code'}
            </Button>
          )}
        </>
      }
    >
      <Stack gap={3} align="center">
        {view.step === 'waiting' && (
          <>
            {view.url ? (
              <>
                <QrCode value={view.url} label="QR code with the sign-in link" />
                <Text variant="body" breakAnywhere>
                  Scan with the phone camera, or open {view.url.replace(/signin\?.*$/, '')} and type this code:
                </Text>
              </>
            ) : (
              <Text variant="body">Open lif on the phone and type this code.</Text>
            )}
            <Text variant="heading" data-testid="pairing-code">
              {code}
            </Text>
            <Text variant="meta">
              Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} more minutes.
            </Text>
          </>
        )}
        {view.step === 'paired' && (
          <Text variant="body" role="status">
            {view.name} is paired. To install lif on an iPhone, tap Share there, then Add to Home Screen.
          </Text>
        )}
        {(view.step === 'expired' || view.step === 'locked' || view.step === 'silent') && (
          <Text variant="body" role="status">
            {SAYS[view.step]}
          </Text>
        )}
      </Stack>
    </Dialog>
  );
}
