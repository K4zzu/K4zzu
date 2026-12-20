import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles/global.css';

// Al recargar, la página empieza en la portada: sin restaurar el scroll ni saltar a la sección que
// hubiera quedado en la URL. Un enlace directo a una sección (#contact) sí la abre.
const [navigation] = performance.getEntriesByType('navigation');
if (navigation && navigation.type === 'reload') {
  history.scrollRestoration = 'manual';
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  const toTop = () => window.scrollTo({ top: 0, behavior: 'instant' });
  toTop();
  window.addEventListener('load', toTop, { once: true });
}

const container = document.getElementById('root');
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);

// En producción el HTML viene pre-renderizado (scripts/prerender.js): se hidrata.
// En desarrollo el contenedor llega vacío: se monta desde cero.
if (container.firstElementChild) {
  hydrateRoot(container, app);
} else {
  createRoot(container).render(app);
}
