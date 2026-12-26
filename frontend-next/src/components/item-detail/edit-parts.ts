// The parts of the edit form of an item: they load with the first pencil, not with the drawer. In one place, so that a menu can put
// them in place before its "Edit" is picked: a part that is still to be drawn leaves the typed letters to the page.
import { lazyPart } from '@/lib/lazy-part';

export const ItemEditForm = lazyPart(() => import('@/components/item-edit/item-edit-form').then((m) => m.ItemEditForm));
export const DescriptionField = lazyPart(() => import('@/components/item-edit/description-field').then((m) => m.DescriptionField));
export const ExtraKeysField = lazyPart(() => import('@/components/item-edit/extra-keys-field').then((m) => m.ExtraKeysField));

export const placeEditForm = () => Promise.allSettled([ItemEditForm.place(), DescriptionField.place(), ExtraKeysField.place()]);
