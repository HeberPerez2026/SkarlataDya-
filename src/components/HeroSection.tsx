import { ArrowRight, Sparkles } from 'lucide-react';
import { TOP_BANNER_IMAGE_URL } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';

interface HeroSectionProps {
  onExploreCatalog: () => void;
  onOpenCustomGuide: () => void;
}

export function HeroSection({
  onExploreCatalog,
  onOpenCustomGuide,
}: HeroSectionProps) {
  return (
    <section id="inicio" className="bg-white border-b border-[#E7DCF5]">
      {/* Superior Brand Banner using User's Attached Artwork */}
      <div className="w-full bg-white border-b border-[#F2EBF9]">
        <div className="max-w-6xl mx-auto px-0 sm:px-6 pt-0 sm:pt-5 pb-0 sm:pb-4">
          <div className="sm:rounded-2xl overflow-hidden border-y sm:border border-[#E7DCF5] bg-white">
            <SafeImage
              src={TOP_BANNER_IMAGE_URL}
              alt="Skarlata Diseño Artesanal — Telas lavanda, rosa, menta y herramientas de costura"
              fallbackTitle="Skarlata Diseño Artesanal"
              className="w-full h-auto block object-cover"
            />
          </div>
        </div>
      </div>

      {/* Editorial Welcome & Primary Action Strip */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 md:py-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#7852B2] mb-2">
              Organización creativa · Costura útil
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-bold text-[#1E1B24] leading-[1.04] mb-3 [text-wrap:balance]">
              Piezas hechas a mano que simplifican tu rutina diaria
            </h1>
            <p className="text-sm sm:text-base text-[#5A506B] leading-relaxed">
              Bolsos acolchados, cartucheras estructuradas y estuches con diseño
              personalizado en telas lavanda, rosa pastel y menta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onExploreCatalog}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] bg-[#7852B2] hover:bg-[#603D96] text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7852B2]"
            >
              <span>Explorar catálogo</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCustomGuide}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-[#FCFAFE] hover:bg-[#F4EFFB] text-[#1E1B24] border border-[#E7DCF5] text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#D9689A]" />
              <span>Personalizar diseño</span>
            </button>
          </div>
        </div>

        {/* Full-Width 4-Column Trust Strip */}
        <div className="mt-8 pt-7 border-t border-[#F2EBF9] grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-sm font-semibold text-[#1E1B24] mb-1">
              Costura artesanal
            </p>
            <p className="text-xs text-[#5A506B] leading-relaxed">
              Confección por lotes pequeños con costuras reforzadas y telas lavables.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#1E1B24] mb-1">
              Diseños a tu medida
            </p>
            <p className="text-xs text-[#5A506B] leading-relaxed">
              Elegí paleta lavanda, rosa o menta y sumá bordado con iniciales.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#1E1B24] mb-1">
              Pago protegido
            </p>
            <p className="text-xs text-[#5A506B] leading-relaxed">
              Aceptamos tarjeta, transferencia inmediata y pago contra entrega.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#1E1B24] mb-1">
              Seguimiento en línea
            </p>
            <p className="text-xs text-[#5A506B] leading-relaxed">
              Consultá el avance de confección y despacho desde tu cuenta.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
