import React from 'react';
import ReactDOM from 'react-dom/client';
import LudoApp from '../ludo-app/LudoApp';

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <LudoApp />
    </React.StrictMode>
  );
}
