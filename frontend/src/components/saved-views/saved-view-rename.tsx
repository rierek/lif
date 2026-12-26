import { useConnectionState } from '@/lib/use-items';
import { find, focusEntry, renameView } from './manage';
import { SavedViewNameBox } from './saved-view-name-box';
import { publish, useViews } from './store';
import { OFF } from './write';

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
  const submit = async (name: string) => {
    const refused = await renameView(view, name, renaming?.at);
    if (refused === undefined) done();
    return refused;
  };
  return <SavedViewNameBox label={`New name of “${view.name}”`} initial={view.name} buttons={stacked ? 'below' : 'none'} off={off} onSubmit={submit} onCancel={done} />;
}
