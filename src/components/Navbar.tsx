import {
  ShoppingBag,
  Package,
  LayoutGrid,
  ShieldCheck,
  Pencil,
  Eye,
  Search,
} from 'lucide-react';
import { AppView } from '../types';

interface NavbarProps {
  brandName: string;
  announcementText?: string;
  navCatalogLabel?: string;
  navCommunityLabel?: string;
  navOrdersLabel?: string;
  activeView: AppView;
  onNavigate: (view: AppView, sectionId?: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  onOpenOrderLookup: () => void;
  canEdit: boolean;
  editMode: boolean;
  onToggleEditMode: () => void;
}

export function Navbar({
  brandName,
  announcementText = '',
  navCatalogLabel = 'Catálogo',
  navCommunityLabel = 'Comunidad',
  navOrdersLabel = 'Mis Pedidos',
  activeView,
  onNavigate,
  cartCount,
  onOpenCart,
  onOpenOrderLookup,
  canEdit,
  editMode,
  onToggleEditMode,
}: NavbarProps) {
  const navLinkClass = (isActive: boolean) =>
    `text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
      isActive
        ? 'text-[var(--sk-text)] border-[var(--sk-primary)]'
        : 'text-[var(--sk-muted)] border-transparent hover:text-[var(--sk-text)] hover:border-[var(--sk-border)]'
    }`;

  return (
    <>
      {announcementText.trim() && (
        <div className="bg-[var(--sk-primary)] text-white text-[11px] sm:text-xs font-medium text-center py-1.5 px-4">
          {announcementText}
        </div>
      )}
      <header className="sticky top-0 z-40 h-14 md:h-16 bg-[var(--sk-surface)]/95 backdrop-blur-md border-b border-[var(--sk-border)]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Single-element display wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('store', 'inicio')}
            className="font-display text-2xl sm:text-3xl font-bold tracking-normal text-[var(--sk-text)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--sk-primary)] rounded truncate max-w-[160px] sm:max-w-none"
          >
            {brandName}
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-5"
          >
            <button
              type="button"
              onClick={() => onNavigate('store', 'catalogo')}
              className={navLinkClass(activeView === 'store')}
            >
              {navCatalogLabel}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('store', 'comunidad')}
              className={navLinkClass(false)}
            >
              {navCommunityLabel}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className={navLinkClass(activeView === 'orders')}
            >
              {navOrdersLabel}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={navLinkClass(activeView === 'admin')}
            >
              Panel Admin
            </button>
          </nav>

          {/* Zone 3: Quick Lookup + Edit/Ready Switch + Primary Cart Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenOrderLookup}
              title="Consultar el estado de tu pedido ingresando tu código de operación"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] md:min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] hover:border-[var(--sk-primary)] text-xs font-medium text-[var(--sk-text)] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-[var(--sk-primary)] shrink-0" />
              <span>Consultar pedido</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={onToggleEditMode}
                title={
                  editMode
                    ? 'Volver al modo cliente listo'
                    : 'Activar edición directa del sitio'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] md:min-h-[42px] text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  editMode
                    ? 'bg-[var(--sk-mint)] border-[var(--sk-mint)] text-white'
                    : 'bg-[var(--sk-canvas)] border-[var(--sk-border)] text-[var(--sk-text)] hover:border-[var(--sk-primary)]'
                }`}
              >
                {editMode ? (
                  <>
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>Modo Listo</span>
                  </>
                ) : (
                  <>
                    <Pencil className="w-3.5 h-3.5 text-[var(--sk-primary)] shrink-0" />
                    <span className="hidden sm:inline">Modo Edición</span>
                    <span className="sm:hidden">Editar</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Abrir bolsa con ${cartCount} productos`}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] md:min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sk-primary)]"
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
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[var(--sk-surface)]/95 backdrop-blur-md border-t border-[var(--sk-border)] grid grid-cols-5 items-center"
      >
        <button
          type="button"
          onClick={() => onNavigate('store', 'catalogo')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium transition-colors ${
            activeView === 'store'
              ? 'text-[var(--sk-primary)]'
              : 'text-[var(--sk-muted)]'
          }`}
        >
          <LayoutGrid
            className="w-5 h-5 mb-0.5"
            strokeWidth={activeView === 'store' ? 2.2 : 1.75}
          />
          <span className="whitespace-nowrap">Catálogo</span>
        </button>

        <button
          type="button"
          onClick={onOpenOrderLookup}
          className="flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium text-[var(--sk-muted)] hover:text-[var(--sk-primary)] transition-colors"
        >
          <Search className="w-5 h-5 mb-0.5" strokeWidth={1.75} />
          <span className="whitespace-nowrap">Consultar</span>
        </button>

        <button
          type="button"
          onClick={onOpenCart}
          className="flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium text-[var(--sk-muted)] hover:text-[var(--sk-primary)] transition-colors relative"
        >
          <div className="relative">
            <ShoppingBag className="w-5 h-5 mb-0.5" strokeWidth={1.75} />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 bg-[var(--sk-primary)] text-white text-[10px] font-mono tabular-nums rounded-full flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </div>
          <span className="whitespace-nowrap">Bolsa</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium transition-colors ${
            activeView === 'orders'
              ? 'text-[var(--sk-primary)]'
              : 'text-[var(--sk-muted)]'
          }`}
        >
          <Package
            className="w-5 h-5 mb-0.5"
            strokeWidth={activeView === 'orders' ? 2.2 : 1.75}
          />
          <span className="whitespace-nowrap">Pedidos</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium transition-colors ${
            activeView === 'admin'
              ? 'text-[var(--sk-primary)]'
              : 'text-[var(--sk-muted)]'
          }`}
        >
          <ShieldCheck
            className="w-5 h-5 mb-0.5"
            strokeWidth={activeView === 'admin' ? 2.2 : 1.75}
          />
          <span className="whitespace-nowrap">Admin</span>
        </button>
      </nav>
    </>
  );
}
