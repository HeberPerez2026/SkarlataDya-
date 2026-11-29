import { ShoppingBag, Package, LayoutGrid, ShieldCheck } from 'lucide-react';
import { AppView } from '../types';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView, sectionId?: string) => void;
  cartCount: number;
  onOpenCart: () => void;
}

export function Navbar({
  activeView,
  onNavigate,
  cartCount,
  onOpenCart,
}: NavbarProps) {
  const navLinkClass = (isActive: boolean) =>
    `text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
      isActive
        ? 'text-[#1E1B24] border-[#7852B2]'
        : 'text-[#5A506B] border-transparent hover:text-[#1E1B24] hover:border-[#D7C4F0]'
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 h-14 md:h-16 bg-white/95 backdrop-blur-md border-b border-[#E7DCF5]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element handwritten wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('store', 'inicio')}
            className="font-display text-3xl font-bold tracking-normal text-[#1E1B24] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#7852B2] rounded"
          >
            Skarlata DyA
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-6"
          >
            <button
              type="button"
              onClick={() => onNavigate('store', 'catalogo')}
              className={navLinkClass(activeView === 'store')}
            >
              Catálogo
            </button>
            <button
              type="button"
              onClick={() => onNavigate('store', 'comunidad')}
              className={navLinkClass(false)}
            >
              Comunidad
            </button>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className={navLinkClass(activeView === 'orders')}
            >
              Mis Pedidos
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={navLinkClass(activeView === 'admin')}
            >
              Panel Admin
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Abrir bolsa con ${cartCount} productos`}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] md:min-h-[42px] bg-[#7852B2] hover:bg-[#603D96] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7852B2]"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>Bolsa</span>
              <span className="tabular-nums font-mono text-xs bg-white/20 px-1.5 py-0.5 rounded-md">
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (Natural Thumb Zone, 56px height) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-[#E7DCF5] grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => onNavigate('store', 'catalogo')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium transition-colors ${
            activeView === 'store' ? 'text-[#7852B2]' : 'text-[#5A506B]'
          }`}
        >
          <LayoutGrid className="w-5 h-5 mb-0.5" strokeWidth={activeView === 'store' ? 2.2 : 1.75} />
          <span className="whitespace-nowrap">Catálogo</span>
        </button>

        <button
          type="button"
          onClick={onOpenCart}
          className="flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium text-[#5A506B] hover:text-[#7852B2] transition-colors relative"
        >
          <div className="relative">
            <ShoppingBag className="w-5 h-5 mb-0.5" strokeWidth={1.75} />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 bg-[#7852B2] text-white text-[10px] font-mono tabular-nums rounded-full flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </div>
          <span className="whitespace-nowrap">Bolsa</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium transition-colors ${
            activeView === 'orders' ? 'text-[#7852B2]' : 'text-[#5A506B]'
          }`}
        >
          <Package className="w-5 h-5 mb-0.5" strokeWidth={activeView === 'orders' ? 2.2 : 1.75} />
          <span className="whitespace-nowrap">Pedidos</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium transition-colors ${
            activeView === 'admin' ? 'text-[#7852B2]' : 'text-[#5A506B]'
          }`}
        >
          <ShieldCheck className="w-5 h-5 mb-0.5" strokeWidth={activeView === 'admin' ? 2.2 : 1.75} />
          <span className="whitespace-nowrap">Admin</span>
        </button>
      </nav>
    </>
  );
}
