import { useEffect } from 'react';
import { ProjectNameDocument } from '@/graphql/views/generated';
import { client } from '@/lib/client';
import { setProject, useProjectName } from '@/lib/form-copy';

let asked = false;

/** The project's name for the copies of typed text, asked once per page; `undefined` until it is there. */
export function useProject(): string | undefined {
  const project = useProjectName();
  useEffect(() => {
    if (asked) return;
    asked = true;
    // Without an answer the copies go by the path alone, so that no form waits for a name.
    void client
      .query(ProjectNameDocument, {})
      .toPromise()
      .then(({ data }) => setProject(data?.projectName ?? ''));
  }, []);
  return project;
}
