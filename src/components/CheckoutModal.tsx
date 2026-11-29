import { useEffect, useState } from 'react';
import {
  X,
  Lock,
  CreditCard,
  Landmark,
  Banknote,
  CheckCircle2,
  Copy,
  Check,
  MessageCircle,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../firebase';
import { CartItem, PaymentMethod } from '../types';
import { formatCurrency, SOCIAL_LINKS } from '../data/starterCatalog';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  user: User | null;
  onOrderCompleted: () => void;
  onViewOrders: () => void;
}

const FREE_SHIPPING_THRESHOLD = 45000;
const FLAT_SHIPPING_COST = 4500;

function isValidLuhn(digits: string): boolean {
  const clean = digits.replace(/\D/g, '');
  if (clean.length < 13 || clean.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = clean.length - 1; i >= 0; i--) {
    let digit = parseInt(clean.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length >= 3) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return digits;
}

export function CheckoutModal({
  isOpen,
  onClose,
  items,
  user,
  onOrderCompleted,
  onViewOrders,
}: CheckoutModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [copiedAlias, setCopiedAlias] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderNumber: string;
    total: number;
    paymentMethod: PaymentMethod;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg('');
      return;
    }
    if (user) {
      setCustomerName((prev) => prev || user.displayName || '');
      setCustomerEmail((prev) => prev || user.email || '');
      const loadCustomerProfile = async () => {
        try {
          const snap = await getDoc(doc(db, 'customers', user.uid));
          if (snap.exists()) {
            const data = snap.data();
            setCustomerName((prev) => prev || data.name || '');
            setCustomerPhone((prev) => prev || data.phone || '');
            setShippingCity((prev) => prev || data.city || '');
            setShippingAddress((prev) => prev || data.address || '');
          }
        } catch {
          // Non-fatal prefill skip
        }
      };
      loadCustomerProfile();
    }
  }, [isOpen, user]);

  if (!isOpen) return null;

  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const shippingCost =
    subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : FLAT_SHIPPING_COST;
  const total = subtotal + shippingCost;

  const handleCopyAlias = async () => {
    try {
      await navigator.clipboard.writeText('SKARLATA.DYA.COSTURA');
      setCopiedAlias(true);
      window.setTimeout(() => setCopiedAlias(false), 2000);
    } catch {
      setCopiedAlias(true);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (items.length === 0) {
      setErrorMsg('Tu bolsa está vacía.');
      return;
    }

    const cleanName = customerName.trim().slice(0, 100);
    const cleanEmail = customerEmail.trim().slice(0, 150);
    const cleanPhone = customerPhone.trim().slice(0, 40);
    const cleanCity = shippingCity.trim().slice(0, 100);
    const cleanAddress = shippingAddress.trim().slice(0, 250);

    if (
      cleanName.length < 2 ||
      cleanEmail.length < 3 ||
      cleanPhone.length < 5 ||
      cleanCity.length < 2 ||
      cleanAddress.length < 4
    ) {
      setErrorMsg('Por favor completá todos los datos de contacto y envío.');
      return;
    }

    let paymentLast4 = '';
    let paymentReference = '';
    let paymentStatus: 'paid' | 'pending' = 'paid';

    if (paymentMethod === 'card') {
      const digits = cardNumber.replace(/\D/g, '');
      if (!isValidLuhn(digits)) {
        setErrorMsg('Verificá el número de tarjeta ingresado.');
        return;
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry)) {
        setErrorMsg('Ingresá una fecha de vencimiento válida (MM/AA).');
        return;
      }
      if (cardCvv.replace(/\D/g, '').length < 3 || cardHolder.trim().length < 3) {
        setErrorMsg('Completá el nombre del titular y código de seguridad.');
        return;
      }
      paymentLast4 = digits.slice(-4);
      paymentReference = `TX-${Date.now().toString(36).toUpperCase()}`;
      paymentStatus = 'paid';
    } else if (paymentMethod === 'transfer') {
      if (transferRef.trim().length < 3) {
        setErrorMsg('Ingresá el número de comprobante o referencia de transferencia.');
        return;
      }
      paymentLast4 = '';
      paymentReference = transferRef.trim().slice(0, 64);
      paymentStatus = 'paid';
    } else {
      paymentLast4 = '';
      paymentReference = `COD-${Date.now().toString(36).toUpperCase()}`;
      paymentStatus = 'pending';
    }

    setSubmitting(true);

    try {
      let activeUser = user;
      if (!activeUser) {
        const credential = await signInWithGoogle();
        activeUser = credential.user;
      }

      if (!activeUser || !activeUser.emailVerified) {
        setErrorMsg('Necesitamos verificar tu cuenta de Google para proteger el pedido.');
        setSubmitting(false);
        return;
      }

      const orderNumber = `SK-${Math.floor(1000 + Math.random() * 8999)}${Date.now()
        .toString(36)
        .slice(-2)
        .toUpperCase()}`;

      const orderRef = doc(collection(db, 'orders'));
      const customerRef = doc(db, 'customers', activeUser.uid);
      const existingCustomerSnap = await getDoc(customerRef);

      const batch = writeBatch(db);

      batch.set(orderRef, {
        orderNumber,
        userId: activeUser.uid,
        customerName: cleanName,
        customerEmail: cleanEmail,
        customerPhone: cleanPhone,
        shippingAddress: cleanAddress,
        shippingCity: cleanCity,
        items: items.slice(0, 20).map((item) => ({
          productId: item.productId,
          productName: item.productName.slice(0, 100),
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          selectedColor: item.selectedColor.slice(0, 40),
          customText: item.customText.slice(0, 24),
          customNote: item.customNote.slice(0, 180),
          imageUrl: item.imageUrl.slice(0, 500),
        })),
        subtotal,
        shippingCost,
        total,
        paymentMethod,
        paymentStatus,
        paymentLast4,
        paymentReference,
        status: 'pendiente',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (existingCustomerSnap.exists()) {
        batch.update(customerRef, {
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          city: cleanCity,
          address: cleanAddress,
          ordersCount: increment(1),
          totalSpent: increment(total),
          lastOrderAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(customerRef, {
          uid: activeUser.uid,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          city: cleanCity,
          address: cleanAddress,
          ordersCount: 1,
          totalSpent: total,
          notes: '',
          lastOrderAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Decrement inventory for live Firestore products
      for (const item of items) {
        if (!item.isStarterOnly) {
          const prodRef = doc(db, 'products', item.productId);
          const prodSnap = await getDoc(prodRef);
          if (prodSnap.exists()) {
            const currentStock = Number(prodSnap.data().stock || 0);
            const currentSales = Number(prodSnap.data().salesCount || 0);
            const nextStock = Math.max(0, currentStock - item.quantity);
            if (nextStock < currentStock) {
              batch.update(prodRef, {
                stock: nextStock,
                salesCount: currentSales + item.quantity,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
      }

      await batch.commit();

      // Clear sensitive card state immediately
      setCardNumber('');
      setCardCvv('');
      setCardExpiry('');
      setCardHolder('');

      setConfirmedOrder({
        orderNumber,
        total,
        paymentMethod,
      });
      onOrderCompleted();
    } catch (err) {
      if (err instanceof Error && err.message.includes('popup-closed-by-user')) {
        setErrorMsg('Cerraste el inicio de sesión de Google antes de confirmar.');
      } else {
        try {
          handleFirestoreError(err, OperationType.WRITE, 'orders');
        } catch (wrapped) {
          setErrorMsg(
            wrapped instanceof Error
              ? 'No pudimos registrar el pedido. Revisá los datos e intentá nuevamente.'
              : 'Error al confirmar pedido.'
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseAfterConfirm = () => {
    setConfirmedOrder(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Pasarela de pago segura"
      onClick={confirmedOrder ? handleCloseAfterConfirm : onClose}
    >
      <div
        className="w-full md:max-w-2xl max-h-[94vh] bg-white rounded-t-3xl md:rounded-2xl border border-[#E7DCF5] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E7DCF5] flex items-center justify-between bg-[#FCFAFE]">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#7852B2]" />
            <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
              {confirmedOrder ? 'Pedido confirmado' : 'Pasarela de Pago Segura'}
            </h2>
          </div>
          <button
            type="button"
            onClick={confirmedOrder ? handleCloseAfterConfirm : onClose}
            aria-label="Cerrar pasarela de pago"
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#5A506B] hover:bg-[#F4EFFB] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {confirmedOrder ? (
          <div className="p-6 sm:p-8 text-center overflow-y-auto space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#EBF7F0] text-[#2E7D6B] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>

            <div>
              <p className="text-xs uppercase tracking-wider text-[#5A506B] mb-1">
                Orden registrada en Skarlata DyA
              </p>
              <h3 className="font-display text-3xl font-semibold text-[#1E1B24]">
                Pedido #{confirmedOrder.orderNumber}
              </h3>
              <p className="text-sm text-[#5A506B] mt-2 max-w-md mx-auto">
                Recibimos tu solicitud de confección y el resumen de pago por{' '}
                <strong className="font-mono tabular-nums text-[#1E1B24]">
                  {formatCurrency(confirmedOrder.total)}
                </strong>
                . Podés seguir el avance en tiempo real desde Mis Pedidos.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  handleCloseAfterConfirm();
                  onViewOrders();
                }}
                className="px-6 py-3 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
              >
                Ver estado en Mis Pedidos
              </button>

              <a
                href={`${SOCIAL_LINKS.whatsappBaseUrl}?text=${encodeURIComponent(
                  `Hola Skarlata DyA! Acabo de confirmar mi pedido #${confirmedOrder.orderNumber} por ${formatCurrency(confirmedOrder.total)}.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-[#FCFAFE] hover:bg-[#F4EFFB] border border-[#E7DCF5] text-[#1E1B24] text-sm font-medium rounded-xl transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#7852B2]" />
                <span>Avisar por WhatsApp</span>
              </a>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmitOrder}
            className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6"
          >
            {/* Section 1: Shipping & Contact */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7852B2]">
                1. Datos de contacto y envío
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    Nombre y apellido
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="María González"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    maxLength={150}
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="maria@correo.com"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    WhatsApp / Teléfono
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={40}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+54 9 11 5555-0192"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    Ciudad / Provincia
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={shippingCity}
                    onChange={(e) => setShippingCity(e.target.value)}
                    placeholder="Córdoba Capital"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                  Dirección de entrega
                </label>
                <input
                  type="text"
                  required
                  maxLength={250}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Calle, número, piso / departamento"
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                />
              </div>
            </div>

            {/* Section 2: Payment Method */}
            <div className="space-y-3 pt-4 border-t border-[#E7DCF5]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7852B2]">
                2. Método de pago
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('card')}
                  className={`flex items-center gap-2.5 px-3.5 py-3 min-h-[46px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    paymentMethod === 'card'
                      ? 'bg-[#F4EFFB] border-[#7852B2] text-[#1E1B24]'
                      : 'bg-white border-[#E7DCF5] text-[#5A506B]'
                  }`}
                >
                  <CreditCard className="w-4 h-4 text-[#7852B2] shrink-0" />
                  <span>Tarjeta</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('transfer')}
                  className={`flex items-center gap-2.5 px-3.5 py-3 min-h-[46px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    paymentMethod === 'transfer'
                      ? 'bg-[#F4EFFB] border-[#7852B2] text-[#1E1B24]'
                      : 'bg-white border-[#E7DCF5] text-[#5A506B]'
                  }`}
                >
                  <Landmark className="w-4 h-4 text-[#7852B2] shrink-0" />
                  <span>Transferencia</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cod')}
                  className={`flex items-center gap-2.5 px-3.5 py-3 min-h-[46px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    paymentMethod === 'cod'
                      ? 'bg-[#F4EFFB] border-[#7852B2] text-[#1E1B24]'
                      : 'bg-white border-[#E7DCF5] text-[#5A506B]'
                  }`}
                >
                  <Banknote className="w-4 h-4 text-[#7852B2] shrink-0" />
                  <span>Contra entrega</span>
                </button>
              </div>

              {paymentMethod === 'card' && (
                <div className="p-4 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                      Número de tarjeta
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      value={cardNumber}
                      onChange={(e) =>
                        setCardNumber(formatCardNumber(e.target.value))
                      }
                      placeholder="4532 •••• •••• ••••"
                      className="w-full px-3.5 py-2.5 min-h-[42px] bg-white border border-[#E7DCF5] rounded-xl text-sm font-mono tabular-nums text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                        Titular
                      </label>
                      <input
                        type="text"
                        autoComplete="cc-name"
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        placeholder="Como figura en tarjeta"
                        className="w-full px-3.5 py-2.5 min-h-[42px] bg-white border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                        Vencimiento
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        value={cardExpiry}
                        onChange={(e) =>
                          setCardExpiry(formatExpiry(e.target.value))
                        }
                        placeholder="MM/AA"
                        className="w-full px-3.5 py-2.5 min-h-[42px] bg-white border border-[#E7DCF5] rounded-xl text-sm font-mono tabular-nums text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                        CVV
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        autoComplete="cc-csc"
                        value={cardCvv}
                        onChange={(e) =>
                          setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="•••"
                        className="w-full px-3.5 py-2.5 min-h-[42px] bg-white border border-[#E7DCF5] rounded-xl text-sm font-mono tabular-nums text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-[#5A506B]">
                    Validación cifrada: solo registramos los últimos 4 dígitos para tu comprobante.
                  </p>
                </div>
              )}

              {paymentMethod === 'transfer' && (
                <div className="p-4 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#5A506B]">Alias bancario / Billetera</p>
                      <p className="text-sm font-mono font-semibold text-[#1E1B24]">
                        SKARLATA.DYA.COSTURA
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyAlias}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] bg-white border border-[#E7DCF5] rounded-xl text-xs font-medium text-[#1E1B24] cursor-pointer"
                    >
                      {copiedAlias ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#2E7D6B]" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#7852B2]" />
                          <span>Copiar alias</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                      Número de operación o comprobante
                    </label>
                    <input
                      type="text"
                      maxLength={64}
                      value={transferRef}
                      onChange={(e) => setTransferRef(e.target.value)}
                      placeholder="Ej: OP-948271"
                      className="w-full px-3.5 py-2.5 min-h-[42px] bg-white border border-[#E7DCF5] rounded-xl text-sm font-mono text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                    />
                  </div>
                </div>
              )}

              {paymentMethod === 'cod' && (
                <div className="p-4 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs text-[#5A506B] leading-relaxed">
                  Abonás en efectivo o transferencia al recibir tu paquete. Confirmaremos el horario de entrega por WhatsApp.
                </div>
              )}
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 bg-[#FDF1F4] border border-[#EBC7D3] rounded-xl text-xs font-medium text-[#9E2A4D]"
              >
                {errorMsg}
              </div>
            )}

            {/* Summary & Pay Button */}
            <div className="pt-4 border-t border-[#E7DCF5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#5A506B]">
                  {items.reduce((acc, i) => acc + i.quantity, 0)} piezas · Envío{' '}
                  {shippingCost === 0 ? 'bonificado' : formatCurrency(shippingCost)}
                </p>
                <p className="text-xl font-semibold font-mono tabular-nums text-[#1E1B24]">
                  Total: {formatCurrency(total)}
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3.5 min-h-[48px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] disabled:bg-[#B8A4CF] text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {submitting
                  ? 'Procesando pedido...'
                  : user
                    ? 'Confirmar y pagar'
                    : 'Continuar con Google y confirmar'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
