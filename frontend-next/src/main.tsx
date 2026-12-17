import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'urql';
import { RouterProvider } from '@tanstack/react-router';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live-store';
import { startWorkflowStore } from '@/lib/workflow';
import { router } from '@/router';
import './index.css';

startLiveStore(client);
void startWorkflowStore(client);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider value={client}>
      <RouterProvider router={router} />
    </Provider>
  </StrictMode>
);
