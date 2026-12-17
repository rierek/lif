import { Outlet, useNavigate, useParams } from '@tanstack/react-router';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useItem } from '@/lib/use-items';

export function ItemDrawer() {
  const { id } = useParams({ from: '/items/$id' });
  const item = useItem(id);
  const navigate = useNavigate();
  return (
    <Drawer open onOpenChange={(open) => !open && navigate({ to: '/items' })}>
      <DrawerContent>
        <DrawerTitle>{item?.title ?? 'Loading'}</DrawerTitle>
        <Outlet />
      </DrawerContent>
    </Drawer>
  );
}
