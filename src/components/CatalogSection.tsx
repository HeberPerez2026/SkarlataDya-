import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, Plus, Check } from 'lucide-react';
import { Product, ProductCategory } from '../types';
import { FABRIC_COLOR_HEX, formatCurrency } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';

interface CatalogSectionProps {
  products: Product[];
  loading: boolean;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
}

const CATEGORIES: ('Todos' | ProductCategory)[] = [
  'Todos',
  'Bolsos',
  'Cartucheras',
  'Estuches',
  'Organizadores',
  'Accesorios',
];

type SortOrder = 'featured' | 'price-asc' | 'price-desc';

export function CatalogSection({
  products,
  loading,
  onSelectProduct,
  onQuickAdd,
}: CatalogSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | ProductCategory>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('featured');
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (!p.active) return false;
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
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return (b.salesCount || 0) - (a.salesCount || 0);
    });
  }, [products, selectedCategory, searchQuery, sortOrder]);

  const handleQuickAddClick = (
    e: React.MouseEvent,
    product: Product
  ) => {
    e.stopPropagation();
    if (product.stock <= 0) return;
    onQuickAdd(product);
    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === product.id ? null : curr));
    }, 1200);
  };

  return (
    <section id="catalogo" className="py-12 md:py-16 border-t border-[#E4DBEE]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium tracking-wider uppercase text-[#6D4C94] mb-1.5">
              Catálogo interactivo
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#241A31] [text-wrap:balance]">
              Colección hecha a mano
            </h2>
          </div>

          <p className="text-sm text-[#625474] tabular-nums">
            {visibleProducts.length}{' '}
            {visibleProducts.length === 1 ? 'pieza disponible' : 'piezas disponibles'}
          </p>
        </div>

        {/* Search, Filter Tabs & Sort */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
          {/* Category Segmented Controls (Horizontal Scroll on Mobile) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            {CATEGORIES.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#6D4C94] text-white'
                      : 'bg-white text-[#625474] border border-[#E4DBEE] hover:text-[#241A31] hover:bg-[#F4EFF9]'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>

          {/* Search + Sort */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 text-[#625474] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar bolsos, estuches..."
                aria-label="Buscar productos"
                className="w-full pl-10 pr-3.5 py-2 min-h-[42px] bg-white border border-[#E4DBEE] rounded-xl text-sm text-[#241A31] placeholder:text-[#8B7D9B] focus:outline-none focus:border-[#6D4C94]"
              />
            </div>

            <div className="relative flex items-center">
              <SlidersHorizontal className="w-4 h-4 text-[#625474] absolute left-3.5 pointer-events-none" />
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                aria-label="Ordenar productos"
                className="w-full sm:w-auto pl-9 pr-8 py-2 min-h-[42px] bg-white border border-[#E4DBEE] rounded-xl text-sm text-[#241A31] focus:outline-none focus:border-[#6D4C94] cursor-pointer"
              >
                <option value="featured">Destacados</option>
                <option value="price-asc">Menor precio</option>
                <option value="price-desc">Mayor precio</option>
              </select>
            </div>
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E4DBEE] rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#F4EFF9]" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-24 bg-[#EAE1F4] rounded" />
                  <div className="h-5 w-3/4 bg-[#EAE1F4] rounded" />
                  <div className="h-4 w-28 bg-[#EAE1F4] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : visibleProducts.length === 0 ? (
          <div className="bg-white border border-[#E4DBEE] rounded-2xl p-10 text-center">
            <p className="font-display text-2xl font-semibold text-[#241A31] mb-2">
              Sin coincidencias en esta categoría
            </p>
            <p className="text-sm text-[#625474] mb-5">
              Probá limpiando los filtros o escribí otro término de búsqueda.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Todos');
                setSearchQuery('');
              }}
              className="px-5 py-2.5 min-h-[44px] bg-[#6D4C94] text-white text-sm font-medium rounded-xl hover:bg-[#573A7A] transition-colors cursor-pointer"
            >
              Ver todo el catálogo
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleProducts.map((product) => {
              const outOfStock = product.stock <= 0;
              const lowStock = product.stock > 0 && product.stock <= 3;
              const isJustAdded = justAddedId === product.id;

              return (
                <article
                  key={product.id}
                  onClick={() => onSelectProduct(product)}
                  className="group bg-white border border-[#E4DBEE] rounded-2xl overflow-hidden flex flex-col cursor-pointer transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#C9B4E2]"
                >
                  {/* Image Container (65%-75% visual weight) */}
                  <div className="aspect-[4/3] bg-[#F4EFF9] overflow-hidden relative">
                    <SafeImage
                      src={product.imageUrl}
                      alt={product.name}
                      fallbackTitle={product.name}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>

                  {/* Card Body — Clean Unboxed Metadata */}
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#625474] mb-1.5">
                        <span className="uppercase tracking-wider">
                          {product.category}
                          {product.customizable ? ' · Personalizable' : ''}
                        </span>
                        <span
                          className={`tabular-nums font-medium ${
                            outOfStock
                              ? 'text-[#9E2A4D]'
                              : lowStock
                                ? 'text-[#9A5B13]'
                                : 'text-[#625474]'
                          }`}
                        >
                          {outOfStock
                            ? 'Agotado'
                            : lowStock
                              ? `Quedan ${product.stock}`
                              : `Stock: ${product.stock}`}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-[#241A31] leading-snug mb-2">
                        {product.name}
                      </h3>

                      <p className="text-xs text-[#625474] line-clamp-2 leading-relaxed mb-4">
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
                              className="w-3.5 h-3.5 rounded-full border border-[#D7C5EA]"
                              style={{
                                backgroundColor:
                                  FABRIC_COLOR_HEX[color] || '#C9B4E2',
                              }}
                            />
                          ))}
                        </div>
                        <span className="text-xs text-[#625474] truncate">
                          {product.colors[0]}
                          {product.colors.length > 1
                            ? ` +${product.colors.length - 1}`
                            : ''}
                        </span>
                      </div>

                      {/* Price Baseline & Actions */}
                      <div className="pt-3 border-t border-[#F0EAF7] flex items-center justify-between gap-3">
                        <span className="text-base font-semibold text-[#241A31] font-mono tabular-nums">
                          {formatCurrency(product.price)}
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectProduct(product);
                            }}
                            className="px-3 py-2 min-h-[40px] text-xs font-medium text-[#6D4C94] hover:bg-[#F4EFF9] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                                  ? 'bg-[#2E6F4E] text-white cursor-pointer'
                                  : 'bg-[#6D4C94] hover:bg-[#573A7A] text-white cursor-pointer'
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
