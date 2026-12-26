import type { TypedDocumentNode as DocumentNode } from 'urql';

/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** Type of change that occurred to an item */
export enum ChangeType {
  Created = 'CREATED',
  Deleted = 'DELETED',
  /** All existing items sent as a single batch when subscription starts (emitted when includeInitial=true) */
  InitialSnapshot = 'INITIAL_SNAPSHOT',
  Updated = 'UPDATED'
}

/** A close mutation that sets a fixed status. */
export enum CloseVerb {
  Complete = 'COMPLETE',
  Scrap = 'SCRAP'
}

/** Filter options for querying items */
export type ItemFilter = {
  /** Include only items blocked by this specific item ID (via blocked_by field) */
  blockedById?: string | null | undefined;
  /** Include only items that are blocking this specific item ID */
  blockingId?: string | null | undefined;
  /** Include only the descendants of this item (children, grandchildren, ...), not the item itself. An unknown ID is an error. */
  descendantsOf?: string | number | null | undefined;
  /** Include only the items that may be a blocking or blocked-by target of this item: not the item, not its descendants, not its ancestors. An unknown ID is an error. */
  eligibleLinkFor?: string | number | null | undefined;
  /** Include only the items that may become the parent of all of these items: valid parent type, not one of them, not a descendant of one of them, not in an archive status. An unknown ID is an error. */
  eligibleParentFor?: Array<string | number> | null | undefined;
  /** Include only the items that may become the parent of a new item of this type (the type rule and the archive rule of eligibleParentFor, nothing to exclude). An unknown type counts as the lowest rank, as everywhere else. */
  eligibleParentForType?: string | null | undefined;
  /** Leave out the items of the archive directory. Without it the queries include them, while itemChanged leaves them out unless includeArchived is true */
  excludeArchived?: boolean | null | undefined;
  /** Exclude items that inherit a terminal status (scrapped or completed) from an ancestor */
  excludeImplicitTerminal?: boolean | null | undefined;
  /** Exclude items with these priorities */
  excludePriority?: Array<string> | null | undefined;
  /** Exclude items with these statuses */
  excludeStatus?: Array<string> | null | undefined;
  /** Exclude items with any of these tags */
  excludeTags?: Array<string> | null | undefined;
  /** Exclude items with these types */
  excludeType?: Array<string> | null | undefined;
  /** Include only items that have explicit blocked-by entries */
  hasBlockedBy?: boolean | null | undefined;
  /** Include only items that are blocking other items */
  hasBlocking?: boolean | null | undefined;
  /** Include only items with a parent */
  hasParent?: boolean | null | undefined;
  /** Include items that are blocked — explicitly (direct blockers) or implicitly (ancestor is blocked) */
  isBlocked?: boolean | null | undefined;
  /** Filter items that are explicitly blocked (have direct active blockers) */
  isExplicitlyBlocked?: boolean | null | undefined;
  /** Filter items that are implicitly blocked (an ancestor in the parent chain is blocked) */
  isImplicitlyBlocked?: boolean | null | undefined;
  /** Exclude items that have explicit blocked-by entries */
  noBlockedBy?: boolean | null | undefined;
  /** Exclude items that are blocking other items */
  noBlocking?: boolean | null | undefined;
  /** Exclude items that have a parent */
  noParent?: boolean | null | undefined;
  /** Include only items with this specific parent ID */
  parentId?: string | null | undefined;
  /** Include only items with these priorities (OR logic) */
  priority?: Array<string> | null | undefined;
  /**
   * Include only items that are ready to work on: the rule of `lif list --ready` and `lif next`. Not blocked (an ancestor's
   * blocker counts), not in progress, draft or in an archive status, no scrapped or completed ancestor, and not a container
   * type. It is added to the other fields of the filter; with `isBlocked: true` nothing can match.
   * The next item to start, the one `lif next` shows, is the first ID of `itemIds(filter: {ready: true})`; subscribe with
   * itemIdsChanged to follow it.
   */
  ready?: boolean | null | undefined;
  /**
   * Full-text search across slug, title, and body using Bleve query syntax.
   *
   * Examples:
   * - "login" - exact term match
   * - "login~" - fuzzy match (1 edit distance)
   * - "login~2" - fuzzy match (2 edit distance)
   * - "log*" - wildcard prefix
   * - "\"user login\"" - exact phrase
   * - "user login" - either term (a list of terms is an OR)
   * - "+user +login" - both terms required
   * - "login -user" - "login" without "user"
   * - "slug:auth" - search only slug field
   * - "title:login" - search only title field
   * - "body:auth" - search only body field
   * - "meta:gate" - search only tags and extra fields (whole words)
   */
  search?: string | null | undefined;
  /**
   * The places search looks in, joined with "or". Empty or absent means TITLE and
   * BODY. A part of the search that names its own field (title:login) keeps it.
   * Without search it has no effect.
   */
  searchIn?: Array<SearchField> | null | undefined;
  /** Include only items with these statuses (OR logic) */
  status?: Array<string> | null | undefined;
  /** Include only items with any of these tags (OR logic) */
  tags?: Array<string> | null | undefined;
  /** Include only items with these types (OR logic) */
  type?: Array<string> | null | undefined;
};

