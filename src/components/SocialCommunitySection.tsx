import { useState } from 'react';
import {
  Instagram,
  Facebook,
  MessageCircle,
  Share2,
  Check,
  ExternalLink,
  Pencil,
} from 'lucide-react';
import { SOCIAL_HIGHLIGHTS, buildWhatsAppUrl } from '../data/starterCatalog';
import { SiteConfig } from '../types';
import { SafeImage } from './SafeImage';
import { EditorSectionTab } from './LiveSiteEditor';

interface SocialCommunitySectionProps {
  siteConfig: SiteConfig;
  editMode: boolean;
  onEditSection: (tab: EditorSectionTab) => void;
}

export function SocialCommunitySection({
  siteConfig,
  editMode,
  onEditSection,
}: SocialCommunitySectionProps) {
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

  const whatsappInquiryUrl = buildWhatsAppUrl(
    siteConfig.texts.whatsappNumber,
    siteConfig.texts.whatsappGreeting
  );

  const imageHeightClass =
    siteConfig.media.socialImageHeight === 'compact'
      ? 'h-52 sm:h-56'
      : siteConfig.media.socialImageHeight === 'tall'
        ? 'h-72 sm:h-[420px]'
        : 'h-64 sm:h-80 lg:h-full min-h-[260px]';

  return (
    <section
      id="comunidad"
      className="py-12 md:py-16 border-t border-[var(--sk-border)] bg-[var(--sk-surface)]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium tracking-wider uppercase text-[var(--sk-primary)] mb-1.5">
              {siteConfig.texts.socialKicker}
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--sk-text)] [text-wrap:balance]">
              {siteConfig.texts.socialTitle}
            </h2>
            {siteConfig.texts.socialDescription?.trim() && (
              <p className="text-sm text-[var(--sk-muted)] mt-1 max-w-xl">
                {siteConfig.texts.socialDescription}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {editMode && (
              <button
                type="button"
                onClick={() => onEditSection('texts')}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-primary)] rounded-xl text-xs font-semibold text-[var(--sk-primary)] cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Editar redes y textos</span>
              </button>
            )}

            <a
              href={siteConfig.texts.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Instagram className="w-4 h-4" />
              <span>Instagram</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
            <a
              href={siteConfig.texts.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] hover:opacity-90 text-[var(--sk-text)] border border-[var(--sk-border)] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Facebook className="w-4 h-4 text-[var(--sk-primary)]" />
              <span>{siteConfig.texts.facebookName}</span>
            </a>
            <a
              href={whatsappInquiryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] hover:opacity-90 text-[var(--sk-text)] border border-[var(--sk-border)] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-4 h-4 text-[var(--sk-primary)]" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>

        {/* Interactive Story Highlights + Brand Spotlight */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
            <div>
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
                          ? 'bg-[var(--sk-primary)] text-white'
                          : 'bg-[var(--sk-surface)] text-[var(--sk-muted)] border border-[var(--sk-border)] hover:text-[var(--sk-text)]'
                      }`}
                    >
                      {highlight.label}
                    </button>
                  );
                })}
              </div>

              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--sk-text)] mb-2">
                {activeHighlight.title}
              </h3>
              <p className="text-sm text-[var(--sk-muted)] leading-relaxed mb-5">
                {activeHighlight.summary}
              </p>

              <ul className="space-y-2.5 mb-6">
                {activeHighlight.details.map((item, idx) => (
                  <li
                    key={idx}
                    className="text-sm text-[var(--sk-text)] pl-4 border-l border-[var(--sk-border)] leading-relaxed"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-[var(--sk-border)] flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--sk-muted)]">
                Compartí la tienda en tus redes y etiquetá a{' '}
                <span className="font-medium text-[var(--sk-text)]">
                  {siteConfig.texts.instagramHandle}
                </span>
              </p>

              <button
                type="button"
                onClick={handleCopyStoreLink}
                className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] bg-[var(--sk-surface)] hover:bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium text-[var(--sk-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--sk-mint)]" />
                    <span>Enlace copiado</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
                    <span>Copiar enlace de tienda</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div
              className={`${imageHeightClass} rounded-2xl overflow-hidden border border-[var(--sk-border)] bg-[var(--sk-canvas)]`}
            >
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
