import { Outlet, useNavigate } from '@tanstack/react-router';
import { useQuery } from 'urql';
import { ItemListDocument } from '@/graphql/generated';

export function ItemsPage() {
  const [{ data, error }] = useQuery({ query: ItemListDocument });
  const navigate = useNavigate();
  if (error) return <p role="alert">{error.message}</p>;
  return (
    <>
      <table className="w-full text-left">
        <thead>
          <tr>
            <th>Title</th>
            <th>Status</th>
            <th>Type</th>
            <th>Priority</th>
          </tr>
        </thead>
        <tbody>
          {data?.items.map((item) => (
            <tr
              key={item.id}
              className="cursor-pointer"
              onClick={() => navigate({ to: '/items/$id', params: { id: item.id } })}
            >
              <td>{item.title}</td>
              <td>{item.status}</td>
              <td>{item.type}</td>
              <td>{item.priority}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Outlet />
    </>
  );
}
