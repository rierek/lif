import { useEffect, useRef, useState } from 'react';
import { ProjectNameDocument } from '@/graphql/views/generated';
import { client } from '@/lib/client';
import type { Row } from '@/lib/live-store';
import { useConnectionState } from '@/lib/use-items';
import { basepath } from '@/lib/paths';
import { arrive, leave, parseRecord, versionsOf, type Visit, type VisitRecord } from '@/lib/visit';

// Storage refused or full: every visit is a first one, without an error.
function read(key: string): VisitRecord | null {
  try {
    return parseRecord(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function write(key: string, record: VisitRecord): void {
  try {
    localStorage.setItem(key, JSON.stringify(record));
  } catch {
    // no record: the next visit is a first one
  }
}

/** Whether this showing will find no earlier visit, as far as that is known before the project's name is there. */
function isNewcomer(): boolean {
  try {
    const key = Object.keys(localStorage).find((name) => name.startsWith(`lif.start:${basepath}:`));
    return arrive(key ? read(key) : null, {}, Date.now()).base === null;
  } catch {
    return true;
  }
}

/**
 * The visit of Start the list of changes compares with: `base` is `undefined` until the rows and the project's name are
 * there, `null` without an earlier visit. `first` while this is the showing that records the first visit of this browser.
 * The name is in the storage key: two projects can use one port one after the other.
 */
export function useVisit(rows: ReadonlyMap<string, Row>, loaded: boolean): { base: Visit | null | undefined; first: boolean; newcomer: boolean } {
  const [newcomer] = useState(isNewcomer);
  const [project, setProject] = useState<string>();
  const [base, setBase] = useState<Visit | null>();
  const [first, setFirst] = useState(false);
  const latest = useRef(rows);
  latest.current = rows;
  const connection = useConnectionState();
  // Asked again when the connection returns, until the name has come.
  useEffect(() => {
    if (project !== undefined || connection === 'stale') return;
    void client
      .query(ProjectNameDocument, {})
      .toPromise()
      .then(({ data }) => data && setProject(data.projectName));
  }, [connection, project]);
  useEffect(() => {
    if (project === undefined || !loaded) return;
    const key = `lif.start:${basepath}:${project}`;
    let seen: Visit | null = null;
    const show = () => {
      const stored = read(key);
      const record = arrive(stored, versionsOf(latest.current.values()), Date.now());
      write(key, record);
      // Sticky: a second run of this effect (or the tab shown again) reads the record this showing wrote.
      if (record.base === null && record !== stored) setFirst(true);
      seen = record.base;
      setBase(seen);
    };
    const hide = () => {
      const stored = read(key);
      write(key, leave(stored ? stored.base : seen, versionsOf(latest.current.values()), Date.now()));
    };
    const onVisibility = () => (document.visibilityState === 'hidden' ? hide() : show());
    show();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      // A hidden tab has been written already.
      if (document.visibilityState !== 'hidden') hide();
    };
  }, [project, loaded]);
  return { base, first, newcomer };
}
