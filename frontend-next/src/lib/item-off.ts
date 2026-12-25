/** The reason an open drawer gives for taking no change of its item now (its form with changes, a conflict), by item ID. */
export const itemOffs = new Map<string, string>();

const listeners = new Set<() => void>();

/** A set that tells who reads it when it changes: a view that draws the held state must draw again. */
class Told extends Set<string> {
  add(id: string) {
    super.add(id);
    listeners.forEach((listener) => listener());
    return this;
  }
  delete(id: string) {
    const had = super.delete(id);
    listeners.forEach((listener) => listener());
    return had;
  }
}

/** The items a command (a move into or out of the archive) is writing now. */
export const commandsRunning: Set<string> = new Told();

export function subscribeCommands(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Also why the status menu is off while the form holds changes: a status pick would send them with it. */
export const FORM_FIRST = 'Save or cancel the changes of the form first.';
