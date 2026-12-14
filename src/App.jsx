import { Routes, Route } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import HomePage from './pages/HomePage'
import PrivacyPolicy from './pages/PrivacyPolicy'
import AdminPage from './pages/AdminPage'
import ArticlePage from './pages/ArticlePage'
import AboutPage from './pages/AboutPage'

function App({ articles }) {
  return (
    <HelmetProvider>
      <Routes>
        <Route path="/" element={<HomePage articles={articles} />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/articles/:slug" element={<ArticlePage records={articles} />} />
        <Route path="/about" element={<AboutPage records={articles} />} />
      </Routes>
    </HelmetProvider>
  )
}

export default App
