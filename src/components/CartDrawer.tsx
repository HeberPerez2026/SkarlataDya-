import { X, Minus, Plus, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import { CartItem } from '../types';
import { formatCurrency } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  shippingCost: number;
  freeShippingThreshold: number;
  onUpdateQuantity: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onProceedToCheckout: () => void;
}

export function CartDrawer({
  isOpen,
  onClose,
  items,
  shippingCost: configuredShippingCost,
  freeShippingThreshold,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
}: CartDrawerProps) {
  if (!isOpen) return null;

  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const hasFreeThreshold = freeShippingThreshold > 0;
  const qualifiesFreeShipping =
    subtotal === 0 ||
    configuredShippingCost <= 0 ||
    (hasFreeThreshold && subtotal >= freeShippingThreshold);
  const shippingCost = qualifiesFreeShipping ? 0 : configuredShippingCost;
  const total = subtotal + shippingCost;
  const remainingForFreeShipping = hasFreeThreshold
    ? Math.max(0, freeShippingThreshold - subtotal)
    : 0;
  const progressPct = hasFreeThreshold
    ? Math.min(100, (subtotal / freeShippingThreshold) * 100)
    : 100;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1E1B24]/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Bolsa de compras"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md bg-white h-full flex flex-col border-l border-[#E7DCF5]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E7DCF5] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#7852B2]" />
            <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
              Tu Bolsa
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#5A506B]">
              ({items.reduce((acc, i) => acc + i.quantity, 0)})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar bolsa"
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#5A506B] hover:bg-[#F4EFFB] hover:text-[#1E1B24] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dynamic Shipping Indicator */}
        {items.length > 0 && (
          <div className="px-5 py-3 bg-[#FCFAFE] border-b border-[#E7DCF5]">
            <p className="text-xs text-[#1E1B24] mb-2">
              {configuredShippingCost <= 0 ? (
                <span>
                  Tenés <strong>envío gratis</strong> incluido en toda la tienda.
                </span>
              ) : !hasFreeThreshold ? (
                <span>
                  Costo de envío fijo:{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrency(configuredShippingCost)}
                  </strong>
                  .
                </span>
              ) : qualifiesFreeShipping ? (
                <span>
                  Tenés <strong>envío bonificado</strong> incluido en este pedido.
                </span>
              ) : (
                <span>
                  Te faltan{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrency(remainingForFreeShipping)}
                  </strong>{' '}
                  para envío gratis.
                </span>
              )}
            </p>
            {(configuredShippingCost <= 0 || hasFreeThreshold) && (
              <div className="h-1.5 w-full bg-[#EAE1F4] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--sk-primary)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-14 h-14 rounded-2xl bg-[#F4EFFB] flex items-center justify-center text-[#7852B2] mb-4">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="font-display text-2xl font-semibold text-[#1E1B24] mb-1.5">
                Tu bolsa está vacía
              </p>
              <p className="text-sm text-[#5A506B] max-w-xs mb-6">
                Explorá los bolsos, cartucheras y estuches artesanales para empezar tu pedido.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 min-h-[44px] bg-[var(--sk-primary)] text-white text-sm font-medium rounded-xl hover:bg-[#603D96] transition-colors cursor-pointer"
              >
                Ver catálogo
              </button>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.cartKey}
                className="flex gap-3.5 pb-4 border-b border-[#F0EAF7] last:border-b-0"
              >
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#F4EFFB] border border-[#E7DCF5] shrink-0">
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.productName}
                    fallbackTitle={item.productName}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#1E1B24] leading-snug truncate">
                      {item.productName}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.cartKey)}
                      aria-label={`Eliminar ${item.productName}`}
                      className="p-1.5 text-[#8B7D9B] hover:text-[#9E2A4D] rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-[#5A506B] mt-0.5">
                    Tono: {item.selectedColor}
                    {item.customText ? ` · Bordado: "${item.customText}"` : ''}
                  </p>
                  {item.customNote && (
                    <p className="text-xs text-[#5A506B] mt-0.5 italic truncate">
                      Nota: {item.customNote}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="inline-flex items-center border border-[#E7DCF5] rounded-lg bg-[#FCFAFE]">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.cartKey, -1)}
                        aria-label="Restar unidad"
                        className="w-9 h-9 flex items-center justify-center text-[#1E1B24] hover:bg-[#F4EFFB] rounded-l-lg cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-mono tabular-nums font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={item.quantity >= item.maxStock}
                        onClick={() => onUpdateQuantity(item.cartKey, 1)}
                        aria-label="Sumar unidad"
                        className="w-9 h-9 flex items-center justify-center text-[#1E1B24] hover:bg-[#F4EFFB] disabled:opacity-40 rounded-r-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="text-sm font-semibold font-mono tabular-nums text-[#1E1B24]">
                      {formatCurrency(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Checkout Summary */}
        {items.length > 0 && (
          <div className="p-5 border-t border-[#E7DCF5] bg-[#FCFAFE] space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#5A506B]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-[#5A506B]">
                <span>Envío estimado</span>
                <span className="font-mono tabular-nums">
                  {shippingCost === 0 ? 'Bonificado' : formatCurrency(shippingCost)}
                </span>
              </div>
              <div className="flex justify-between text-base font-semibold text-[#1E1B24] pt-2 border-t border-[#E7DCF5]">
                <span>Total</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(total)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onProceedToCheckout}
              className="w-full py-3.5 px-5 min-h-[48px] bg-[var(--sk-primary)] hover:bg-[#603D96] text-white text-sm font-medium rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Continuar al pago seguro</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
