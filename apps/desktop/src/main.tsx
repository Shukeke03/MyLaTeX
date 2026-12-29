import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DetachedPdfWindow } from './features/pdf-viewer/DetachedPdfWindow';
import './styles/global.css';

const params = new URLSearchParams(window.location.search);
const isDetachedPdf = params.get('window') === 'pdf-preview';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isDetachedPdf ? <DetachedPdfWindow /> : <App />}</StrictMode>
);
