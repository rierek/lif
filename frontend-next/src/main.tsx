import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'urql';
import { RouterProvider } from '@tanstack/react-router';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { ensureParentsBelow } from '@/lib/history';
import { startLiveStore } from '@/lib/live';
import { basepath } from '@/lib/paths';
import { startWorkflowStore } from '@/lib/workflow';
import { router } from '@/router';
import './index.css';

startLiveStore();
// The marker lets e2e tests tell "status unknown" from "workflow not loaded yet".
void startWorkflowStore(client).then(() => document.documentElement.setAttribute('data-workflow', 'ready'));
startBlockedStore(client);

// A deep link must not be the only entry: system Back shows the list.
ensureParentsBelow(router.history, basepath);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider value={client}>
      <RouterProvider router={router} />
    </Provider>
  </StrictMode>
);
