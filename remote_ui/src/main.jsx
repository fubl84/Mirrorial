import React from 'react'
import ReactDOM from 'react-dom/client'
import { takeTokenFromAddress } from './app/access.js'
import { App } from './app/App.jsx'
import { watchAddress } from './app/route.js'
import './index.css'

takeTokenFromAddress()
window.addEventListener('hashchange', takeTokenFromAddress) // in a tab that is open already
watchAddress()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
