import { lazy, Suspense, useState, useEffect } from 'react';
import SEOHead from '../components/SEOHead';
import Header from '../components/Header';
import Footer from '../components/Footer';
import Filters from '../components/Filters';
import ArticleCard from '../components/ArticleCard';
import Modal from '../components/Modal';
import LeadGenModal from '../components/LeadGenModal';
import CookieBanner from '../components/CookieBanner';

const PDFCarousel = lazy(() => import('../components/PDFCarousel'))

export default function HomePage({ articles }) {
  const topics = [...new Set(articles.map(article => article.topic))];
  const [selectedTopic, setSelectedTopic] = useState('all');
  const [selectedLanguage, setSelectedLanguage] = useState('all');
  const [carouselModal, setCarouselModal] = useState({ isOpen: false, title: '', file: '' });
  const [leadGenModal, setLeadGenModal] = useState({ isOpen: false, article: null });

  const filteredArticles = articles.filter(article =>
    (selectedTopic === 'all' || article.topic === selectedTopic) &&
    (selectedLanguage === 'all' || article.language === selectedLanguage)
  );

  // Handle deep linking to protected articles
  useEffect(() => {
    if (articles.length === 0) return;

    const params = new URLSearchParams(window.location.search);
    const articleId = params.get('article');

    if (articleId) {
      const article = articles.find(a => a.id === parseInt(articleId));

      if (article) {
        // Check if article has protected-download option
        const hasProtectedDownload = article.options?.some(opt => opt.type === 'protected-download');

        if (hasProtectedDownload || article.protected) {
          // Open lead gen modal for protected articles
          handleOpenLeadGen(article);
        }

        // Clean up URL (remove query parameter)
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }, [articles]);

  const handleOpenCarousel = ({ title, file }) => {
    setCarouselModal({ isOpen: true, title, file });
  };

  const handleCloseCarousel = () => {
    setCarouselModal({ isOpen: false, title: '', file: '' });
  };

  const handleOpenLeadGen = (article) => {
    setLeadGenModal({ isOpen: true, article });
  };

  const handleCloseLeadGen = () => {
    setLeadGenModal({ isOpen: false, article: null });
  };

  return (
    <div className="min-h-screen flex flex-col bg-bg">
      <SEOHead
        description="Raccolta di paper e riflessioni su intelligenza artificiale, etica, filosofia e pensiero critico. Di Riccardo Bovetti."
        url="/"
      />
      <Header />

      <main className="container mx-auto px-5 max-w-6xl flex-grow pt-52">
        <Filters
          topics={topics}
          selectedTopic={selectedTopic}
          selectedLanguage={selectedLanguage}
          onTopicChange={setSelectedTopic}
          onLanguageChange={setSelectedLanguage}
        />

        {filteredArticles.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-text-secondary text-lg">
              Nessun articolo trovato con i filtri selezionati.
            </p>
          </div>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-12 auto-rows-fr">
            {filteredArticles.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                onOpenCarousel={handleOpenCarousel}
                onOpenLeadGen={handleOpenLeadGen}
              />
            ))}
          </section>
        )}
      </main>

      <Footer />

      {/* Carousel Modal */}
      <Modal isOpen={carouselModal.isOpen} onClose={handleCloseCarousel}>
        <Suspense fallback={<p>Caricamento…</p>}>
          <PDFCarousel pdfUrl={carouselModal.file} title={carouselModal.title} />
        </Suspense>
      </Modal>

      {/* Lead Generation Modal */}
      <LeadGenModal
        isOpen={leadGenModal.isOpen}
        onClose={handleCloseLeadGen}
        article={leadGenModal.article}
      />

      {/* Cookie Banner */}
      <CookieBanner />
    </div>
  );
}