/** A place of an item that ItemFilter.search can look in. */
export enum SearchField {
  /** The body text */
  Body = 'BODY',
  /** Tags, and names and values of extra fields */
  Meta = 'META',
  /** Title, ID and file name */
  Title = 'TITLE'
}

export type ItemRowFragment = { id: string, slug: string | null, title: string, status: string, type: string, priority: string, tags: Array<string>, createdAt: string, updatedAt: string, order: string, etag: string, parentId: string | null, blockingIds: Array<string>, blockedByIds: Array<string>, archived: boolean };

export type SavedViewsAllFragment = { home: string | null, version: string, views: Array<{ id: string, name: string, query: string }> };

export type ItemChangedSubscriptionVariables = Exact<{
  onlyArchived?: boolean | null | undefined;
}>;


export type ItemChangedSubscription = { itemChanged: { type: ChangeType, itemId: string, item: { id: string, slug: string | null, title: string, status: string, type: string, priority: string, tags: Array<string>, createdAt: string, updatedAt: string, order: string, etag: string, parentId: string | null, blockingIds: Array<string>, blockedByIds: Array<string>, archived: boolean } | null, items: Array<{ id: string, slug: string | null, title: string, status: string, type: string, priority: string, tags: Array<string>, createdAt: string, updatedAt: string, order: string, etag: string, parentId: string | null, blockingIds: Array<string>, blockedByIds: Array<string>, archived: boolean }> | null } };

export type ItemIdsChangedSubscriptionVariables = Exact<{
  filter?: ItemFilter | null | undefined;
}>;


export type ItemIdsChangedSubscription = { itemIdsChanged: Array<string> };

export type WorkflowValueFragment = { name: string, color: string, archive: boolean | null, closedBy: CloseVerb | null, started: boolean, short: string | null, symbol: string | null, description: string | null, rank: number | null, emphasis: boolean | null, roadmap: boolean | null, allowedParents: Array<string> | null, childTypes: Array<string> | null };

export type WorkflowQueryVariables = Exact<{ [key: string]: never; }>;


export type WorkflowQuery = { idPrefixes: Array<string>, statuses: Array<{ name: string, color: string, archive: boolean | null, closedBy: CloseVerb | null, started: boolean, short: string | null, symbol: string | null, description: string | null, rank: number | null, emphasis: boolean | null, roadmap: boolean | null, allowedParents: Array<string> | null, childTypes: Array<string> | null }>, types: Array<{ name: string, color: string, archive: boolean | null, closedBy: CloseVerb | null, started: boolean, short: string | null, symbol: string | null, description: string | null, rank: number | null, emphasis: boolean | null, roadmap: boolean | null, allowedParents: Array<string> | null, childTypes: Array<string> | null }>, priorities: Array<{ name: string, color: string, archive: boolean | null, closedBy: CloseVerb | null, started: boolean, short: string | null, symbol: string | null, description: string | null, rank: number | null, emphasis: boolean | null, roadmap: boolean | null, allowedParents: Array<string> | null, childTypes: Array<string> | null }>, createDefaults: { status: string, type: string, priority: string } };

