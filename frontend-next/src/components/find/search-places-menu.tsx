import { ChevronDown } from 'lucide-react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { inPlaces, type SearchPlace } from '@/lib/search-places';

// The menu loads on the first focus, hover or press of the button, with the Base UI menu code of the other menus.
const loadPopup = () => import('./search-places-popup');

export interface SearchPlacesMenuProps {
  /** The chosen places as the view holds them (`searchChoice`); empty: the usual ones. */
  places: readonly SearchPlace[];
  /** Another choice, written the same way. */
  onChange: (places: SearchPlace[]) => void;
}

/** Where the search looks, at the end of the search field: "in title, description ⌄" opens the three places. */
export function SearchPlacesMenu({ places, onChange }: SearchPlacesMenuProps) {
  const { mod, props, popup } = useMenuTrigger(loadPopup);
  const words = inPlaces(places);
  return (
    <>
      <Button label={`Search ${words}`} className="shrink-0 data-popup-open:bg-inset" {...props}>
        {words}
        <Icon glyph={ChevronDown} size="small" />
      </Button>
      {mod && <mod.SearchPlacesPopup popup={popup} places={places} onChange={onChange} />}
    </>
  );
}
