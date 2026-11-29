/** The page's entry point: mounts the app where `index.html` says. */
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';

import {App} from './app.js';

const mount = document.getElementById('app');
if (mount === null) {
  throw new Error('index.html has no element with the id "app".');
}
createRoot(mount).render(
  <StrictMode>
    <App />
  </StrictMode>
);
