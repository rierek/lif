import { Outlet, useParams, useRouter } from '@tanstack/react-router';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { closeDetail } from '@/lib/history';
import { basepath } from '@/lib/paths';
import { useItem } from '@/lib/use-items';

export function ItemDrawer() {
  const { id } = useParams({ from: '/items/$id' });
  const item = useItem(id);
  const { history } = useRouter();
  return (
    <Drawer open onOpenChange={(open) => !open && closeDetail(history, basepath)}>
      <DrawerContent>
        <DrawerTitle>{item?.title ?? 'Loading'}</DrawerTitle>
        <Outlet />
      </DrawerContent>
    </Drawer>
  );
}
