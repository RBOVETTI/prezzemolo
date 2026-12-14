import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import App from './App.jsx'
import { findBySlug, getPrimary } from './utils/articles'

export function renderPage(template, path, articles) {
  const lang = path.startsWith('/articles/')
    ? getPrimary(findBySlug(articles, path.split('/').pop()))?.language || 'it'
    : 'it'
  // React 19 moves route metadata to the document head.
  const rendered = renderToString(
    <html lang={lang}><head /><body>
      <StaticRouter location={path}><App articles={articles} /></StaticRouter>
    </body></html>
  )
  const [, head, body] = rendered.match(/<head>([\s\S]*?)<\/head><body>([\s\S]*)<\/body>/)
  return template
    .replace('<html lang="it">', lang === 'en' ? '<html lang="en">' : '<html lang="it">')
    .replace('</head>', () => head + '</head>')
    .replace('<div id="root"></div>', () => '<div id="root">' + body + '</div>')
}
