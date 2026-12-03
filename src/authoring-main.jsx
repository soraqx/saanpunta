import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import './authoring.css';
import AuthoringApp from './AuthoringApp.jsx';

createRoot(document.getElementById('root')).render(<AuthoringApp />);
