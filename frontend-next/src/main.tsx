import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'urql';
import { RouterProvider } from '@tanstack/react-router';
import { client } from '@/lib/client';
import { ensureParentsBelow } from '@/lib/history';
import { basepath } from '@/lib/paths';
import { router } from '@/router';
import './index.css';

// A deep link must not be the only entry: system Back shows the list.
ensureParentsBelow(router.history, basepath);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider value={client}>
      <RouterProvider router={router} />
    </Provider>
  </StrictMode>
);
