import { Outlet, useParams, useRouter } from '@tanstack/react-router';
import { useQuery } from 'urql';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { ItemDetailDocument } from '@/graphql/generated';
import { closeDetail } from '@/lib/history';
import { basepath } from '@/lib/paths';

export function ItemDrawer() {
  const { id } = useParams({ from: '/items/$id' });
  const [{ data }] = useQuery({ query: ItemDetailDocument, variables: { id } });
  const { history } = useRouter();
  return (
    <Drawer open onOpenChange={(open) => !open && closeDetail(history, basepath)}>
      <DrawerContent>
        <DrawerTitle>{data?.item?.title ?? 'Loading'}</DrawerTitle>
        <Outlet />
      </DrawerContent>
    </Drawer>
  );
}
