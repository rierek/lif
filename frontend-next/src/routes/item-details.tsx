import { useParams } from '@tanstack/react-router';
import { useQuery } from 'urql';
import { ItemDetailDocument } from '@/graphql/generated';

export function ItemDetails() {
  const { id } = useParams({ from: '/items/$id/details' });
  const [{ data }] = useQuery({ query: ItemDetailDocument, variables: { id } });
  const item = data?.item;
  return (
    <section data-testid="details" className="grid gap-2 p-4">
      <p>
        {item?.status} · {item?.type} · {item?.priority}
      </p>
      <pre className="whitespace-pre-wrap">{item?.body}</pre>
    </section>
  );
}
