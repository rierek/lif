import { Outlet, useNavigate, useParams } from '@tanstack/react-router';
import { useQuery } from 'urql';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { ItemDetailDocument } from '@/graphql/generated';

export function ItemDrawer() {
  const { id } = useParams({ from: '/items/$id' });
  const [{ data }] = useQuery({ query: ItemDetailDocument, variables: { id } });
  const navigate = useNavigate();
  return (
    <Drawer open onOpenChange={(open) => !open && navigate({ to: '/items' })}>
      <DrawerContent>
        <DrawerTitle>{data?.item?.title ?? 'Loading'}</DrawerTitle>
        <Outlet />
      </DrawerContent>
    </Drawer>
  );
}
