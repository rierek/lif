import { Button } from './button';

/**
 * What stands where a part of the page could not be loaded (`lazyPart`): a deploy removed the files an open tab still asks for, or the
 * network failed. One line and "Reload", at the foot of the window over the page, so the rest stays usable.
 */
export function LoadFailed() {
  return (
    <div role="alert" className="pointer-events-auto fixed inset-x-3 bottom-20 z-50 mx-auto flex w-fit items-center gap-3 rounded-md border border-status-danger bg-shell p-3 text-sm text-text md:bottom-4">
      A part of the page could not be loaded.
      <Button appearance="outline" onClick={() => location.reload()}>
        Reload
      </Button>
    </div>
  );
}
