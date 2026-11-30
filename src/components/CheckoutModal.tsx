import { useEffect, useState } from 'react';
import {
  X,
  Lock,
  CreditCard,
  Landmark,
  Banknote,
  Wallet,
  CheckCircle2,
  Copy,
  Check,
  MessageCircle,
  ExternalLink,
  RefreshCw,
  Upload,
  Trash2,
  Search,
  UserCheck,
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
import {
  CartItem,
  EnabledPaymentMethods,
  MercadoPagoStatus,
  PaymentMethod,
} from '../types';
import { formatCurrency, buildWhatsAppUrl } from '../data/starterCatalog';
import {
  compressReceiptImageFile,
  deriveGuestAccessKey,
  saveGuestOrderCredential,
  sha256Hex,
} from '../utils/orderActions';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  user: User | null;
  shippingCost: number;
  freeShippingThreshold: number;
  enabledPaymentMethods: EnabledPaymentMethods;
  bankTransferAlias: string;
  bankTransferCbu: string;
  bankTransferHolder: string;
  whatsappNumber: string;
  brandName: string;
  onOrderCompleted: () => void;
  onViewOrders: () => void;
  onLookupOrder?: (orderCode: string) => void;
}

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

function generateOrderNumber(): string {
  const randomDigits = Math.floor(1000 + Math.random() * 8999);
  const randomTail = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SK-${randomDigits}${randomTail}`;
}

export function CheckoutModal({
  isOpen,
  onClose,
  items,
  user,
  shippingCost: configuredShippingCost,
  freeShippingThreshold,
  enabledPaymentMethods,
  bankTransferAlias,
  bankTransferCbu,
  bankTransferHolder,
  whatsappNumber,
  brandName,
  onOrderCompleted,
  onViewOrders,
  onLookupOrder,
}: CheckoutModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');

  const enabledMethods = (
    ['mercadopago', 'card', 'transfer', 'cod'] as PaymentMethod[]
  ).filter((method) => enabledPaymentMethods?.[method] !== false);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    enabledMethods[0] || 'mercadopago'
  );
  const [mpStatus, setMpStatus] = useState<MercadoPagoStatus | null>(null);
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [transferReceiptUrl, setTransferReceiptUrl] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [copiedField, setCopiedField] = useState<'alias' | 'cbu' | 'code' | null>(
    null
  );

  const [submitting, setSubmitting] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingMpOrder, setPendingMpOrder] = useState<{
    orderId: string;
    orderNumber: string;
    total: number;
    initPoint: string;
    checking: boolean;
    statusMessage: string;
    guestAccessKey?: string;
    isGuest?: boolean;
  } | null>(null);

  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderNumber: string;
    total: number;
    paymentMethod: PaymentMethod;
    isGuest: boolean;
  } | null>(null);

  // Reset form fields whenever the authenticated user changes so no prior user's data leaks
  useEffect(() => {
    setCustomerName('');
    setCustomerEmail('');
    setCustomerPhone('');
    setShippingCity('');
    setShippingAddress('');
    setCardNumber('');
    setCardExpiry('');
    setCardCvv('');
    setCardHolder('');
    setTransferRef('');
    setTransferReceiptUrl('');
    setErrorMsg('');
  }, [user?.uid]);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg('');
      return;
    }

    fetch('/api/mercadopago/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: MercadoPagoStatus | null) => {
        if (data) {
          setMpStatus(data);
        }
      })
      .catch(() => {
        // Non-fatal if offline
      });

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

  // Keep selected payment method synced with admin-enabled payment methods
  useEffect(() => {
    if (
      enabledMethods.length > 0 &&
      !enabledMethods.includes(paymentMethod)
    ) {
      setPaymentMethod(enabledMethods[0]);
    }
  }, [enabledPaymentMethods, paymentMethod]);

  const verifyMercadoPagoPayment = async (
    orderId: string,
    orderNumber: string,
    total: number,
    paymentId = '',
    guestAccessKey = '',
    isGuest = false
  ) => {
    const activeUser = user;
    if (!activeUser && !guestAccessKey) return;

    setPendingMpOrder((prev) =>
      prev
        ? {
            ...prev,
            checking: true,
            statusMessage: 'Verificando acreditación con Mercado Pago...',
          }
        : null
    );
    try {
      const headers: Record<string, string> = {};
      if (activeUser) {
        const idToken = await activeUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      } else if (guestAccessKey) {
        headers['X-Guest-Key'] = guestAccessKey;
      }

      const params = new URLSearchParams({
        orderId,
        paymentId,
        orderNumber,
      });
      const resp = await fetch(
        `/api/mercadopago/check-payment?${params.toString()}`,
        { headers }
      );
      if (!resp.ok) {
        throw new Error('No se pudo consultar el estado del pago');
      }
      const result = (await resp.json()) as {
        approved: boolean;
        status: string;
        paymentId: string;
        receiptUrl?: string;
        paymentMethodType?: string;
      };

      if (result.approved) {
        const finalMpId = String(result.paymentId || paymentId || '').slice(
          0,
          64
        );
        const safeReceiptUrl =
          typeof result.receiptUrl === 'string' &&
          result.receiptUrl.startsWith('https://')
            ? result.receiptUrl.slice(0, 500)
            : '';
        const safeMethodType =
          typeof result.paymentMethodType === 'string'
            ? result.paymentMethodType.slice(0, 60)
            : '';
        const paymentReference = `MP-${finalMpId || 'OK'}`.slice(0, 64);

        const batch = writeBatch(db);
        batch.update(doc(db, 'orders', orderId), {
          paymentStatus: 'paid',
          paymentReference,
          mpPaymentId: finalMpId,
          mpReceiptUrl: safeReceiptUrl,
          mpPaymentMethodType: safeMethodType,
          updatedAt: serverTimestamp(),
        });

        const trackingRef = doc(db, 'order_tracking', orderNumber);
        const trackingSnap = await getDoc(trackingRef);
        if (trackingSnap.exists()) {
          batch.update(trackingRef, {
            paymentStatus: 'paid',
            paymentReference,
            mpPaymentId: finalMpId,
            mpReceiptUrl: safeReceiptUrl,
            mpPaymentMethodType: safeMethodType,
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();

        setPendingMpOrder(null);
        setConfirmedOrder({
          orderNumber,
          total,
          paymentMethod: 'mercadopago',
          isGuest,
        });
        onOrderCompleted();
      } else {
        setPendingMpOrder((prev) =>
          prev
            ? {
                ...prev,
                checking: false,
                statusMessage:
                  result.status === 'rejected'
                    ? 'El pago fue rechazado. Podés intentar nuevamente desde el botón de Mercado Pago.'
                    : 'El pago aún figura pendiente en Mercado Pago. Si ya lo completaste, tocá "Verificar pago" en unos segundos.',
              }
            : null
        );
      }
    } catch {
      setPendingMpOrder((prev) =>
        prev
          ? {
              ...prev,
              checking: false,
              statusMessage:
                'No pudimos verificar ahora. Podés volver a consultar con tu código de operación en "Consultar pedido".',
            }
          : null
      );
    }
  };

  useEffect(() => {
    if (!pendingMpOrder) return;

    const onMessage = (ev: MessageEvent) => {
      if (
        ev.data &&
        ev.data.type === 'MP_PAYMENT_RESULT' &&
        ev.data.orderId === pendingMpOrder.orderId
      ) {
        verifyMercadoPagoPayment(
          pendingMpOrder.orderId,
          pendingMpOrder.orderNumber,
          pendingMpOrder.total,
          typeof ev.data.paymentId === 'string' ? ev.data.paymentId : '',
          pendingMpOrder.guestAccessKey || '',
          Boolean(pendingMpOrder.isGuest)
        );
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [pendingMpOrder, user]);

  if (!isOpen) return null;

  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const qualifiesFree =
    subtotal === 0 ||
    configuredShippingCost <= 0 ||
    (freeShippingThreshold > 0 && subtotal >= freeShippingThreshold);
  const shippingCost = qualifiesFree ? 0 : configuredShippingCost;
  const total = subtotal + shippingCost;

  const handleCopyText = async (
    text: string,
    field: 'alias' | 'cbu' | 'code'
  ) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard failures
    }
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(null), 2000);
  };

  const handleTransferReceiptUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Subí una imagen JPG, PNG o WebP de tu comprobante.');
      return;
    }
    setUploadingReceipt(true);
    try {
      const dataUrl = await compressReceiptImageFile(file);
      setTransferReceiptUrl(dataUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No pudimos procesar la imagen del comprobante.'
      );
    } finally {
      setUploadingReceipt(false);
      e.target.value = '';
    }
  };

  const handleOptionalGoogleSignIn = async () => {
    setSigningInGoogle(true);
    setErrorMsg('');
    try {
      await signInWithGoogle();
    } catch (err) {
      if (!(err instanceof Error && err.message.includes('popup-closed-by-user'))) {
        setErrorMsg('No se pudo conectar con Google. Podés comprar sin registrarte igualmente.');
      }
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (items.length === 0) {
      setErrorMsg('Tu bolsa está vacía.');
      return;
    }

    if (enabledMethods.length === 0) {
      setErrorMsg(
        'Por el momento no hay métodos de pago habilitados en la tienda.'
      );
      return;
    }

    if (enabledPaymentMethods?.[paymentMethod] === false) {
      setErrorMsg(
        'El método de pago elegido fue bloqueado por la tienda. Seleccioná otro disponible.'
      );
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
      !cleanEmail.includes('@') ||
      cleanPhone.length < 5
    ) {
      setErrorMsg(
        'Por favor completá tu nombre, email y número de WhatsApp/teléfono.'
      );
      return;
    }

    if (paymentMethod === 'mercadopago' && !mpStatus?.connected) {
      setErrorMsg(
        'La tienda todavía no vinculó su cuenta de Mercado Pago. Elegí otro medio de pago o avisá al administrador.'
      );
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
      if (
        cardCvv.replace(/\D/g, '').length < 3 ||
        cardHolder.trim().length < 3
      ) {
        setErrorMsg('Completá el nombre del titular y código de seguridad.');
        return;
      }
      paymentLast4 = digits.slice(-4);
      paymentReference = `TX-${Date.now().toString(36).toUpperCase()}`;
      paymentStatus = 'paid';
    } else if (paymentMethod === 'transfer') {
      if (transferRef.trim().length < 3 && !transferReceiptUrl) {
        setErrorMsg(
          'Ingresá el número de operación o adjuntá la imagen del comprobante de transferencia.'
        );
        return;
      }
      paymentLast4 = '';
      paymentReference =
        transferRef.trim().length >= 3
          ? transferRef.trim().slice(0, 64)
          : `COMP-${Date.now().toString(36).toUpperCase()}`;
      paymentStatus = 'pending';
    } else if (paymentMethod === 'mercadopago') {
      paymentLast4 = '';
      paymentReference = 'MP-PENDIENTE';
      paymentStatus = 'pending';
    } else {
      paymentLast4 = '';
      paymentReference = `COD-${Date.now().toString(36).toUpperCase()}`;
      paymentStatus = 'pending';
    }

    setSubmitting(true);

    try {
      const isSignedInVerified = Boolean(user && user.emailVerified);
      const isGuest = !isSignedInVerified;
      const orderNumber = generateOrderNumber();

      const effectiveUid = isSignedInVerified
        ? user!.uid
        : `guest_${Date.now().toString(36)}_${Math.random()
            .toString(36)
            .slice(2, 8)}`;

      let guestAccessKey = '';
      let guestVerifyHash = '';
      if (isGuest) {
        guestAccessKey = await deriveGuestAccessKey(orderNumber, cleanEmail);
        guestVerifyHash = await sha256Hex(guestAccessKey);
      }

      const orderRef = doc(collection(db, 'orders'));
      const trackingRef = doc(db, 'order_tracking', orderNumber);
      const batch = writeBatch(db);

      const sanitizedItems = items.slice(0, 20).map((item) => ({
        productId: item.productId,
        productName: item.productName.slice(0, 100),
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        selectedColor: item.selectedColor.slice(0, 40),
        customText: item.customText.slice(0, 24),
        customNote: item.customNote.slice(0, 180),
        imageUrl:
          items.length > 6 && item.imageUrl.startsWith('data:')
            ? ''
            : item.imageUrl.slice(0, 80000),
      }));

      batch.set(orderRef, {
        orderNumber,
        userId: effectiveUid,
        customerName: cleanName,
        customerEmail: cleanEmail,
        customerPhone: cleanPhone,
        shippingAddress: cleanAddress,
        shippingCity: cleanCity,
        isGuest,
        ...(isGuest ? { guestAccessKey } : {}),
        items: sanitizedItems,
        subtotal,
        shippingCost,
        total,
        paymentMethod,
        paymentStatus,
        paymentLast4,
        paymentReference,
        ...(paymentMethod === 'transfer' && transferReceiptUrl
          ? { transferReceiptUrl: transferReceiptUrl.slice(0, 350000) }
          : {}),
        status: 'pendiente',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const firstName = cleanName.split(/\s+/)[0]?.slice(0, 50) || 'Cliente';
      batch.set(trackingRef, {
        orderId: orderRef.id,
        orderNumber,
        userId: effectiveUid,
        isGuest,
        ...(isGuest ? { guestVerifyHash } : {}),
        customerFirstName: firstName,
        items: sanitizedItems,
        subtotal,
        shippingCost,
        total,
        paymentMethod,
        paymentStatus,
        paymentLast4,
        paymentReference,
        hasTransferReceipt: Boolean(
          paymentMethod === 'transfer' && transferReceiptUrl
        ),
        status: 'pendiente',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (isSignedInVerified && user) {
        const customerRef = doc(db, 'customers', user.uid);
        const existingCustomerSnap = await getDoc(customerRef);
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
            uid: user.uid,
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
      }

      // Decrement inventory for live Firestore products
      for (const item of items) {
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

      await batch.commit();

      if (isGuest) {
        saveGuestOrderCredential({
          orderId: orderRef.id,
          orderNumber,
          guestAccessKey,
          customerEmail: cleanEmail,
          createdAtIso: new Date().toISOString(),
        });
      }

      if (paymentMethod === 'mercadopago') {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (isSignedInVerified && user) {
          const idToken = await user.getIdToken();
          headers.Authorization = `Bearer ${idToken}`;
        } else if (guestAccessKey) {
          headers['X-Guest-Key'] = guestAccessKey;
        }

        const prefResp = await fetch('/api/mercadopago/create-preference', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            orderId: orderRef.id,
            orderNumber,
            guestAccessKey,
            items: items.map((i) => ({
              title: i.productName,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
            })),
            shippingCost,
            payer: {
              name: cleanName,
              email: cleanEmail,
            },
          }),
        });

        const prefData = (await prefResp.json()) as {
          initPoint?: string;
          error?: string;
        };

        if (!prefResp.ok || !prefData.initPoint) {
          setErrorMsg(
            prefData.error ||
              `El pedido #${orderNumber} se creó, pero no pudimos iniciar Mercado Pago. Podés consultarlo con ese código.`
          );
          onOrderCompleted();
          setSubmitting(false);
          return;
        }

        const popup = window.open(
          prefData.initPoint,
          'mp_checkout',
          'width=640,height=760'
        );

        setPendingMpOrder({
          orderId: orderRef.id,
          orderNumber,
          total,
          initPoint: prefData.initPoint,
          checking: false,
          guestAccessKey,
          isGuest,
          statusMessage: popup
            ? 'Completá el pago en la ventana emergente de Mercado Pago. Al finalizar volverás automáticamente aquí.'
            : 'Tu navegador bloqueó la ventana emergente. Tocá "Abrir Mercado Pago" debajo para pagar.',
        });
        setSubmitting(false);
        return;
      }

      setCardNumber('');
      setCardCvv('');
      setCardExpiry('');
      setCardHolder('');
      setTransferRef('');
      setTransferReceiptUrl('');

      setConfirmedOrder({
        orderNumber,
        total,
        paymentMethod,
        isGuest,
      });
      onOrderCompleted();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'orders');
      } catch (wrapped) {
        setErrorMsg(
          wrapped instanceof Error
            ? 'No pudimos registrar el pedido. Revisá los datos e intentá nuevamente.'
            : 'Error al confirmar pedido.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseAfterConfirm = () => {
    setConfirmedOrder(null);
    setPendingMpOrder(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Pasarela de pago segura"
      onClick={
        confirmedOrder || pendingMpOrder ? handleCloseAfterConfirm : onClose
      }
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
              {confirmedOrder
                ? 'Pedido confirmado'
                : pendingMpOrder
                  ? 'Pago con Mercado Pago'
                  : 'Finalizar Compra'}
            </h2>
          </div>
          <button
            type="button"
            onClick={
              confirmedOrder || pendingMpOrder ? handleCloseAfterConfirm : onClose
            }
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
                Orden registrada en {brandName}
              </p>
              <h3 className="font-display text-3xl font-semibold text-[#1E1B24]">
                Pedido #{confirmedOrder.orderNumber}
              </h3>

              {/* Prominent Operation Code Box for Tracking */}
              <div className="mt-4 mx-auto max-w-sm p-3.5 bg-[#FCFAFE] border border-[#E7DCF5] rounded-2xl space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#7852B2]">
                  Tu código de operación para consultar el pedido
                </p>
                <div className="flex items-center justify-center gap-2">
                  <span className="font-mono text-lg font-bold tracking-wider text-[#1E1B24]">
                    {confirmedOrder.orderNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(confirmedOrder.orderNumber, 'code')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E7DCF5] rounded-lg text-[11px] font-medium text-[#1E1B24] cursor-pointer"
                  >
                    {copiedField === 'code' ? (
                      <>
                        <Check className="w-3 h-3 text-[#2E7D6B]" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-[#7852B2]" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#5A506B]">
                  Guardá este código para ver el estado en tiempo real o gestionar una cancelación/devolución desde &ldquo;Consultar pedido&rdquo;.
                </p>
              </div>

              <p className="text-sm text-[#5A506B] mt-3 max-w-md mx-auto">
                {confirmedOrder.paymentMethod === 'transfer' ? (
                  <>
                    Recibimos tu comprobante de transferencia por{' '}
                    <strong className="font-mono tabular-nums text-[#1E1B24]">
                      {formatCurrency(confirmedOrder.total)}
                    </strong>
                    . El administrador verificará la acreditación para confirmar el pago y avanzar con tu envío.
                  </>
                ) : (
                  <>
                    Recibimos tu solicitud por{' '}
                    <strong className="font-mono tabular-nums text-[#1E1B24]">
                      {formatCurrency(confirmedOrder.total)}
                    </strong>
                    . Podés seguir el avance con tu código de operación sin necesidad de registrarte.
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3 pt-2">
              {onLookupOrder ? (
                <button
                  type="button"
                  onClick={() => {
                    const code = confirmedOrder.orderNumber;
                    handleCloseAfterConfirm();
                    onLookupOrder(code);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Consultar estado del pedido</span>
                </button>
              ) : (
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
              )}

              <a
                href={buildWhatsAppUrl(
                  whatsappNumber,
                  `Hola ${brandName}! Acabo de confirmar mi pedido #${confirmedOrder.orderNumber} por ${formatCurrency(confirmedOrder.total)}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-[#FCFAFE] hover:bg-[#F4EFFB] border border-[#E7DCF5] text-[#1E1B24] text-sm font-medium rounded-xl transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#7852B2]" />
                <span>Avisar por WhatsApp</span>
              </a>
            </div>
          </div>
        ) : pendingMpOrder ? (
          <div className="p-6 sm:p-8 text-center overflow-y-auto space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#E8F4FD] text-[#009EE3] flex items-center justify-center mx-auto">
              <Wallet className="w-7 h-7" />
            </div>

            <div>
              <p className="text-xs uppercase tracking-wider text-[#5A506B] mb-1">
                Código de operación #{pendingMpOrder.orderNumber}
              </p>
              <h3 className="font-display text-3xl font-semibold text-[#1E1B24]">
                Total: {formatCurrency(pendingMpOrder.total)}
              </h3>
              <p className="text-sm text-[#5A506B] mt-2 max-w-md mx-auto leading-relaxed">
                {pendingMpOrder.statusMessage}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <a
                href={pendingMpOrder.initPoint}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-[#009EE3] hover:bg-[#0086C3] text-white text-sm font-medium rounded-xl transition-colors"
              >
                <span>Abrir Mercado Pago</span>
                <ExternalLink className="w-4 h-4" />
              </a>

              <button
                type="button"
                disabled={pendingMpOrder.checking}
                onClick={() =>
                  verifyMercadoPagoPayment(
                    pendingMpOrder.orderId,
                    pendingMpOrder.orderNumber,
                    pendingMpOrder.total,
                    '',
                    pendingMpOrder.guestAccessKey || '',
                    Boolean(pendingMpOrder.isGuest)
                  )
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${
                    pendingMpOrder.checking ? 'animate-spin' : ''
                  }`}
                />
                <span>
                  {pendingMpOrder.checking ? 'Verificando...' : 'Verificar pago'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const code = pendingMpOrder.orderNumber;
                  onOrderCompleted();
                  handleCloseAfterConfirm();
                  if (onLookupOrder) {
                    onLookupOrder(code);
                  } else {
                    onViewOrders();
                  }
                }}
                className="px-4 py-3 min-h-[46px] bg-[#FCFAFE] border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-xl cursor-pointer"
              >
                Consultar pedido
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmitOrder}
            className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6"
          >
            {/* Express guest purchase banner */}
            {!user && (
              <div className="p-3.5 bg-[#F4EFFB] border border-[#E7DCF5] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <UserCheck className="w-4 h-4 text-[#7852B2] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#1E1B24]">
                      Comprá sin registrarte (solo datos de contacto)
                    </p>
                    <p className="text-[#5A506B]">
                      Al confirmar te damos un código de operación para seguir tu pedido al instante.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={signingInGoogle}
                  onClick={handleOptionalGoogleSignIn}
                  className="px-3 py-1.5 bg-white border border-[#E7DCF5] hover:border-[#7852B2] text-[11px] font-medium text-[#5A506B] rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                >
                  {signingInGoogle ? 'Conectando...' : 'O ingresar con Google'}
                </button>
              </div>
            )}

            {/* Section 1: Contact Data (+ optional shipping) */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7852B2]">
                1. Datos de contacto
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    Nombre y apellido *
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
                    Email de contacto *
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
                    WhatsApp / Teléfono *
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={40}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="11 5555-0192"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    Localidad / Provincia (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={shippingCity}
                    onChange={(e) => setShippingCity(e.target.value)}
                    placeholder="Córdoba Capital / Retiro en taller"
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                  Dirección de envío (opcional — coordinable por WhatsApp)
                </label>
                <input
                  type="text"
                  maxLength={250}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Calle, altura o sucursal (podés dejarlo vacío si coordinás luego)"
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                />
              </div>
            </div>

            {/* Section 2: Payment Method */}
            <div className="space-y-3 pt-4 border-t border-[#E7DCF5]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7852B2]">
                2. Método de pago
              </h3>

              {enabledMethods.length === 0 ? (
                <div className="p-4 bg-[#FDF1F4] border border-[#EBC7D3] rounded-xl text-xs font-medium text-[#9E2A4D]">
                  La tienda bloqueó temporalmente los métodos de pago en línea. Consultá por WhatsApp para coordinar tu pedido.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {enabledMethods.includes('mercadopago') && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('mercadopago')}
                      className={`flex items-center gap-2 px-3 py-3 min-h-[46px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        paymentMethod === 'mercadopago'
                          ? 'bg-[#E8F4FD] border-[#009EE3] text-[#1E1B24]'
                          : 'bg-white border-[#E7DCF5] text-[#5A506B]'
                      }`}
                    >
                      <Wallet className="w-4 h-4 text-[#009EE3] shrink-0" />
                      <span>Mercado Pago</span>
                    </button>
                  )}
                  {enabledMethods.includes('card') && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('card')}
                      className={`flex items-center gap-2 px-3 py-3 min-h-[46px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        paymentMethod === 'card'
                          ? 'bg-[#F4EFFB] border-[#7852B2] text-[#1E1B24]'
                          : 'bg-white border-[#E7DCF5] text-[#5A506B]'
                      }`}
                    >
                      <CreditCard className="w-4 h-4 text-[#7852B2] shrink-0" />
                      <span>Tarjeta</span>
                    </button>
                  )}
                  {enabledMethods.includes('transfer') && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('transfer')}
                      className={`flex items-center gap-2 px-3 py-3 min-h-[46px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        paymentMethod === 'transfer'
                          ? 'bg-[#F4EFFB] border-[#7852B2] text-[#1E1B24]'
                          : 'bg-white border-[#E7DCF5] text-[#5A506B]'
                      }`}
                    >
                      <Landmark className="w-4 h-4 text-[#7852B2] shrink-0" />
                      <span>Transferencia</span>
                    </button>
                  )}
                  {enabledMethods.includes('cod') && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cod')}
                      className={`flex items-center gap-2 px-3 py-3 min-h-[46px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        paymentMethod === 'cod'
                          ? 'bg-[#F4EFFB] border-[#7852B2] text-[#1E1B24]'
                          : 'bg-white border-[#E7DCF5] text-[#5A506B]'
                      }`}
                    >
                      <Banknote className="w-4 h-4 text-[#7852B2] shrink-0" />
                      <span>Contra entrega</span>
                    </button>
                  )}
                </div>
              )}

              {enabledMethods.includes('mercadopago') &&
                paymentMethod === 'mercadopago' && (
                  <div className="p-4 bg-[#F4FAFE] border border-[#CBE6F7] rounded-xl space-y-1.5 text-xs">
                    {mpStatus?.connected ? (
                      <>
                        <p className="font-semibold text-[#1E1B24]">
                          Cobro automatizado conectado (
                          {mpStatus.nickname || 'Mercado Pago'})
                        </p>
                        <p className="text-[#5A506B] leading-relaxed">
                          Al confirmar, te abrimos Checkout Pro de Mercado Pago para abonar con saldo en cuenta, tarjeta o débito. Si cancelás el pedido pendiente, la devolución por Mercado Pago es automática.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold text-[#9A5B13]">
                          Mercado Pago pendiente de vinculación por la tienda
                        </p>
                        <p className="text-[#5A506B] leading-relaxed">
                          El administrador todavía no conectó la cuenta por OAuth. Podés elegir otro método habilitado para finalizar tu compra ahora.
                        </p>
                      </>
                    )}
                  </div>
                )}

              {enabledMethods.includes('card') && paymentMethod === 'card' && (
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

              {enabledMethods.includes('transfer') &&
                paymentMethod === 'transfer' && (
                  <div className="p-4 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl space-y-3.5">
                    {bankTransferHolder && (
                      <p className="text-xs text-[#5A506B]">
                        Titular:{' '}
                        <strong className="text-[#1E1B24]">
                          {bankTransferHolder}
                        </strong>
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-[#5A506B]">
                          Alias bancario / Billetera
                        </p>
                        <p className="text-sm font-mono font-semibold text-[#1E1B24] truncate">
                          {bankTransferAlias || 'SKARLATA.DYA.COSTURA'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            bankTransferAlias || 'SKARLATA.DYA.COSTURA',
                            'alias'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] bg-white border border-[#E7DCF5] rounded-xl text-xs font-medium text-[#1E1B24] shrink-0 cursor-pointer"
                      >
                        {copiedField === 'alias' ? (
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

                    {bankTransferCbu && (
                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#EAE1F4]">
                        <div className="min-w-0">
                          <p className="text-xs text-[#5A506B]">CBU / CVU</p>
                          <p className="text-xs sm:text-sm font-mono font-semibold text-[#1E1B24] break-all">
                            {bankTransferCbu}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyText(bankTransferCbu, 'cbu')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] bg-white border border-[#E7DCF5] rounded-xl text-xs font-medium text-[#1E1B24] shrink-0 cursor-pointer"
                        >
                          {copiedField === 'cbu' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#2E7D6B]" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-[#7852B2]" />
                              <span>Copiar CBU</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                        Número de operación o referencia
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

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#1E1B24]">
                        Adjuntar comprobante de transferencia (foto o captura)
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] bg-white hover:bg-[#F4EFFB] border border-[#E7DCF5] rounded-xl text-xs font-medium text-[#1E1B24] cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[#7852B2]" />
                          <span>
                            {uploadingReceipt
                              ? 'Cargando comprobante...'
                              : transferReceiptUrl
                                ? 'Cambiar comprobante'
                                : 'Subir comprobante'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleTransferReceiptUpload}
                            disabled={uploadingReceipt}
                            className="sr-only"
                          />
                        </label>

                        {transferReceiptUrl && (
                          <div className="flex items-center gap-2 bg-white border border-[#E7DCF5] rounded-xl p-1.5 pr-2.5">
                            <img
                              src={transferReceiptUrl}
                              alt="Vista previa del comprobante"
                              className="w-10 h-10 rounded-lg object-cover border border-[#E7DCF5]"
                            />
                            <span className="text-[11px] font-medium text-[#2E7D6B]">
                              Comprobante adjunto
                            </span>
                            <button
                              type="button"
                              onClick={() => setTransferReceiptUrl('')}
                              aria-label="Quitar comprobante"
                              className="p-1 text-[#9E2A4D] hover:bg-[#FDF1F4] rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-[#5A506B]">
                        Al enviar el comprobante, el administrador confirmará el pago recibido para habilitar el envío.
                      </p>
                    </div>
                  </div>
                )}

              {enabledMethods.includes('cod') && paymentMethod === 'cod' && (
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
                  {shippingCost === 0
                    ? 'bonificado'
                    : formatCurrency(shippingCost)}
                </p>
                <p className="text-xl font-semibold font-mono tabular-nums text-[#1E1B24]">
                  Total: {formatCurrency(total)}
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting || enabledMethods.length === 0}
                className="px-6 py-3.5 min-h-[48px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] disabled:bg-[#B8A4CF] text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {submitting
                  ? 'Procesando pedido...'
                  : paymentMethod === 'mercadopago'
                    ? 'Pagar con Mercado Pago'
                    : 'Confirmar pedido'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
