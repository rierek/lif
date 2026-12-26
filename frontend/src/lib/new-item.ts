/** What the form of a new item starts with beyond its URL (`new=1&parent=`): it travels in the history entry, so a reload keeps it. */
export interface NewItemStart {
  title?: string;
  type?: string;
  /** Started as "New child": the form is named so. */
  child?: boolean;
  /**
   * With "Create another": the item created just before, which the form names. Its type, priority and tags are what the form starts
   * with, so they count as nothing typed; its parent is the `parent` of the URL.
   */
  previous?: { id: string; title: string; type: string; priority: string; tags: readonly string[] };
}

/** The ways to start the form, loaded with the first of them. */
export const startWays = () => import('@/lib/start-new-item');

/** The ways into Waves (`W`, "Show waves"), loaded with the first of them. */
export const waysToWaves = () => import('@/lib/show-waves');
