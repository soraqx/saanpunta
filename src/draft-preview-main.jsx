import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import DraftPreviewApp from './DraftPreviewApp.jsx';

createRoot(document.getElementById('root')).render(<DraftPreviewApp />);
