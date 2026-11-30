import { useRef, useState } from 'react';
import {
  ArrowRight,
  Sparkles,
  Pencil,
  Move,
  GripHorizontal,
  RotateCcw,
} from 'lucide-react';
import { SiteConfig, SiteMediaConfig } from '../types';
import { SafeImage } from './SafeImage';
import { EditorSectionTab } from './LiveSiteEditor';

interface HeroSectionProps {
  siteConfig: SiteConfig;
  editMode: boolean;
  onEditSection: (tab: EditorSectionTab) => void;
  onUpdateMedia: (patch: Partial<SiteMediaConfig>) => void;
  onExploreCatalog: () => void;
  onOpenCustomGuide: () => void;
}

export function HeroSection({
  siteConfig,
  editMode,
  onEditSection,
  onUpdateMedia,
  onExploreCatalog,
  onOpenCustomGuide,
}: HeroSectionProps) {
  const { media, texts, brandName } = siteConfig;
  const bannerBoxRef = useRef<HTMLDivElement | null>(null);
  const [resizingBanner, setResizingBanner] = useState(false);
  const [panningBanner, setPanningBanner] = useState(false);

  const hasCustomHeight =
    typeof media.bannerCustomHeight === 'number' &&
    media.bannerCustomHeight > 0;

  const bannerHeightClass = hasCustomHeight
    ? ''
    : media.bannerHeight === 'compact'
      ? 'h-48 sm:h-60'
      : media.bannerHeight === 'medium'
        ? 'h-64 sm:h-96'
        : media.bannerHeight === 'tall'
          ? 'h-80 sm:h-[520px]'
          : 'h-auto';

  const bannerFitClass =
    media.bannerFit === 'contain' ? 'object-contain' : 'object-cover';

  const handleResizePointerDown = (e: React.PointerEvent) => {
    if (!editMode) return;
    e.preventDefault();
    e.stopPropagation();

    const currentHeight =
      bannerBoxRef.current?.getBoundingClientRect().height ||
      media.bannerCustomHeight ||
      320;
    const startY = e.clientY;
    setResizingBanner(true);

    const handleMove = (ev: PointerEvent) => {
      const deltaY = ev.clientY - startY;
      const nextHeight = Math.max(
        160,
        Math.min(680, Math.round(currentHeight + deltaY))
      );
      onUpdateMedia({ bannerCustomHeight: nextHeight });
    };

    const handleUp = () => {
      setResizingBanner(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handlePanPointerDown = (e: React.PointerEvent) => {
    if (!editMode) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const initialX = media.bannerPosX ?? 50;
    const initialY = media.bannerPosY ?? 50;
    setPanningBanner(true);

    const handleMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const nextX = Math.max(0, Math.min(100, Math.round(initialX - dx * 0.2)));
      const nextY = Math.max(0, Math.min(100, Math.round(initialY - dy * 0.2)));
      onUpdateMedia({ bannerPosX: nextX, bannerPosY: nextY });
    };

    const handleUp = () => {
      setPanningBanner(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return (
    <section
      id="inicio"
      className="bg-[var(--sk-surface)] border-b border-[var(--sk-border)]"
    >
      {/* Superior Brand Banner */}
      <div className="w-full bg-[var(--sk-surface)] border-b border-[var(--sk-border)]">
        <div className="max-w-6xl mx-auto px-0 sm:px-6 pt-0 sm:pt-5 pb-0 sm:pb-4 relative">
          <div
            ref={bannerBoxRef}
            onPointerDown={editMode ? handlePanPointerDown : undefined}
            style={
              hasCustomHeight
                ? { height: `${media.bannerCustomHeight}px` }
                : undefined
            }
            className={`sm:rounded-2xl overflow-hidden border-y sm:border bg-[var(--sk-surface)] relative select-none ${
              editMode
                ? 'border-[var(--sk-primary)] cursor-move'
                : 'border-[var(--sk-border)]'
            }`}
          >
            <SafeImage
              src={media.bannerUrl}
              alt={`${brandName} — Telas lavanda, rosa, menta y herramientas de costura`}
              fallbackTitle={brandName}
              className={`w-full block ${hasCustomHeight ? 'h-full' : bannerHeightClass} ${bannerFitClass}`}
              style={{
                objectPosition: `${media.bannerPosX ?? 50}% ${media.bannerPosY ?? 50}%`,
              }}
            />

            {editMode && (
              <>
                <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[var(--sk-surface)]/95 border border-[var(--sk-border)] rounded-lg text-[11px] font-medium text-[var(--sk-text)] shadow-sm">
                    <Move className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
                    <span>
                      {panningBanner
                        ? `Posición ${media.bannerPosX ?? 50}% · ${media.bannerPosY ?? 50}%`
                        : 'Arrastrá la imagen para mover encuadre'}
                    </span>
                  </span>

                  <div className="flex items-center gap-1.5 pointer-events-auto">
                    {hasCustomHeight && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() =>
                          onUpdateMedia({
                            bannerCustomHeight: 0,
                            bannerPosX: 50,
                            bannerPosY: 50,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[var(--sk-surface)]/95 border border-[var(--sk-border)] rounded-lg text-[11px] font-medium text-[var(--sk-text)] shadow-sm cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restablecer</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onEditSection('media')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--sk-surface)]/95 border border-[var(--sk-primary)] text-xs font-semibold text-[var(--sk-text)] rounded-lg shadow-sm cursor-pointer hover:bg-[var(--sk-canvas)]"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
                      <span>Cambiar foto</span>
                    </button>
                  </div>
                </div>

                {/* Mouse-drag Bottom Resize Handle */}
                <button
                  type="button"
                  onPointerDown={handleResizePointerDown}
                  aria-label="Arrastrar verticalmente para cambiar el tamaño del banner"
                  className="absolute bottom-0 left-0 right-0 h-7 bg-gradient-to-t from-black/45 to-transparent flex items-center justify-center gap-1.5 text-[11px] font-medium text-white cursor-ns-resize"
                >
                  <GripHorizontal className="w-4 h-4" />
                  <span className="tabular-nums">
                    {resizingBanner || hasCustomHeight
                      ? `Alto: ${media.bannerCustomHeight} px`
                      : 'Arrastrar borde para ajustar tamaño'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Editorial Welcome & Primary Action Strip */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 md:py-12">
        {editMode && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEditSection('texts')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--sk-canvas)] border border-[var(--sk-primary)] rounded-xl text-xs font-semibold text-[var(--sk-primary)] cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Editar textos de portada</span>
            </button>
            <button
              type="button"
              onClick={() => onEditSection('theme')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium text-[var(--sk-text)] cursor-pointer hover:border-[var(--sk-primary)]"
            >
              <span>Cambiar colores y tipografía</span>
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[var(--sk-primary)] mb-2">
              {texts.heroKicker}
            </p>
            <h1
              className={`font-display font-bold text-[var(--sk-text)] leading-[1.04] mb-3 [text-wrap:balance] ${
                siteConfig.heroTitleSize === 'compact'
                  ? 'text-3xl sm:text-4xl lg:text-[2.65rem]'
                  : siteConfig.heroTitleSize === 'large'
                    ? 'text-5xl sm:text-6xl lg:text-[4.15rem]'
                    : 'text-4xl sm:text-5xl lg:text-[3.35rem]'
              }`}
            >
              {texts.heroTitle}
            </h1>
            <p className="text-sm sm:text-base text-[var(--sk-muted)] leading-relaxed">
              {texts.heroSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onExploreCatalog}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sk-primary)]"
            >
              <span>{texts.heroPrimaryCta}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCustomGuide}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-[var(--sk-canvas)] hover:opacity-90 text-[var(--sk-text)] border border-[var(--sk-border)] text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles
                className="w-4 h-4"
                style={{ color: 'var(--sk-pink)' }}
              />
              <span>{texts.heroSecondaryCta}</span>
            </button>
          </div>
        </div>

        {/* Full-Width 4-Column Trust Strip */}
        <div className="mt-8 pt-7 border-t border-[var(--sk-border)] grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-sm font-semibold text-[var(--sk-text)] mb-1">
              {texts.trust1Title}
            </p>
            <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
              {texts.trust1Desc}
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--sk-text)] mb-1">
              {texts.trust2Title}
            </p>
            <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
              {texts.trust2Desc}
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--sk-text)] mb-1">
              {texts.trust3Title}
            </p>
            <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
              {texts.trust3Desc}
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--sk-text)] mb-1">
              {texts.trust4Title}
            </p>
            <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
              {texts.trust4Desc}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
