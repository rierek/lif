import { useMemo } from 'react';
import { useBlockedIds } from '@/lib/blocked';
import { orderConfig, type OrderConfig } from '@/lib/order';
import { useWorkflow } from '@/lib/workflow';

/** What `orderRows` reads of the workflow and the server's blocked marks, for a list of items. */
export function useOrderConfig(): OrderConfig {
  const workflow = useWorkflow();
  const blocked = useBlockedIds();
  return useMemo(() => ({ ...orderConfig(workflow), blocked }), [workflow, blocked]);
}
