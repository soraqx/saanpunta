import { createRoot } from 'react-dom/client';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import 'leaflet/dist/leaflet.css';
import './index.css';
import App from './App.jsx';
import ConvexTransitApp from './ConvexTransitApp.jsx';

const convexUrl = import.meta.env.VITE_CONVEX_URL?.trim();
const root = createRoot(document.getElementById('root'));
function renderUnavailable(error) {
  root.render(
    <App
      transitData={{
        status: 'unavailable',
        catalog: null,
        error,
      }}
    />,
  );
}

if (!convexUrl) {
  renderUnavailable('Convex is not configured yet.');
} else {
  let parsedUrl;
  try {
    parsedUrl = new URL(convexUrl);
  } catch {
    renderUnavailable('The configured Convex URL is invalid.');
  }

  if (parsedUrl) {
    const localHttp =
      parsedUrl.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(parsedUrl.hostname);
    if (parsedUrl.protocol !== 'https:' && !localHttp) {
      renderUnavailable('Convex URL must use HTTPS except for localhost.');
    } else {
      try {
        const convex = new ConvexReactClient(convexUrl);
        root.render(
          <ConvexProvider client={convex}>
            <ConvexTransitApp />
          </ConvexProvider>,
        );
      } catch (error) {
        renderUnavailable(
          error instanceof Error
            ? `Could not initialize Convex: ${error.message}`
            : 'Could not initialize Convex.',
        );
      }
    }
  }
}
