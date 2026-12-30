import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import { isApple } from './device.js';
import manifest from './manifest.json?url';
import { start } from './phone.js';
import { language } from './texts.js';
import './phone.css';

document.documentElement.lang = language;
if (!isApple) document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: manifest }));
createRoot(document.getElementById('root')).render(<App />);
start();
