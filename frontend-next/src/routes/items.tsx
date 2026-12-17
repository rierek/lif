import { Outlet, useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useConnectionState, useSnapshot } from '@/lib/use-items';

// A fixed window of fixed-height rows keeps 6,000 items cheap to render.
// ponytail: stand-in until the FEK data-table (beans-de57) brings real virtualization.
const ROW_HEIGHT = 32;
const WINDOW = 80;
const OVERSCAN = 10;

export function ItemsPage() {
  const { rows } = useSnapshot();
  const stale = useConnectionState() === 'stale';
  const navigate = useNavigate();
  const [scrollTop, setScrollTop] = useState(0);
  const list = useMemo(() => [...rows.values()], [rows]);
  const start = Math.max(0, Math.min(Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN, list.length - WINDOW));
  const visible = list.slice(start, start + WINDOW);
  return (
    <>
      <div
        className="h-[calc(100vh-8rem)] overflow-auto"
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <table className="w-full text-left" aria-rowcount={list.length + 1}>
          <thead>
            <tr>
              <th>Title</th>
              <th>Status</th>
              <th>Type</th>
              <th>Priority</th>
            </tr>
          </thead>
          <tbody data-stale={stale || undefined} className={stale ? 'opacity-60' : undefined}>
            {start > 0 && <tr aria-hidden style={{ height: start * ROW_HEIGHT }} />}
            {visible.map((item) => (
              <tr
                key={item.id}
                className="cursor-pointer"
                style={{ height: ROW_HEIGHT }}
                onClick={() => navigate({ to: '/items/$id', params: { id: item.id } })}
              >
                <td>{item.title}</td>
                <td>{item.status}</td>
                <td>{item.type}</td>
                <td>{item.priority}</td>
              </tr>
            ))}
            {start + WINDOW < list.length && (
              <tr aria-hidden style={{ height: (list.length - start - WINDOW) * ROW_HEIGHT }} />
            )}
          </tbody>
        </table>
      </div>
      <Outlet />
    </>
  );
}
