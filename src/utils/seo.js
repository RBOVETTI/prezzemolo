const SITE_URL = 'https://writing.rbovetti.com'

export function buildScholarlyArticleJsonLd(article, slug) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: (article.description || article.abstract || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    author: {
      '@type': 'Person',
      '@id': 'https://rbovetti.com/#riccardo-bovetti',
      name: 'Riccardo Bovetti',
      url: `${SITE_URL}/about`,
      sameAs: ['https://www.linkedin.com/in/rbovetti'],
    },
    inLanguage: article.language === 'it' ? 'it-IT' : 'en-US',
    url: `${SITE_URL}/articles/${slug}`,
    publisher: {
      '@type': 'Person',
      '@id': 'https://rbovetti.com/#riccardo-bovetti',
      name: 'Riccardo Bovetti',
    },
    about: article.topic,
  }
}
