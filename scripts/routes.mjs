export function publicPaths(articles) {
  const slugs = new Set(articles.map(article => article.slug))
  for (const slug of slugs) {
    if (!slug || !/^[a-z0-9-]+$/.test(slug)) throw new Error('Invalid article slug: ' + slug)
  }
  return ['/', '/about', '/privacy-policy', ...Array.from(slugs, slug => '/articles/' + slug)]
}
