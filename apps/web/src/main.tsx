import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@sparebook/ui-tokens/src/tokens.css';
import './app.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
