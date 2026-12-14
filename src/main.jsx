import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'

async function start() {
  const root = document.getElementById('root')
  const response = await fetch('/articles.json')
  if (!response.ok) throw new Error('Archivio non disponibile')
  const { articles } = await response.json()
  const app = <StrictMode><BrowserRouter><App articles={articles} /></BrowserRouter></StrictMode>
  if (root.hasChildNodes()) hydrateRoot(root, app)
  else createRoot(root).render(app)
}

// Leave the pre-rendered content available if the network is unavailable.
start().catch(console.error)
