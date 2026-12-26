import type { TypedDocumentNode as DocumentNode } from 'urql';

/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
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

export type ViewsQueryVariables = Exact<{ [key: string]: never; }>;


export type ViewsQuery = { views: { home: string | null, version: string, views: Array<{ id: string, name: string, query: string }> } };

export type ItemCountsChangedSubscriptionVariables = Exact<{
  filters: Array<ItemFilter> | ItemFilter;
}>;


export type ItemCountsChangedSubscription = { itemIdsChanged: Array<number | null> };

export type ProjectNameQueryVariables = Exact<{ [key: string]: never; }>;


export type ProjectNameQuery = { projectName: string };

export type BlockedCausesQueryVariables = Exact<{
  finished: Array<string> | string;
}>;


export type BlockedCausesQuery = { items: Array<{ id: string, activeBlockers: Array<{ id: string }> }> };

export type ProgressChangedSubscriptionVariables = Exact<{ [key: string]: never; }>;


export type ProgressChangedSubscription = { itemIdsChanged: Array<{ id: string, completed: number, total: number, percent: number }> };

export type IntegrityReportFragment = { issueCount: number, warningCount: number, findings: Array<{ rule: string, itemIds: Array<string>, field: string, value: string, via: Array<string>, file: string, reason: string, conflictLine: number, worktree: string, text: string, fixable: boolean, warning: boolean, items: Array<{ id: string, title: string }> }> };

export type IntegrityQueryVariables = Exact<{ [key: string]: never; }>;


export type IntegrityQuery = { integrity: { issueCount: number, warningCount: number, findings: Array<{ rule: string, itemIds: Array<string>, field: string, value: string, via: Array<string>, file: string, reason: string, conflictLine: number, worktree: string, text: string, fixable: boolean, warning: boolean, items: Array<{ id: string, title: string }> }> } };

export type IntegrityChangedSubscriptionVariables = Exact<{ [key: string]: never; }>;


export type IntegrityChangedSubscription = { integrityChanged: { issueCount: number, warningCount: number, findings: Array<{ rule: string, itemIds: Array<string>, field: string, value: string, via: Array<string>, file: string, reason: string, conflictLine: number, worktree: string, text: string, fixable: boolean, warning: boolean, items: Array<{ id: string, title: string }> }> } };

