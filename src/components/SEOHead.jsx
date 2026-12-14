import { Helmet } from 'react-helmet-async'

const SITE_URL = 'https://writing.rbovetti.com'
const DEFAULT_IMAGE = `${SITE_URL}/Image_og.jpg`
const SITE_NAME = 'All you need is thought'

export default function SEOHead({
  title,
  description,
  url,
  image = DEFAULT_IMAGE,
  language = 'it',
  type = 'website',
}) {
  const fullTitle = title
    ? `${title} — Riccardo Bovetti`
    : 'Saggi su AI, lavoro e filosofia della tecnologia | Riccardo Bovetti'
  const fullUrl = url ? `${SITE_URL}${url}` : SITE_URL
  const plain = (description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const truncatedDescription = plain.length > 160
    ? plain.slice(0, 159).replace(/\s+\S*$/, '') + '…'
    : plain

  return (
    <Helmet>
      <html lang={language} />
      <title>{fullTitle}</title>
      <meta name="description" content={truncatedDescription} />
      <meta name="author" content="Riccardo Bovetti" />
      <link rel="canonical" href={fullUrl} />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={truncatedDescription} />
      <meta property="og:url" content={fullUrl} />
      <meta property="og:image" content={image} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content={language === 'it' ? 'it_IT' : 'en_US'} />
    </Helmet>
  )
}
