import { ArrowRight, Sparkles } from 'lucide-react';
import { HERO_IMAGE_URL } from '../data/starterCatalog';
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
    <section id="inicio" className="pt-8 pb-10 md:pt-14 md:pb-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Editorial Copy */}
          <div className="lg:col-span-6 flex flex-col justify-center py-2">
            <p className="text-xs font-medium tracking-wider uppercase text-[#6D4C94] mb-3">
              Organización creativa · Costura útil
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold text-[#241A31] leading-[1.08] tracking-tight mb-5 [text-wrap:balance]">
              Piezas hechas a mano que simplifican tu rutina diaria
            </h1>
            <p className="text-base text-[#625474] leading-relaxed max-w-xl mb-7">
              Diseñamos bolsos acolchados, cartucheras estructuradas y estuches
              personalizados en tonos lavanda, lila y lino natural para mantener
              cada espacio ordenado con calidez artesanal.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onExploreCatalog}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] bg-[#6D4C94] hover:bg-[#573A7A] text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D4C94]"
              >
                <span>Explorar catálogo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenCustomGuide}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-white hover:bg-[#F4EFF9] text-[#241A31] border border-[#E4DBEE] text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#6D4C94]" />
                <span>Personalizar diseño</span>
              </button>
            </div>
          </div>

          {/* Focal Hero Photography */}
          <div className="lg:col-span-6">
            <div className="relative h-64 sm:h-80 lg:h-full min-h-[300px] rounded-2xl overflow-hidden bg-[#F4EFF9] border border-[#E4DBEE]">
              <SafeImage
                src={HERO_IMAGE_URL}
                alt="Bolso tote lavanda acolchado, estuche ciruela con cierre y telas de lino en el taller de Skarlata DyA"
                fallbackTitle="Taller artesanal Skarlata DyA"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Trust Strip Below Split */}
        <div className="mt-10 pt-8 border-t border-[#E4DBEE] grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-sm font-semibold text-[#241A31] mb-1">
              Costura artesanal
            </p>
            <p className="text-xs text-[#625474] leading-relaxed">
              Confección por lotes pequeños con costuras reforzadas y telas lavables.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#241A31] mb-1">
              Diseños a tu medida
            </p>
            <p className="text-xs text-[#625474] leading-relaxed">
              Elegí paleta lavanda, ciruela o rosa polvo y sumá bordado con iniciales.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#241A31] mb-1">
              Pago protegido
            </p>
            <p className="text-xs text-[#625474] leading-relaxed">
              Aceptamos tarjeta, transferencia inmediata y pago contra entrega.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#241A31] mb-1">
              Seguimiento en línea
            </p>
            <p className="text-xs text-[#625474] leading-relaxed">
              Consultá el avance de confección y despacho desde tu cuenta.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