export type BlockedIdsQueryVariables = Exact<{ [key: string]: never; }>;


export type BlockedIdsQuery = { items: Array<{ id: string }> };

export const ItemRowFragmentDoc = {"kind":"Document","definitions":[{"kind":"FragmentDefinition","name":{"kind":"Name","value":"ItemRow"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Item"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"slug"}},{"kind":"Field","name":{"kind":"Name","value":"title"}},{"kind":"Field","name":{"kind":"Name","value":"status"}},{"kind":"Field","name":{"kind":"Name","value":"type"}},{"kind":"Field","name":{"kind":"Name","value":"priority"}},{"kind":"Field","name":{"kind":"Name","value":"tags"}},{"kind":"Field","name":{"kind":"Name","value":"createdAt"}},{"kind":"Field","name":{"kind":"Name","value":"updatedAt"}},{"kind":"Field","name":{"kind":"Name","value":"order"}},{"kind":"Field","name":{"kind":"Name","value":"etag"}},{"kind":"Field","name":{"kind":"Name","value":"parentId"}},{"kind":"Field","name":{"kind":"Name","value":"blockingIds"}},{"kind":"Field","name":{"kind":"Name","value":"blockedByIds"}},{"kind":"Field","name":{"kind":"Name","value":"archived"}}]}}]} as unknown as DocumentNode<ItemRowFragment, unknown>;
export const SavedViewsAllFragmentDoc = {"kind":"Document","definitions":[{"kind":"FragmentDefinition","name":{"kind":"Name","value":"SavedViewsAll"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"SavedViews"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"views"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"query"}}]}},{"kind":"Field","name":{"kind":"Name","value":"home"}},{"kind":"Field","name":{"kind":"Name","value":"version"}}]}}]} as unknown as DocumentNode<SavedViewsAllFragment, unknown>;
export const WorkflowValueFragmentDoc = {"kind":"Document","definitions":[{"kind":"FragmentDefinition","name":{"kind":"Name","value":"WorkflowValue"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"ConfigValue"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"color"}},{"kind":"Field","name":{"kind":"Name","value":"archive"}},{"kind":"Field","name":{"kind":"Name","value":"closedBy"}},{"kind":"Field","name":{"kind":"Name","value":"started"}},{"kind":"Field","name":{"kind":"Name","value":"short"}},{"kind":"Field","name":{"kind":"Name","value":"symbol"}},{"kind":"Field","name":{"kind":"Name","value":"description"}},{"kind":"Field","name":{"kind":"Name","value":"rank"}},{"kind":"Field","name":{"kind":"Name","value":"emphasis"}},{"kind":"Field","name":{"kind":"Name","value":"roadmap"}},{"kind":"Field","name":{"kind":"Name","value":"allowedParents"}},{"kind":"Field","name":{"kind":"Name","value":"childTypes"}}]}}]} as unknown as DocumentNode<WorkflowValueFragment, unknown>;
export const ItemChangedDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"subscription","name":{"kind":"Name","value":"ItemChanged"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"onlyArchived"}},"type":{"kind":"NamedType","name":{"kind":"Name","value":"Boolean"}},"defaultValue":{"kind":"BooleanValue","value":false}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"itemChanged"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"includeInitial"},"value":{"kind":"BooleanValue","value":true}},{"kind":"Argument","name":{"kind":"Name","value":"includeArchived"},"value":{"kind":"BooleanValue","value":false}},{"kind":"Argument","name":{"kind":"Name","value":"onlyArchived"},"value":{"kind":"Variable","name":{"kind":"Name","value":"onlyArchived"}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"type"}},{"kind":"Field","name":{"kind":"Name","value":"itemId"}},{"kind":"Field","name":{"kind":"Name","value":"item"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"ItemRow"}}]}},{"kind":"Field","name":{"kind":"Name","value":"items"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"ItemRow"}}]}}]}}]}},{"kind":"FragmentDefinition","name":{"kind":"Name","value":"ItemRow"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Item"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"slug"}},{"kind":"Field","name":{"kind":"Name","value":"title"}},{"kind":"Field","name":{"kind":"Name","value":"status"}},{"kind":"Field","name":{"kind":"Name","value":"type"}},{"kind":"Field","name":{"kind":"Name","value":"priority"}},{"kind":"Field","name":{"kind":"Name","value":"tags"}},{"kind":"Field","name":{"kind":"Name","value":"createdAt"}},{"kind":"Field","name":{"kind":"Name","value":"updatedAt"}},{"kind":"Field","name":{"kind":"Name","value":"order"}},{"kind":"Field","name":{"kind":"Name","value":"etag"}},{"kind":"Field","name":{"kind":"Name","value":"parentId"}},{"kind":"Field","name":{"kind":"Name","value":"blockingIds"}},{"kind":"Field","name":{"kind":"Name","value":"blockedByIds"}},{"kind":"Field","name":{"kind":"Name","value":"archived"}}]}}]} as unknown as DocumentNode<ItemChangedSubscription, ItemChangedSubscriptionVariables>;
export const ItemIdsChangedDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"subscription","name":{"kind":"Name","value":"ItemIdsChanged"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"filter"}},"type":{"kind":"NamedType","name":{"kind":"Name","value":"ItemFilter"}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"itemIdsChanged"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"filter"},"value":{"kind":"Variable","name":{"kind":"Name","value":"filter"}}}]}]}}]} as unknown as DocumentNode<ItemIdsChangedSubscription, ItemIdsChangedSubscriptionVariables>;
export const WorkflowDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"Workflow"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"idPrefixes"}},{"kind":"Field","name":{"kind":"Name","value":"statuses"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"WorkflowValue"}}]}},{"kind":"Field","name":{"kind":"Name","value":"types"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"WorkflowValue"}}]}},{"kind":"Field","name":{"kind":"Name","value":"priorities"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"WorkflowValue"}}]}},{"kind":"Field","name":{"kind":"Name","value":"createDefaults"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"status"}},{"kind":"Field","name":{"kind":"Name","value":"type"}},{"kind":"Field","name":{"kind":"Name","value":"priority"}}]}}]}},{"kind":"FragmentDefinition","name":{"kind":"Name","value":"WorkflowValue"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"ConfigValue"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"color"}},{"kind":"Field","name":{"kind":"Name","value":"archive"}},{"kind":"Field","name":{"kind":"Name","value":"closedBy"}},{"kind":"Field","name":{"kind":"Name","value":"started"}},{"kind":"Field","name":{"kind":"Name","value":"short"}},{"kind":"Field","name":{"kind":"Name","value":"symbol"}},{"kind":"Field","name":{"kind":"Name","value":"description"}},{"kind":"Field","name":{"kind":"Name","value":"rank"}},{"kind":"Field","name":{"kind":"Name","value":"emphasis"}},{"kind":"Field","name":{"kind":"Name","value":"roadmap"}},{"kind":"Field","name":{"kind":"Name","value":"allowedParents"}},{"kind":"Field","name":{"kind":"Name","value":"childTypes"}}]}}]} as unknown as DocumentNode<WorkflowQuery, WorkflowQueryVariables>;
export const BlockedIdsDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"BlockedIds"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"items"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"filter"},"value":{"kind":"ObjectValue","fields":[{"kind":"ObjectField","name":{"kind":"Name","value":"isBlocked"},"value":{"kind":"BooleanValue","value":true}}]}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}}]}}]}}]} as unknown as DocumentNode<BlockedIdsQuery, BlockedIdsQueryVariables>;