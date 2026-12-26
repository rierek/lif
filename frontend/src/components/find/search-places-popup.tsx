import { MenuPopup, type PopupProps } from '@/components/data-table/data-table-menus';
import { DropdownMenuCheckboxItem, DropdownMenuGroup } from '@/components/ui/dropdown-menu';
import { PLACE_NAMES, SEARCH_PLACES, placesOf, searchChoice } from '@/lib/search-places';
import type { SearchPlacesMenuProps } from './search-places-menu';

type SearchPlacesPopupProps = SearchPlacesMenuProps & {
  /** What the button hands over (`useMenuTrigger`): open, the button, and which entry takes the focus. */
  popup: Omit<PopupProps, 'children' | 'align'>;
};

/** The menu of SearchPlacesMenu, loaded on the first focus, hover or press of its button. A check keeps it open; the last one stays. */
export function SearchPlacesPopup({ popup, places, onChange }: SearchPlacesPopupProps) {
  const checked = placesOf(places);
  return (
    <MenuPopup {...popup} align="end">
      <DropdownMenuGroup label="Search in">
        {SEARCH_PLACES.map((place) => {
          const last = checked.length === 1 && checked[0] === place;
          return (
            <DropdownMenuCheckboxItem
              key={place}
              checked={checked.includes(place)}
              disabled={last}
              description={last ? 'One place stays on.' : undefined}
              onCheckedChange={(on) => onChange(searchChoice(on ? [...checked, place] : checked.filter((each) => each !== place)))}
            >
              {PLACE_NAMES[place]}
            </DropdownMenuCheckboxItem>
          );
        })}
      </DropdownMenuGroup>
    </MenuPopup>
  );
}
