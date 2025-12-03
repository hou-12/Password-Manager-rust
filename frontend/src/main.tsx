
import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.js'
import '../public/index.css'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element not found. Please ensure an element with ID "root" exists in the HTML.')
}

createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
