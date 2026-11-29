import { useState } from 'react';
import {
  Instagram,
  Facebook,
  MessageCircle,
  Share2,
  Check,
  ExternalLink,
} from 'lucide-react';
import { SOCIAL_HIGHLIGHTS, SOCIAL_LINKS } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';

export function SocialCommunitySection() {
  const [activeHighlightId, setActiveHighlightId] = useState(
    SOCIAL_HIGHLIGHTS[0].id
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  const activeHighlight =
    SOCIAL_HIGHLIGHTS.find((h) => h.id === activeHighlightId) ||
    SOCIAL_HIGHLIGHTS[0];

  const handleCopyStoreLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setCopiedUrl(true);
    }
  };

  const whatsappInquiryUrl = `${SOCIAL_LINKS.whatsappBaseUrl}?text=${encodeURIComponent(
    'Hola Skarlata DyA! Quiero consultar por un diseño personalizado.'
  )}`;

  return (
    <section
      id="comunidad"
      className="py-12 md:py-16 border-t border-[#E4DBEE] bg-white"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium tracking-wider uppercase text-[#6D4C94] mb-1.5">
              Comunidad &amp; Redes Sociales
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#241A31] [text-wrap:balance]">
              Seguí el taller día a día en {SOCIAL_LINKS.instagramHandle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={SOCIAL_LINKS.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[#6D4C94] hover:bg-[#573A7A] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Instagram className="w-4 h-4" />
              <span>Instagram</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
            <a
              href={SOCIAL_LINKS.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[#FAF8FC] hover:bg-[#F4EFF9] text-[#241A31] border border-[#E4DBEE] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Facebook className="w-4 h-4 text-[#6D4C94]" />
              <span>{SOCIAL_LINKS.facebookName}</span>
            </a>
            <a
              href={whatsappInquiryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[#FAF8FC] hover:bg-[#F4EFF9] text-[#241A31] border border-[#E4DBEE] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-4 h-4 text-[#6D4C94]" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>

        {/* Interactive Story Highlights + Brand Spotlight */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-[#FAF8FC] border border-[#E4DBEE] rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
            <div>
              {/* Interactive Highlight Selector Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-5">
                {SOCIAL_HIGHLIGHTS.map((highlight) => {
                  const isActive = highlight.id === activeHighlight.id;
                  return (
                    <button
                      key={highlight.id}
                      type="button"
                      onClick={() => setActiveHighlightId(highlight.id)}
                      className={`px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-[#6D4C94] text-white'
                          : 'bg-white text-[#625474] border border-[#E4DBEE] hover:text-[#241A31]'
                      }`}
                    >
                      {highlight.label}
                    </button>
                  );
                })}
              </div>

              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#241A31] mb-2">
                {activeHighlight.title}
              </h3>
              <p className="text-sm text-[#625474] leading-relaxed mb-5">
                {activeHighlight.summary}
              </p>

              <ul className="space-y-2.5 mb-6">
                {activeHighlight.details.map((item, idx) => (
                  <li
                    key={idx}
                    className="text-sm text-[#241A31] pl-4 border-l border-[#D7C5EA] leading-relaxed"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-[#E4DBEE] flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#625474]">
                Compartí la tienda en tus redes y etiquetá a{' '}
                <span className="font-medium text-[#241A31]">
                  {SOCIAL_LINKS.instagramHandle}
                </span>
              </p>

              <button
                type="button"
                onClick={handleCopyStoreLink}
                className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] bg-white hover:bg-[#F4EFF9] border border-[#E4DBEE] rounded-xl text-xs font-medium text-[#241A31] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#2E6F4E]" />
                    <span>Enlace copiado</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 text-[#6D4C94]" />
                    <span>Copiar enlace de tienda</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="h-64 sm:h-80 lg:h-full min-h-[260px] rounded-2xl overflow-hidden border border-[#E4DBEE] bg-[#F4EFF9]">
              <SafeImage
                src={activeHighlight.imageUrl}
                alt={activeHighlight.title}
                fallbackTitle={activeHighlight.label}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
