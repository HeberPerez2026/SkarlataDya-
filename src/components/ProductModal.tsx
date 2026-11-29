import { useEffect, useState } from 'react';
import { X, Minus, Plus, Share2, Check } from 'lucide-react';
import { Product } from '../types';
import { FABRIC_COLOR_HEX, formatCurrency } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (payload: {
    product: Product;
    selectedColor: string;
    customText: string;
    customNote: string;
    quantity: number;
  }) => void;
}

export function ProductModal({
  product,
  onClose,
  onAddToCart,
}: ProductModalProps) {
  const [selectedColor, setSelectedColor] = useState('');
  const [customText, setCustomText] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    if (product) {
      setSelectedColor(product.colors[0] || 'Lavanda Pastel');
      setCustomText('');
      setCustomNote('');
      setQuantity(1);
      setCopiedShare(false);
    }
  }, [product]);

  if (!product) return null;

  const outOfStock = product.stock <= 0;

  const handleShare = async () => {
    const shareText = `Mirá este diseño artesanal de Skarlata DyA: ${product.name} (${formatCurrency(product.price)})`;
    try {
      await navigator.clipboard.writeText(
        `${shareText} — ${window.location.href}`
      );
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      setCopiedShare(true);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (outOfStock) return;
    onAddToCart({
      product,
      selectedColor,
      customText: customText.trim(),
      customNote: customNote.trim(),
      quantity,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#1E1B24]/45 backdrop-blur-sm p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-3xl max-h-[92vh] bg-white rounded-t-3xl md:rounded-2xl border border-[#E7DCF5] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grabber & header */}
        <div className="md:hidden w-10 h-1 bg-[#D7C5EA] rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#F0EAF7]">
          <span className="text-xs uppercase tracking-wider text-[#5A506B]">
            {product.category} · Confección artesanal
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-medium text-[#7852B2] hover:bg-[#F4EFFB] rounded-lg transition-colors cursor-pointer"
            >
              {copiedShare ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Enlace copiado</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Compartir</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar detalle de producto"
              className="w-10 h-10 flex items-center justify-center rounded-xl text-[#5A506B] hover:bg-[#F4EFFB] hover:text-[#1E1B24] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <form
          onSubmit={handleSubmit}
          className="overflow-y-auto flex-1 grid grid-cols-1 md:grid-cols-12"
        >
          {/* Left Sticky Photography */}
          <div className="md:col-span-5 bg-[#F4EFFB] p-4 md:p-6 flex flex-col justify-between">
            <div className="aspect-[4/3] md:aspect-square rounded-xl overflow-hidden border border-[#E7DCF5] bg-white">
              <SafeImage
                src={product.imageUrl}
                alt={product.name}
                fallbackTitle={product.name}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Live Swatch & Embroidery Preview */}
            <div className="mt-4 p-3.5 bg-white/90 rounded-xl border border-[#E7DCF5]">
              <p className="text-[11px] uppercase tracking-wider text-[#5A506B] mb-1.5">
                Vista previa de combinación
              </p>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="w-5 h-5 rounded-full border border-[#C9B4E2] shrink-0"
                    style={{
                      backgroundColor:
                        FABRIC_COLOR_HEX[selectedColor] || '#C9B4E2',
                    }}
                  />
                  <span className="text-xs font-medium text-[#1E1B24]">
                    {selectedColor}
                  </span>
                </div>
                {customText.trim() && (
                  <span className="font-display italic text-sm font-semibold text-[#603D96] truncate max-w-[130px]">
                    “{customText.trim()}”
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Contiguous Purchase & Customizer Module */}
          <div className="md:col-span-7 p-5 md:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div>
                <h2
                  id="product-modal-title"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[#1E1B24] leading-tight mb-2"
                >
                  {product.name}
                </h2>
                <div className="flex items-center gap-3">
                  <span className="text-xl font-semibold font-mono tabular-nums text-[#1E1B24]">
                    {formatCurrency(product.price)}
                  </span>
                  <span className="text-xs text-[#5A506B] tabular-nums">
                    · {outOfStock ? 'Sin stock momentáneo' : `${product.stock} unidades en taller`}
                  </span>
                </div>
              </div>

              <p className="text-sm text-[#5A506B] leading-relaxed">
                {product.description}
              </p>

              {/* Fabric Tone Selector */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#1E1B24] mb-2">
                  Tono de tela: <span className="font-normal text-[#5A506B]">{selectedColor}</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {product.colors.map((color) => {
                    const active = selectedColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setSelectedColor(color)}
                        className={`inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F4EFFB] border-2 border-[#7852B2] text-[#1E1B24]'
                            : 'bg-white border border-[#E7DCF5] text-[#5A506B] hover:border-[#C9B4E2]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-[#D7C5EA]"
                          style={{
                            backgroundColor:
                              FABRIC_COLOR_HEX[color] || '#C9B4E2',
                          }}
                        />
                        <span>{color}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Customization Inputs */}
              {product.customizable && (
                <div className="space-y-3 pt-2 border-t border-[#F0EAF7]">
                  <div>
                    <label
                      htmlFor="custom-embroidery"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#1E1B24] mb-1.5"
                    >
                      Bordado o iniciales personalizadas (opcional)
                    </label>
                    <input
                      id="custom-embroidery"
                      type="text"
                      maxLength={24}
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value)}
                      placeholder="Ej: Sofi · M.G. · Taller Creativo"
                      className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] placeholder:text-[#8B7D9B] focus:outline-none focus:border-[#7852B2]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="custom-notes"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#1E1B24] mb-1.5"
                    >
                      Notas de confección o regalo (opcional)
                    </label>
                    <textarea
                      id="custom-notes"
                      rows={2}
                      maxLength={180}
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      placeholder="Ej: Cierre dorado, bolsillo interno extra o tarjeta de regalo..."
                      className="w-full px-3.5 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] placeholder:text-[#8B7D9B] focus:outline-none focus:border-[#7852B2] resize-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Purchase Action Bar */}
            <div className="pt-4 border-t border-[#E7DCF5] flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="flex items-center justify-between sm:justify-start border border-[#E7DCF5] rounded-xl bg-[#FCFAFE] px-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1 || outOfStock}
                  aria-label="Disminuir cantidad"
                  className="w-11 h-11 flex items-center justify-center text-[#1E1B24] disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center text-sm font-mono tabular-nums font-semibold text-[#1E1B24]">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setQuantity((q) => Math.min(product.stock, q + 1))
                  }
                  disabled={quantity >= product.stock || outOfStock}
                  aria-label="Aumentar cantidad"
                  className="w-11 h-11 flex items-center justify-center text-[#1E1B24] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="submit"
                disabled={outOfStock}
                className="flex-1 px-6 py-3 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] disabled:bg-[#D7C5EA] text-white text-sm font-medium rounded-xl transition-colors tabular-nums cursor-pointer"
              >
                {outOfStock
                  ? 'Sin stock disponible'
                  : `Agregar a la bolsa · ${formatCurrency(product.price * quantity)}`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
