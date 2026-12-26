import { useId, type ReactNode } from 'react';
import { Text } from './text';

/** What a field control needs from its FormField: the id its label names and the id of the hint that describes it. */
export interface FieldIds {
  id: string;
  describedBy: string | undefined;
}

type FormFieldProps = {
  /** The visible name above the control. */
  label: string;
  /** A short line under the control that describes it ("Added to the end of the description."). */
  hint?: string;
  /**
   * The control. A function gets the ids for one field (`<TextField id={id} aria-describedby={describedBy} />`): the label names it.
   * A node is a group of controls (menus, pills, buttons): the label names the group.
   */
  children: ReactNode | ((ids: FieldIds) => ReactNode);
};

/** A label above one control, or above a group of controls it names, with an optional hint under it. */
export function FormField({ label, hint, children }: FormFieldProps) {
  const id = useId();
  const hintId = useId();
  const labelId = useId();
  const described = hint ? hintId : undefined;
  const hintLine = hint && (
    <Text variant="meta" id={hintId}>
      {hint}
    </Text>
  );
  if (typeof children === 'function') {
    return (
      <div className="grid gap-1">
        <label htmlFor={id}>
          <Text variant="label">{label}</Text>
        </label>
        {children({ id, describedBy: described })}
        {hintLine}
      </div>
    );
  }
  return (
    <div role="group" aria-labelledby={labelId} aria-describedby={described} className="grid justify-items-start gap-1">
      <Text variant="label" id={labelId}>
        {label}
      </Text>
      {children}
      {hintLine}
    </div>
  );
}
