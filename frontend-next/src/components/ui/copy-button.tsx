import { useEffect, useRef, useState } from 'react';
import { Button } from './button';

type CopyButtonProps = {
  /** The text it shows and copies (an item id), in monospace. */
  text: string;
  /** What the text is, for the accessible name: "Copy the id beans-1". */
  what: string;
  /** What the button says in place of the text, for a text too long to print. */
  label?: string;
};

/** A text that copies itself on a click; for a moment its name says Copied. */
export function CopyButton({ text, what, label }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1500);
      },
      () => undefined
    );
  };
  return (
    <Button
      appearance={label ? 'outline' : 'link'}
      size="small"
      label={label ? undefined : copied ? `Copied ${text}` : `Copy ${what} ${text}`}
      // The ID is a control of its own, not a link in a line of text: its 16 px line takes a 44 px hit area under a coarse pointer.
      className={label ? undefined : 'min-w-0 shrink pointer-coarse:after:block pointer-coarse:after:-inset-y-3.5'}
      onClick={copy}
    >
      {label ? (copied ? 'Copied' : label) : <span className="truncate font-mono">{text}</span>}
    </Button>
  );
}
