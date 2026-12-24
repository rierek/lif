import { nameProblem } from '@/lib/saved-view-write';
import { useConnectionState } from '@/lib/use-items';
import { find, focusEntry } from './manage';
import { SavedViewNameBox } from './saved-view-name-box';
import { currentViews, publish, say, useViews } from './store';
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
  const view = views?.find((v) => v.id === id);
  if (!view) return null;
  const done = () => {
    publish({ renaming: null });
    focusEntry(id, renaming?.fromMenu ? 'button' : 'a');
  };
  const submit = async (name: string): Promise<string | undefined> => {
    // The same name writes nothing.
    if (name === view.name) {
      done();
      return;
    }
    const refused = nameProblem(
      name,
      currentViews().filter((v) => v.id !== id)
    );
    if (refused) return refused;
    try {
      await writeViews((set) => ({ views: set.views.map((v) => (v.id === id ? { ...v, name } : v)), home: set.home }));
    } catch (error) {
      if (find(id)) return refusal(error);
      publish({ renaming: null });
      say(`“${view.name}” was deleted elsewhere.`);
      return;
    }
    done();
  };
  return <SavedViewNameBox label={`New name of “${view.name}”`} initial={view.name} buttons={stacked ? 'below' : 'none'} off={off} onSubmit={submit} onCancel={done} />;
}
