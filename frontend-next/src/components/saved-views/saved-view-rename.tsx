import { nameProblem } from '@/lib/saved-view-write';
import { placed } from '@/lib/saved-views';
import { useConnectionState } from '@/lib/use-items';
import { find, focusEntry } from './manage';
import { SavedViewNameBox } from './saved-view-name-box';
import { currentViews, publish, useViews } from './store';
import { OFF, refusal, writeViews } from './write';

export interface SavedViewRenameProps {
  /** The view that gets a new name. */
  id: string;
  /** "Save" and "Cancel" stand under the box (the phone sheet); in the sidebar Enter saves. */
  stacked: boolean;
}

/** The name box in place of an entry. */
export function SavedViewRename({ id, stacked }: SavedViewRenameProps) {
  const { views, renaming } = useViews();
  const off = OFF[useConnectionState()];
  // The view as listed; one deleted elsewhere meanwhile stands on as it was when the box opened.
  const view = views?.find((v) => v.id === id) ?? renaming?.view;
  if (!view) return null;
  const done = () => {
    publish({ renaming: null });
    focusEntry(id, renaming?.fromMenu ? 'button' : 'a');
  };
  const submit = async (name: string): Promise<string | undefined> => {
    // The same name writes nothing.
    if (name === view.name && find(id)) {
      done();
      return;
    }
    const refused = nameProblem(
      name,
      currentViews().filter((v) => v.id !== id)
    );
    if (refused) return refused;
    try {
      // Into its view; one deleted elsewhere comes back under the new name, which is what "Save once more" promises.
      await writeViews((set) => {
        const at = set.views.findIndex((v) => v.id === id);
        return { views: placed(set.views, { ...(set.views[at] ?? view), name }, at < 0 ? (renaming?.at ?? set.views.length) : at), home: set.home };
      });
    } catch (error) {
      return refusal(error);
    }
    done();
  };
  return <SavedViewNameBox label={`New name of “${view.name}”`} initial={view.name} buttons={stacked ? 'below' : 'none'} off={off} onSubmit={submit} onCancel={done} />;
}
