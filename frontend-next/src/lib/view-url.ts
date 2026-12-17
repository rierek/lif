import { decode, encode, type DataViewState, type UrlBase } from '@/components/data-view/data-view';

/** What the items view starts with: manual order, the tag column hidden. A state equal to it leaves the URL clean. */
export const VIEW_BASE: UrlBase = { sort: [], hidden: ['tags'] };

/** The router keeps the data-view query string whole under one key, so repeated parameters (`f.status=a&f.status=b`) survive. */
export interface ViewSearch {
  view?: string;
}

export const parseSearch = (search: string): Record<string, unknown> => ({ view: search.replace(/^\?/, '') });

export const stringifySearch = (search: Record<string, unknown>): string => (typeof search.view === 'string' && search.view !== '' ? `?${search.view}` : '');

export const viewToSearch = (state: DataViewState): ViewSearch => ({ view: encode(state, VIEW_BASE).toString() || undefined });

export const searchToView = (search: ViewSearch): DataViewState => decode(search.view ?? '', VIEW_BASE);
