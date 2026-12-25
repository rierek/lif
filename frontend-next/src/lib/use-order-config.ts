import { useMemo } from 'react';
import { useBlockedIds } from '@/lib/blocked';
import type { OrderConfig } from '@/lib/order';
import { useWorkflow } from '@/lib/workflow';

/** What `orderRows` reads of the workflow and the server's blocked marks, for a list of items. */
export function useOrderConfig(): OrderConfig {
  const workflow = useWorkflow();
  const blocked = useBlockedIds();
  return useMemo(
    () => ({
      statuses: workflow.statuses.map((e) => e.name),
      priorities: workflow.priorities.map((e) => e.name),
      types: workflow.types.map((e) => e.name),
      defaultPriority: workflow.defaults.priority,
      blocked
    }),
    [workflow, blocked]
  );
}
