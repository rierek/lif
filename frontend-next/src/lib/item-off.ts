/** The reason an open drawer gives for taking no change of its item now (its form with changes, a conflict), by item ID. */
export const itemOffs = new Map<string, string>();

/** Also why the status menu is off while the form holds changes: a status pick would send them with it. */
export const FORM_FIRST = 'Save or cancel the changes of the form first.';
