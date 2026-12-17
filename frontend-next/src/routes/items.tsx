import { Outlet } from '@tanstack/react-router';
import { ItemsTable } from '@/components/items-table/items-table';

export function ItemsPage() {
  return (
    <>
      <ItemsTable />
      <Outlet />
    </>
  );
}
