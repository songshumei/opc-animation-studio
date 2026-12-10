import React from 'react';
import {createRoot} from 'react-dom/client';
import '@vscode/codicons/dist/codicon.css';
import './app.css';
import {App} from './App';

createRoot(document.getElementById('root')!).render(<App />);
