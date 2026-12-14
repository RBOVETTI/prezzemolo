import { describe, expect, it } from 'vitest'
import { renderPage } from '../src/entry-server.jsx'

const article = {
  slug: 'test-article', title: 'A(I)gents for Finance', description: 'A description',
  topic: 'AI', language: 'it', id: 1,
  options: [{ type: 'download', file: '/articles/sample.pdf', label: 'Scarica' }],
}
const render = (path, records = [article]) =>
  renderPage('<html lang="it"><head></head><body><div id="root"></div></body></html>', path, records)

describe('pre-rendered article routes', () => {
  it('writes a static HTML entry point for every article deep link', () => {
    const html = render('/articles/test-article')
    expect(html).toMatch(/<div id="root">[\s\S]*<h1[^>]*>A\(I\)gents for Finance<\/h1>/)
    expect(html).toContain('href="/articles/sample.pdf"')
    expect(html).toContain('rel="canonical" href="https://writing.rbovetti.com/articles/test-article"')
    expect(html).toContain('property="og:type" content="article"')
  })

  it('makes all articles discoverable from the archive and author pages', () => {
    for (const path of ['/', '/about']) {
      expect(render(path)).toContain('href="/articles/test-article"')
    }
    expect(render('/privacy-policy')).toContain('Privacy Policy')
  })

  it('keeps protected downloads behind their form and escapes script terminators', () => {
    const html = render('/articles/test-article', [{
      ...article, title: 'Example </script><script>1</script>',
      options: [{ type: 'protected-download', file: '/hidden.pdf', label: 'Richiedi' }],
    }])
    expect(html).toContain('Richiedi')
    expect(html).not.toContain('hidden.pdf')
    expect(html).not.toContain('<script>1</script>')
  })
})

it('identifies English-only articles and keeps the masthead separate from the article heading', () => {
  const html = render('/articles/test-article', [{ ...article, language: 'en' }])
  expect(html).toContain('<html lang="en">')
  expect(html).toMatch(/<p class="site-title /)
})
