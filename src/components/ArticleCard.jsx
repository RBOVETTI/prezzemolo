import { useState } from 'react';
import { Link } from 'react-router-dom';

export default function ArticleCard({ article, onOpenCarousel, onOpenLeadGen }) {
  const [isOpen, setIsOpen] = useState(false);
  const descriptionId = `article-description-${article.id}`;
  const toggleLabel = article.language === 'it'
    ? (isOpen ? 'Nascondi la descrizione' : 'Mostra la descrizione')
    : (isOpen ? 'Hide the description' : 'Show the description');
  const languageLabel = article.language === 'it' ? 'Italiano' : 'English';

  const handleOptionClick = (option) => {
    if (option.type === 'download') {
      // Direct download
      window.open(option.file, '_blank');
    } else if (option.type === 'carousel') {
      // Open carousel in modal
      onOpenCarousel({ title: article.title, file: option.file });
    } else if (option.type === 'protected-download') {
      // Open lead generation modal
      onOpenLeadGen(article);
    }
  };

  return (
    <div className={`relative ${isOpen ? 'z-10' : ''} bg-white transition-all hover:-translate-x-1 hover:-translate-y-1 hover:shadow-[6px_6px_0_#121417] flex flex-col border-2 border-text-primary`}>
      {/* Article Image */}
      {article.image && (
        <div className="w-full h-48 overflow-hidden">
          <img
            src={article.image}
            alt={article.title}
            className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
          />
        </div>
      )}

      <div className="p-8 flex flex-col flex-grow">
        <div className="mb-4">
          <div className="flex items-start justify-between gap-3 mb-3">
            <Link
              to={`/articles/${article.slug}`}
              className="hover:text-accent-warm transition-colors"
            >
              <h2 className="text-xl font-serif font-medium text-text-primary">
                {article.title}
              </h2>
            </Link>
            <button
              type="button"
              onClick={() => setIsOpen(open => !open)}
              aria-expanded={isOpen}
              aria-controls={descriptionId}
              aria-label={`${toggleLabel}: ${article.title}`}
              title={toggleLabel}
              className="flex-none w-11 h-11 flex items-center justify-center border border-text-primary text-text-primary hover:bg-text-primary hover:text-white transition-colors"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" className={`w-5 h-5 transition-transform ${isOpen ? 'rotate-180' : ''}`}>
                <path d="M4 7l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
          </div>

        <div className="flex gap-3 mb-4 flex-wrap">
          <span className="inline-block px-3 py-1 rounded-full text-sm font-medium bg-accent-warm/10 text-accent-warm border border-accent-warm">
            {article.topic}
          </span>
          <span className="inline-block px-3 py-1 rounded-full text-sm font-medium bg-accent-cold/10 text-accent-cold border border-accent-cold/30">
            {languageLabel}
          </span>
          {article.protected && (
            <span className="inline-block px-3 py-1 rounded-full text-sm font-medium bg-accent-warm/10 text-accent-warm border border-accent-warm">
              🔒 Protetto
            </span>
          )}
        </div>
      </div>

        {/* Options */}
        <div className="flex flex-wrap gap-3 mt-auto">
          {article.options && article.options.map((option, index) => (
            <button
              key={index}
              onClick={() => handleOptionClick(option)}
              className={`px-6 py-3 rounded font-medium transition-all ${
                option.type === 'carousel'
                  ? 'bg-transparent border border-accent-cold text-accent-cold hover:bg-accent-cold hover:text-white'
                  : option.type === 'protected-download'
                  ? 'bg-accent-warm hover:bg-accent-warm/90 text-white'
                  : 'bg-accent-warm hover:bg-accent-warm/90 text-white'
              } hover:-translate-y-0.5 hover:shadow-lg`}
            >
              {option.type === 'protected-download' ? '🔒 ' : ''}{option.label}
            </button>
          ))}
        </div>
      </div>

      {/* Drops below the card, so opening it never changes card heights.
          Kept in the DOM so search engines still read it. */}
      <p id={descriptionId} hidden={!isOpen} className="absolute top-full -left-0.5 -right-0.5 max-h-80 overflow-y-auto bg-white border-2 border-text-primary p-6 text-text-secondary leading-relaxed whitespace-pre-line shadow-[6px_6px_0_#121417]">
        {article.description}
      </p>
    </div>
  );
}
