import { X, Minus, Plus, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import { CartItem } from '../types';
import { formatCurrency } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onProceedToCheckout: () => void;
}

const FREE_SHIPPING_THRESHOLD = 45000;
const FLAT_SHIPPING_COST = 4500;

export function CartDrawer({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
}: CartDrawerProps) {
  if (!isOpen) return null;

  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const qualifiesFreeShipping = subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0;
  const shippingCost = qualifiesFreeShipping ? 0 : FLAT_SHIPPING_COST;
  const total = subtotal + shippingCost;
  const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const progressPct = Math.min(100, (subtotal / FREE_SHIPPING_THRESHOLD) * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#241A31]/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Bolsa de compras"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md bg-white h-full flex flex-col border-l border-[#E4DBEE]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E4DBEE] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#6D4C94]" />
            <h2 className="font-display text-2xl font-semibold text-[#241A31]">
              Tu Bolsa
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#625474]">
              ({items.reduce((acc, i) => acc + i.quantity, 0)})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar bolsa"
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#625474] hover:bg-[#F4EFF9] hover:text-[#241A31] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Shipping Indicator */}
        {items.length > 0 && (
          <div className="px-5 py-3 bg-[#FAF8FC] border-b border-[#E4DBEE]">
            <p className="text-xs text-[#241A31] mb-2">
              {qualifiesFreeShipping ? (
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
            <div className="h-1.5 w-full bg-[#EAE1F4] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#6D4C94] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-14 h-14 rounded-2xl bg-[#F4EFF9] flex items-center justify-center text-[#6D4C94] mb-4">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="font-display text-2xl font-semibold text-[#241A31] mb-1.5">
                Tu bolsa está vacía
              </p>
              <p className="text-sm text-[#625474] max-w-xs mb-6">
                Explorá los bolsos, cartucheras y estuches artesanales para empezar tu pedido.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 min-h-[44px] bg-[#6D4C94] text-white text-sm font-medium rounded-xl hover:bg-[#573A7A] transition-colors cursor-pointer"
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
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#F4EFF9] border border-[#E4DBEE] shrink-0">
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.productName}
                    fallbackTitle={item.productName}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#241A31] leading-snug truncate">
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

                  <p className="text-xs text-[#625474] mt-0.5">
                    Tono: {item.selectedColor}
                    {item.customText ? ` · Bordado: "${item.customText}"` : ''}
                  </p>
                  {item.customNote && (
                    <p className="text-xs text-[#625474] mt-0.5 italic truncate">
                      Nota: {item.customNote}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="inline-flex items-center border border-[#E4DBEE] rounded-lg bg-[#FAF8FC]">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.cartKey, -1)}
                        aria-label="Restar unidad"
                        className="w-9 h-9 flex items-center justify-center text-[#241A31] hover:bg-[#F4EFF9] rounded-l-lg cursor-pointer"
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
                        className="w-9 h-9 flex items-center justify-center text-[#241A31] hover:bg-[#F4EFF9] disabled:opacity-40 rounded-r-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="text-sm font-semibold font-mono tabular-nums text-[#241A31]">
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
          <div className="p-5 border-t border-[#E4DBEE] bg-[#FAF8FC] space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#625474]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-[#625474]">
                <span>Envío estimado</span>
                <span className="font-mono tabular-nums">
                  {shippingCost === 0 ? 'Bonificado' : formatCurrency(shippingCost)}
                </span>
              </div>
              <div className="flex justify-between text-base font-semibold text-[#241A31] pt-2 border-t border-[#E4DBEE]">
                <span>Total</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(total)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onProceedToCheckout}
              className="w-full py-3.5 px-5 min-h-[48px] bg-[#6D4C94] hover:bg-[#573A7A] text-white text-sm font-medium rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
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
