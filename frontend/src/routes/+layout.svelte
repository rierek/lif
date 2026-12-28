<script lang="ts">
  import './layout.css';
  import favicon from '#lib/assets/favicon.svg';
  import { preloadHighlighter } from '#lib/markdown.js';
  import { page } from '$app/state';
  import { onMount, onDestroy, untrack } from 'svelte';
  import { itemsStore } from '#lib/items.svelte.js';
  import { worktreeStore, MAIN_WORKSPACE_ID } from '#lib/worktrees.svelte.js';
  import { agentStatusesStore } from '#lib/agentStatuses.svelte.js';
  import { configStore } from '#lib/config.svelte.js';
  import { ui } from '#lib/uiState.svelte.js';
  import { theme } from '#lib/theme.svelte.js';
  import ItemForm from '#lib/components/ItemForm.svelte';
  import Sidebar from '#lib/components/Sidebar.svelte';
  import SplitPane from '#lib/components/SplitPane.svelte';

  preloadHighlighter();

  let { data, children } = $props();

  // Initialize UI state from load function data (runs before first render)
  $effect.pre(() => {
    ui.showPlanningChat = data.showPlanningChat;
    ui.showChanges = data.showChanges;
    ui.filterText = data.filterText;
  });

  // Sync UIState from URL path on every navigation
  $effect(() => {
    ui.syncFromUrl(page.url.pathname);
  });

  // Hydrate initial item selection from URL ?item= param (once, after activeView is set)
  let initialItemApplied = false;
  $effect(() => {
    if (!initialItemApplied && data.selectedItemId) {
      initialItemApplied = true;
      ui.selectItemById(data.selectedItemId);
    }
  });

  // Fall back to planning view if agents are disabled or the workspace's worktree is removed.
  // Wait for the config (and for worktreeStore) before checking — otherwise a cold page load
  // to a workspace route would redirect before the data arrives. Without agents the
  // worktreeStore never initializes, so the config alone decides.
  $effect(() => {
    if (ui.isPlanning || !configStore.loaded) return;
    if (
      !configStore.agentEnabled ||
      (worktreeStore.initialized &&
        ui.activeView !== MAIN_WORKSPACE_ID &&
        !worktreeStore.hasWorktree(ui.activeView))
    ) {
      ui.navigateTo('planning');
    }
  });

  // Follow display.theme once the config has loaded (it picks the dark flavour)
  $effect(() => {
    const name = configStore.theme;
    if (name) untrack(() => theme.setConfigured(name));
  });

  // The hub stores subscribe only when the server runs the agent hub. In
  // files-only mode (agent.enabled not true) nothing but items is subscribed.
  $effect(() => {
    if (!configStore.agentEnabled) return;
    worktreeStore.subscribe();
    agentStatusesStore.subscribe();
    return () => {
      worktreeStore.unsubscribe();
      agentStatusesStore.unsubscribe();
    };
  });

  onMount(() => {
    theme.init();
    configStore.load();
    itemsStore.subscribe();
  });

  onDestroy(() => {
    itemsStore.unsubscribe();
  });
</script>

<svelte:head>
  <title>{configStore.projectName ? `${configStore.projectName} — Lif` : 'Lif'}</title>
  <link rel="icon" href={favicon} />
</svelte:head>

<div class="flex h-screen flex-col bg-surface-alt">
  {#if itemsStore.error}
    <div class="m-4">
      <div class="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
        Error: {itemsStore.error}
      </div>
    </div>
  {:else}
    {#snippet sidebarPanel()}
      <Sidebar />
    {/snippet}

    {#snippet mainContent()}
      {@render children()}
    {/snippet}

    <SplitPane
      direction="horizontal"
      panels={[
        { content: sidebarPanel, size: 224, minSize: 150, maxSize: 400, persistKey: 'sidebar' },
        { content: mainContent }
      ]}
    />
  {/if}
</div>

{#if itemsStore.writeError}
  <div
    role="alert"
    class="fixed right-4 bottom-4 z-50 flex w-11/12 max-w-lg items-start gap-3 rounded-lg border border-danger/30 bg-surface px-4 py-3 text-sm text-danger shadow-xl"
  >
    <span class="max-h-48 min-w-0 flex-1 overflow-auto whitespace-pre-wrap">{itemsStore.writeError}</span>
    <button
      class="cursor-pointer px-1 text-danger/60 hover:text-danger"
      aria-label="Dismiss"
      onclick={() => (itemsStore.writeError = null)}
    >
      ✕
    </button>
  </div>
{/if}

{#if ui.showForm}
  <ItemForm
    item={ui.editingItem}
    onClose={() => ui.closeForm()}
    onSaved={(item) => ui.selectItem(item)}
  />
{/if}
