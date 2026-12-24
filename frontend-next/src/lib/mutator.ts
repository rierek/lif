import { client, connection, writeContext } from '@/lib/client';
import { createMutator } from '@/lib/mutate';

/**
 * The item writes of the UI: etag required, 401/403 reported to the connection state.
 * A module of its own that only lazy code imports: the write documents stay out of the first load.
 */
export const mutator = createMutator(client, connection, writeContext);
