import { Suspense } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import { say, tell, useViews } from './store';

const Toast = lazyPart(() => import('@/components/ui/toast').then((m) => m.Toast));

/**
 * The messages of the views: saved, deleted, the new home page, changed elsewhere. The part that always shows views renders them: the
 * sidebar section, on a phone (which has none) the title line.
 */
export function SavedViewMessage() {
  const { message, notice } = useViews();
  // One Undo per message: the message goes with the press.
  const undo =
    message?.undo &&
    (() => {
      say(null);
      message.undo!();
    });
  return (
    <Suspense fallback={null}>
      {message && <Toast key={message.id} message={message.text} onUndo={undo} onDismiss={() => say(null)} />}
      {notice && <Toast key={notice.id} message={notice.text} waits onDismiss={() => tell(null)} />}
    </Suspense>
  );
}
