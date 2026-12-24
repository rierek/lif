import { Suspense } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import { say, useViews } from './store';

const Toast = lazyPart(() => import('@/components/ui/toast').then((m) => m.Toast));

/** The message of the views: saved, deleted, the new home page. The frame of the app renders it once, so it stands on every page. */
export function SavedViewMessage() {
  const { message } = useViews();
  if (!message) return null;
  // One Undo per message: the message goes with the press.
  const undo =
    message.undo &&
    (() => {
      say(null);
      message.undo!();
    });
  return (
    <Suspense fallback={null}>
      <Toast message={message.text} onUndo={undo} onDismiss={() => say(null)} />
    </Suspense>
  );
}
