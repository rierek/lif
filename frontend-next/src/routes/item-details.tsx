import { useParams } from '@tanstack/react-router';
import { useQuery } from 'urql';
import { ItemBodyDocument } from '@/graphql/generated';
import { useItem } from '@/lib/use-items';
import { StatusBadge } from '@/lib/workflow-badge';

export function ItemDetails() {
  const { id } = useParams({ from: '/items/$id/details' });
  const item = useItem(id);
  // The body is not a row field: it loads with the open item only.
  const [{ data }] = useQuery({ query: ItemBodyDocument, variables: { id } });
  return (
    <section data-testid="details" className="grid gap-2 p-4">
      <p>
        {item && <StatusBadge status={item.status} />} · {item?.type} · {item?.priority}
      </p>
      <pre className="whitespace-pre-wrap">{data?.item?.body}</pre>
    </section>
  );
}
