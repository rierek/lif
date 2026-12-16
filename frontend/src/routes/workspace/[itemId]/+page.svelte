<script lang="ts">
  import { page } from '$app/state';
  import WorkspaceView from '#lib/components/WorkspaceView.svelte';
  import { configStore } from '#lib/config.svelte.js';

  const worktreeId = $derived(page.params.itemId!);
</script>

{#if configStore.agentEnabled}
  {#key worktreeId}
    <WorkspaceView {worktreeId} />
  {/key}
{/if}