export const ItemRowFragmentDoc = {"kind":"Document","definitions":[{"kind":"FragmentDefinition","name":{"kind":"Name","value":"ItemRow"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Item"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"slug"}},{"kind":"Field","name":{"kind":"Name","value":"title"}},{"kind":"Field","name":{"kind":"Name","value":"status"}},{"kind":"Field","name":{"kind":"Name","value":"type"}},{"kind":"Field","name":{"kind":"Name","value":"priority"}},{"kind":"Field","name":{"kind":"Name","value":"tags"}},{"kind":"Field","name":{"kind":"Name","value":"createdAt"}},{"kind":"Field","name":{"kind":"Name","value":"updatedAt"}},{"kind":"Field","name":{"kind":"Name","value":"order"}},{"kind":"Field","name":{"kind":"Name","value":"etag"}},{"kind":"Field","name":{"kind":"Name","value":"parentId"}},{"kind":"Field","name":{"kind":"Name","value":"blockingIds"}},{"kind":"Field","name":{"kind":"Name","value":"blockedByIds"}},{"kind":"Field","name":{"kind":"Name","value":"archived"}}]}}]} as unknown as DocumentNode<ItemRowFragment, unknown>;
export const SavedViewsAllFragmentDoc = {"kind":"Document","definitions":[{"kind":"FragmentDefinition","name":{"kind":"Name","value":"SavedViewsAll"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"SavedViews"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"views"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"query"}}]}},{"kind":"Field","name":{"kind":"Name","value":"home"}},{"kind":"Field","name":{"kind":"Name","value":"version"}}]}}]} as unknown as DocumentNode<SavedViewsAllFragment, unknown>;
export const IntegrityReportFragmentDoc = {"kind":"Document","definitions":[{"kind":"FragmentDefinition","name":{"kind":"Name","value":"IntegrityReport"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Integrity"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"issueCount"}},{"kind":"Field","name":{"kind":"Name","value":"warningCount"}},{"kind":"Field","name":{"kind":"Name","value":"findings"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"rule"}},{"kind":"Field","name":{"kind":"Name","value":"itemIds"}},{"kind":"Field","name":{"kind":"Name","value":"items"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"title"}}]}},{"kind":"Field","name":{"kind":"Name","value":"field"}},{"kind":"Field","name":{"kind":"Name","value":"value"}},{"kind":"Field","name":{"kind":"Name","value":"via"}},{"kind":"Field","name":{"kind":"Name","value":"file"}},{"kind":"Field","name":{"kind":"Name","value":"reason"}},{"kind":"Field","name":{"kind":"Name","value":"conflictLine"}},{"kind":"Field","name":{"kind":"Name","value":"worktree"}},{"kind":"Field","name":{"kind":"Name","value":"text"}},{"kind":"Field","name":{"kind":"Name","value":"fixable"}},{"kind":"Field","name":{"kind":"Name","value":"warning"}}]}}]}}]} as unknown as DocumentNode<IntegrityReportFragment, unknown>;
export const ViewsDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"Views"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"views"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"SavedViewsAll"}}]}}]}},{"kind":"FragmentDefinition","name":{"kind":"Name","value":"SavedViewsAll"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"SavedViews"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"views"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"query"}}]}},{"kind":"Field","name":{"kind":"Name","value":"home"}},{"kind":"Field","name":{"kind":"Name","value":"version"}}]}}]} as unknown as DocumentNode<ViewsQuery, ViewsQueryVariables>;
export const ItemCountsChangedDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"subscription","name":{"kind":"Name","value":"ItemCountsChanged"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"filters"}},"type":{"kind":"NonNullType","type":{"kind":"ListType","type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"ItemFilter"}}}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","alias":{"kind":"Name","value":"itemIdsChanged"},"name":{"kind":"Name","value":"itemCountsChanged"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"filters"},"value":{"kind":"Variable","name":{"kind":"Name","value":"filters"}}}]}]}}]} as unknown as DocumentNode<ItemCountsChangedSubscription, ItemCountsChangedSubscriptionVariables>;
export const ProjectNameDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"ProjectName"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"projectName"}}]}}]} as unknown as DocumentNode<ProjectNameQuery, ProjectNameQueryVariables>;
export const BlockedCausesDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"BlockedCauses"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"finished"}},"type":{"kind":"NonNullType","type":{"kind":"ListType","type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"String"}}}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"items"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"filter"},"value":{"kind":"ObjectValue","fields":[{"kind":"ObjectField","name":{"kind":"Name","value":"isBlocked"},"value":{"kind":"BooleanValue","value":true}},{"kind":"ObjectField","name":{"kind":"Name","value":"excludeStatus"},"value":{"kind":"Variable","name":{"kind":"Name","value":"finished"}}},{"kind":"ObjectField","name":{"kind":"Name","value":"excludeArchived"},"value":{"kind":"BooleanValue","value":true}}]}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"activeBlockers"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}}]}}]}}]}}]} as unknown as DocumentNode<BlockedCausesQuery, BlockedCausesQueryVariables>;
export const ProgressChangedDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"subscription","name":{"kind":"Name","value":"ProgressChanged"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","alias":{"kind":"Name","value":"itemIdsChanged"},"name":{"kind":"Name","value":"progressChanged"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"completed"}},{"kind":"Field","name":{"kind":"Name","value":"total"}},{"kind":"Field","name":{"kind":"Name","value":"percent"}}]}}]}}]} as unknown as DocumentNode<ProgressChangedSubscription, ProgressChangedSubscriptionVariables>;
export const IntegrityDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"Integrity"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"integrity"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"IntegrityReport"}}]}}]}},{"kind":"FragmentDefinition","name":{"kind":"Name","value":"IntegrityReport"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Integrity"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"issueCount"}},{"kind":"Field","name":{"kind":"Name","value":"warningCount"}},{"kind":"Field","name":{"kind":"Name","value":"findings"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"rule"}},{"kind":"Field","name":{"kind":"Name","value":"itemIds"}},{"kind":"Field","name":{"kind":"Name","value":"items"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"title"}}]}},{"kind":"Field","name":{"kind":"Name","value":"field"}},{"kind":"Field","name":{"kind":"Name","value":"value"}},{"kind":"Field","name":{"kind":"Name","value":"via"}},{"kind":"Field","name":{"kind":"Name","value":"file"}},{"kind":"Field","name":{"kind":"Name","value":"reason"}},{"kind":"Field","name":{"kind":"Name","value":"conflictLine"}},{"kind":"Field","name":{"kind":"Name","value":"worktree"}},{"kind":"Field","name":{"kind":"Name","value":"text"}},{"kind":"Field","name":{"kind":"Name","value":"fixable"}},{"kind":"Field","name":{"kind":"Name","value":"warning"}}]}}]}}]} as unknown as DocumentNode<IntegrityQuery, IntegrityQueryVariables>;
export const IntegrityChangedDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"subscription","name":{"kind":"Name","value":"IntegrityChanged"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"integrityChanged"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"IntegrityReport"}}]}}]}},{"kind":"FragmentDefinition","name":{"kind":"Name","value":"IntegrityReport"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Integrity"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"issueCount"}},{"kind":"Field","name":{"kind":"Name","value":"warningCount"}},{"kind":"Field","name":{"kind":"Name","value":"findings"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"rule"}},{"kind":"Field","name":{"kind":"Name","value":"itemIds"}},{"kind":"Field","name":{"kind":"Name","value":"items"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"title"}}]}},{"kind":"Field","name":{"kind":"Name","value":"field"}},{"kind":"Field","name":{"kind":"Name","value":"value"}},{"kind":"Field","name":{"kind":"Name","value":"via"}},{"kind":"Field","name":{"kind":"Name","value":"file"}},{"kind":"Field","name":{"kind":"Name","value":"reason"}},{"kind":"Field","name":{"kind":"Name","value":"conflictLine"}},{"kind":"Field","name":{"kind":"Name","value":"worktree"}},{"kind":"Field","name":{"kind":"Name","value":"text"}},{"kind":"Field","name":{"kind":"Name","value":"fixable"}},{"kind":"Field","name":{"kind":"Name","value":"warning"}}]}}]}}]} as unknown as DocumentNode<IntegrityChangedSubscription, IntegrityChangedSubscriptionVariables>;