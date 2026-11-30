import { useMemo, useRef, useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  Plus,
  Check,
  Pencil,
  Minus,
  GripVertical,
  GripHorizontal,
  Move,
  RotateCcw,
} from 'lucide-react';
import {
  Product,
  ProductCategory,
  SiteConfig,
  SiteMediaConfig,
} from '../types';
import { FABRIC_COLOR_HEX, formatCurrency } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';
import { EditorSectionTab } from './LiveSiteEditor';

interface CatalogSectionProps {
  products: Product[];
  loading: boolean;
  siteConfig: SiteConfig;
  canEdit: boolean;
  editMode: boolean;
  onEditSection: (tab: EditorSectionTab) => void;
  onUpdateMedia: (patch: Partial<SiteMediaConfig>) => void;
  onReorderProducts: (draggedId: string, targetId: string) => Promise<void>;
  onUpdateProductImagePosition: (
    productId: string,
    posX: number,
    posY: number
  ) => Promise<void>;
  onEditProduct?: (product: Product) => void;
  onNewProduct?: () => void;
  onQuickStockDelta?: (product: Product, delta: number) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
}

type SortOrder = 'featured' | 'price-asc' | 'price-desc';

export function CatalogSection({
  products,
  loading,
  siteConfig,
  canEdit,
  editMode,
  onEditSection,
  onUpdateMedia,
  onReorderProducts,
  onUpdateProductImagePosition,
  onEditProduct,
  onNewProduct,
  onQuickStockDelta,
  onSelectProduct,
  onQuickAdd,
}: CatalogSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    'Todos' | ProductCategory
  >('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('featured');
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Drag-and-drop card reordering state
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Interactive photo resizing & image focal panning state
  const [resizingHeightPx, setResizingHeightPx] = useState<number | null>(null);
  const [panPreview, setPanPreview] = useState<{
    productId: string;
    x: number;
    y: number;
  } | null>(null);
  const imageBoxRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const filterCategories = useMemo(
    () => ['Todos', ...siteConfig.categories],
    [siteConfig.categories]
  );

  const customPhotoHeight =
    typeof siteConfig.media.productPhotoHeight === 'number' &&
    siteConfig.media.productPhotoHeight > 0
      ? siteConfig.media.productPhotoHeight
      : 0;

  const activePhotoHeight = resizingHeightPx ?? customPhotoHeight;

  const aspectClass =
    activePhotoHeight > 0
      ? ''
      : siteConfig.media.productAspect === '1/1'
        ? 'aspect-square'
        : siteConfig.media.productAspect === '3/4'
          ? 'aspect-[3/4]'
          : siteConfig.media.productAspect === '16/9'
            ? 'aspect-video'
            : 'aspect-[4/3]';

  const gridColsClass =
    siteConfig.media.gridColumns === 2
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2'
      : siteConfig.media.gridColumns === 4
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (!p.active && !editMode) return false;
      const matchesCat =
        selectedCategory === 'Todos' || p.category === selectedCategory;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'price-asc') return a.price - b.price;
      if (sortOrder === 'price-desc') return b.price - a.price;

      const orderA =
        typeof a.displayOrder === 'number' ? a.displayOrder : 999999;
      const orderB =
        typeof b.displayOrder === 'number' ? b.displayOrder : 999999;
      if (orderA !== orderB) return orderA - orderB;

      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return (b.salesCount || 0) - (a.salesCount || 0);
    });
  }, [products, selectedCategory, searchQuery, sortOrder, editMode]);

  const handleQuickAddClick = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    if (product.stock <= 0) return;
    onQuickAdd(product);
    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === product.id ? null : curr));
    }, 1200);
  };

  const handlePhotoResizePointerDown = (
    e: React.PointerEvent,
    productId: string
  ) => {
    if (!editMode) return;
    e.preventDefault();
    e.stopPropagation();

    const currentHeight =
      imageBoxRefs.current[productId]?.getBoundingClientRect().height ||
      activePhotoHeight ||
      240;
    const startY = e.clientY;
    let latestHeight = Math.round(currentHeight);
    setResizingHeightPx(latestHeight);

    const handleMove = (ev: PointerEvent) => {
      const deltaY = ev.clientY - startY;
      latestHeight = Math.max(
        150,
        Math.min(480, Math.round(currentHeight + deltaY))
      );
      setResizingHeightPx(latestHeight);
      onUpdateMedia({ productPhotoHeight: latestHeight });
    };

    const handleUp = () => {
      setResizingHeightPx(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handlePhotoPanPointerDown = (
    e: React.PointerEvent,
    product: Product
  ) => {
    if (!editMode) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const baseX = typeof product.imagePosX === 'number' ? product.imagePosX : 50;
    const baseY = typeof product.imagePosY === 'number' ? product.imagePosY : 50;
    let latestX = baseX;
    let latestY = baseY;

    setPanPreview({ productId: product.id, x: latestX, y: latestY });

    const handleMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      latestX = Math.max(0, Math.min(100, Math.round(baseX - dx * 0.35)));
      latestY = Math.max(0, Math.min(100, Math.round(baseY - dy * 0.35)));
      setPanPreview({ productId: product.id, x: latestX, y: latestY });
    };

    const handleUp = () => {
      setPanPreview(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      if (latestX !== baseX || latestY !== baseY) {
        onUpdateProductImagePosition(product.id, latestX, latestY);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return (
    <section
      id="catalogo"
      className="py-12 md:py-16 border-t border-[var(--sk-border)]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-medium tracking-wider uppercase text-[var(--sk-primary)] mb-1.5">
              {siteConfig.texts.catalogKicker}
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--sk-text)] [text-wrap:balance]">
              {siteConfig.texts.catalogTitle}
            </h2>
            {siteConfig.texts.catalogSubtitle?.trim() && (
              <p className="text-sm text-[var(--sk-muted)] mt-1">
                {siteConfig.texts.catalogSubtitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {editMode && (
              <>
                <button
                  type="button"
                  onClick={() => onEditSection('categories')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-primary)] rounded-xl text-xs font-semibold text-[var(--sk-primary)] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Categorías</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEditSection('media')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs font-medium text-[var(--sk-text)] cursor-pointer hover:border-[var(--sk-primary)]"
                >
                  <span>Columnas y tamaño de fotos</span>
                </button>
                {activePhotoHeight > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdateMedia({ productPhotoHeight: 0 })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-muted)] hover:text-[var(--sk-text)] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Auto ({activePhotoHeight}px)</span>
                  </button>
                )}
                {onNewProduct && (
                  <button
                    type="button"
                    onClick={onNewProduct}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--sk-primary)] text-white rounded-xl text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nuevo producto</span>
                  </button>
                )}
              </>
            )}

            <p className="text-sm text-[var(--sk-muted)] tabular-nums">
              {visibleProducts.length}{' '}
              {visibleProducts.length === 1
                ? 'pieza disponible'
                : 'piezas disponibles'}
            </p>
          </div>
        </div>

        {editMode && visibleProducts.length > 0 && (
          <p className="mb-5 text-xs text-[var(--sk-primary)] font-medium">
            Modo Edición activo: arrastrá la barra superior de cualquier tarjeta para cambiar su posición en la tienda, arrastrá sobre una foto para mover su encuadre o arrastrá su borde inferior para cambiar la altura.
          </p>
        )}

        {/* Search, Filter Tabs & Sort */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            {filterCategories.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[var(--sk-primary)] text-white'
                      : 'bg-[var(--sk-surface)] text-[var(--sk-muted)] border border-[var(--sk-border)] hover:text-[var(--sk-text)]'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 text-[var(--sk-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  siteConfig.texts.searchPlaceholder ||
                  'Buscar bolsos, estuches...'
                }
                aria-label="Buscar productos"
                className="w-full pl-10 pr-3.5 py-2 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] placeholder:text-[var(--sk-muted)]/70 focus:outline-none focus:border-[var(--sk-primary)]"
              />
            </div>

            <div className="relative flex items-center">
              <SlidersHorizontal className="w-4 h-4 text-[var(--sk-muted)] absolute left-3.5 pointer-events-none" />
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                aria-label="Ordenar productos"
                className="w-full sm:w-auto pl-9 pr-8 py-2 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)] cursor-pointer"
              >
                <option value="featured">Orden de tienda</option>
                <option value="price-asc">Menor precio</option>
                <option value="price-desc">Mayor precio</option>
              </select>
            </div>
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className={`grid ${gridColsClass} gap-6`}>
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl overflow-hidden animate-pulse"
              >
                <div className={`${aspectClass} bg-[var(--sk-canvas)]`} />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-24 bg-[var(--sk-border)] rounded" />
                  <div className="h-5 w-3/4 bg-[var(--sk-border)] rounded" />
                  <div className="h-4 w-28 bg-[var(--sk-border)] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-10 text-center">
            <p className="font-display text-2xl font-semibold text-[var(--sk-text)] mb-2">
              Todavía no hay productos publicados
            </p>
            <p className="text-sm text-[var(--sk-muted)] mb-5 max-w-md mx-auto">
              El catálogo está vacío y listo para que cargues tus primeras piezas artesanales con fotos reales.
            </p>
            {canEdit && onNewProduct && (
              <button
                type="button"
                onClick={onNewProduct}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar primer producto</span>
              </button>
            )}
          </div>
        ) : visibleProducts.length === 0 ? (
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-10 text-center">
            <p className="font-display text-2xl font-semibold text-[var(--sk-text)] mb-2">
              Sin coincidencias en esta categoría
            </p>
            <p className="text-sm text-[var(--sk-muted)] mb-5">
              Probá limpiando los filtros o escribí otro término de búsqueda.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Todos');
                setSearchQuery('');
              }}
              className="px-5 py-2.5 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Ver todo el catálogo
            </button>
          </div>
        ) : (
          <div className={`grid ${gridColsClass} gap-6`}>
            {visibleProducts.map((product) => {
              const outOfStock = product.stock <= 0;
              const lowStock = product.stock > 0 && product.stock <= 3;
              const isJustAdded = justAddedId === product.id;
              const isDragged = draggedId === product.id;
              const isDropTarget =
                dragOverId === product.id && draggedId !== product.id;

              const posX =
                panPreview?.productId === product.id
                  ? panPreview.x
                  : typeof product.imagePosX === 'number'
                    ? product.imagePosX
                    : 50;
              const posY =
                panPreview?.productId === product.id
                  ? panPreview.y
                  : typeof product.imagePosY === 'number'
                    ? product.imagePosY
                    : 50;

              return (
                <article
                  key={product.id}
                  draggable={editMode}
                  onDragStart={(e) => {
                    if (!editMode) return;
                    setDraggedId(product.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', product.id);
                  }}
                  onDragOver={(e) => {
                    if (!editMode || !draggedId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverId !== product.id) {
                      setDragOverId(product.id);
                    }
                  }}
                  onDrop={async (e) => {
                    if (!editMode) return;
                    e.preventDefault();
                    const sourceId =
                      draggedId || e.dataTransfer.getData('text/plain');
                    setDraggedId(null);
                    setDragOverId(null);
                    if (sourceId && sourceId !== product.id) {
                      await onReorderProducts(sourceId, product.id);
                    }
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  onClick={() => {
                    if (!editMode) onSelectProduct(product);
                  }}
                  className={`group bg-[var(--sk-surface)] border rounded-2xl overflow-hidden flex flex-col transition-all duration-200 ${
                    editMode ? 'cursor-default' : 'cursor-pointer hover:-translate-y-0.5'
                  } ${
                    isDropTarget
                      ? 'ring-2 ring-[var(--sk-primary)] border-[var(--sk-primary)] scale-[1.01]'
                      : isDragged
                        ? 'opacity-50 border-dashed border-[var(--sk-primary)]'
                        : !product.active
                          ? 'border-dashed border-[#9E2A4D]/60 opacity-80'
                          : 'border-[var(--sk-border)] hover:border-[var(--sk-primary)]'
                  }`}
                >
                  {/* Edit Mode Drag-Position Handle Bar */}
                  {editMode && (
                    <div className="px-3 py-2 bg-[var(--sk-canvas)] border-b border-[var(--sk-border)] flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--sk-primary)]">
                        <GripVertical className="w-3.5 h-3.5" />
                        <span>Arrastrar posición</span>
                      </span>

                      {onEditProduct && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditProduct(product);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[var(--sk-surface)] border border-[var(--sk-border)] hover:border-[var(--sk-primary)] rounded-lg text-[11px] font-semibold text-[var(--sk-text)] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3 text-[var(--sk-primary)]" />
                          <span>Editar</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Image Container with Mouse-Drag Resize & Focal Pan */}
                  <div
                    ref={(el) => {
                      imageBoxRefs.current[product.id] = el;
                    }}
                    onPointerDown={
                      editMode
                        ? (e) => handlePhotoPanPointerDown(e, product)
                        : undefined
                    }
                    style={
                      activePhotoHeight > 0
                        ? { height: `${activePhotoHeight}px` }
                        : undefined
                    }
                    className={`${aspectClass} bg-[var(--sk-canvas)] overflow-hidden relative select-none ${
                      editMode ? 'cursor-move' : ''
                    }`}
                  >
                    <SafeImage
                      src={product.imageUrl}
                      alt={product.name}
                      fallbackTitle={product.name}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      style={{ objectPosition: `${posX}% ${posY}%` }}
                    />

                    {editMode && (
                      <>
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-1 bg-[var(--sk-surface)]/90 border border-[var(--sk-border)] rounded-lg text-[10px] font-medium text-[var(--sk-text)] pointer-events-none">
                          <Move className="w-3 h-3 text-[var(--sk-primary)]" />
                          <span>
                            {panPreview?.productId === product.id
                              ? `${posX}% · ${posY}%`
                              : 'Mover foto'}
                          </span>
                        </span>

                        <button
                          type="button"
                          onPointerDown={(e) =>
                            handlePhotoResizePointerDown(e, product.id)
                          }
                          aria-label={`Arrastrar para cambiar el tamaño de las fotos del catálogo`}
                          className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-black/50 to-transparent flex items-center justify-center gap-1 text-[10px] font-medium text-white cursor-ns-resize"
                        >
                          <GripHorizontal className="w-3.5 h-3.5" />
                          <span className="tabular-nums">
                            {activePhotoHeight > 0
                              ? `${activePhotoHeight} px`
                              : 'Ajustar tamaño'}
                          </span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--sk-muted)] mb-1.5">
                        <span className="uppercase tracking-wider">
                          {product.category}
                          {product.customizable ? ' · Personalizable' : ''}
                          {!product.active ? ' · Pausado' : ''}
                        </span>
                        <span
                          className={`tabular-nums font-medium ${
                            outOfStock
                              ? 'text-[#9E2A4D]'
                              : lowStock
                                ? 'text-[#9A5B13]'
                                : 'text-[var(--sk-muted)]'
                          }`}
                        >
                          {outOfStock
                            ? 'Agotado'
                            : lowStock
                              ? `Quedan ${product.stock}`
                              : `Stock: ${product.stock}`}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-[var(--sk-text)] leading-snug mb-2">
                        {product.name}
                      </h3>

                      <p className="text-xs text-[var(--sk-muted)] line-clamp-2 leading-relaxed mb-4">
                        {product.description}
                      </p>
                    </div>

                    <div>
                      {/* Available Fabric Swatches */}
                      <div className="flex items-center gap-2 mb-4">
                        <div className="flex items-center gap-1.5">
                          {product.colors.slice(0, 4).map((color) => (
                            <span
                              key={color}
                              title={color}
                              className="w-3.5 h-3.5 rounded-full border border-[var(--sk-border)]"
                              style={{
                                backgroundColor:
                                  FABRIC_COLOR_HEX[color] || '#C9B4E2',
                              }}
                            />
                          ))}
                        </div>
                        <span className="text-xs text-[var(--sk-muted)] truncate">
                          {product.colors[0]}
                          {product.colors.length > 1
                            ? ` +${product.colors.length - 1}`
                            : ''}
                        </span>
                      </div>

                      {editMode && onQuickStockDelta ? (
                        <div
                          className="pt-3 border-t border-[var(--sk-border)] flex items-center justify-between gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="text-base font-semibold text-[var(--sk-text)] font-mono tabular-nums">
                            {formatCurrency(product.price)}
                          </span>
                          <div className="inline-flex items-center border border-[var(--sk-border)] rounded-xl bg-[var(--sk-canvas)]">
                            <button
                              type="button"
                              disabled={product.stock <= 0}
                              onClick={() => onQuickStockDelta(product, -1)}
                              aria-label="Restar stock"
                              className="w-9 h-9 flex items-center justify-center text-[var(--sk-text)] disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2 text-xs font-mono tabular-nums font-semibold">
                              {product.stock}
                            </span>
                            <button
                              type="button"
                              onClick={() => onQuickStockDelta(product, 1)}
                              aria-label="Sumar stock"
                              className="w-9 h-9 flex items-center justify-center text-[var(--sk-text)] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-3 border-t border-[var(--sk-border)] flex items-center justify-between gap-3">
                          <span className="text-base font-semibold text-[var(--sk-text)] font-mono tabular-nums">
                            {formatCurrency(product.price)}
                          </span>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectProduct(product);
                              }}
                              className="px-3 py-2 min-h-[40px] text-xs font-medium text-[var(--sk-primary)] hover:bg-[var(--sk-canvas)] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Personalizar
                            </button>
                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={(e) => handleQuickAddClick(e, product)}
                              aria-label={`Agregar ${product.name} a la bolsa`}
                              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                                outOfStock
                                  ? 'bg-[#EFEAF5] text-[#8B7D9B] cursor-not-allowed'
                                  : isJustAdded
                                    ? 'bg-[var(--sk-mint)] text-white cursor-pointer'
                                    : 'bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white cursor-pointer'
                              }`}
                            >
                              {isJustAdded ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Listo</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Agregar</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
