import { useEffect, useState } from 'react';
import {
  X,
  Lock,
  Wallet,
  Landmark,
  CheckCircle2,
  Copy,
  Check,
  Upload,
  Trash2,
  ExternalLink,
  RefreshCw,
  MessageCircle,
  PlayCircle,
  Crown,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../firebase';
import {
  EnabledPaymentMethods,
  MercadoPagoStatus,
  Workshop,
} from '../types';
import { buildWhatsAppUrl, formatCurrency } from '../data/starterCatalog';
import { compressReceiptImageFile } from '../utils/orderActions';

export type WorkshopCheckoutTarget =
  | {
      kind: 'membership';
      title: string;
      amount: number;
      durationDays: number;
    }
  | {
      kind: 'single';
      workshop: Workshop;
    };

interface WorkshopCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: WorkshopCheckoutTarget | null;
  user: User | null;
  enabledPaymentMethods: EnabledPaymentMethods;
  bankTransferAlias: string;
  bankTransferCbu: string;
  bankTransferHolder: string;
  whatsappNumber: string;
  onUnlocked?: (kind: 'single' | 'membership', workshopId?: string) => void;
}

export function WorkshopCheckoutModal({
  isOpen,
  onClose,
  target,
  user,
  enabledPaymentMethods,
  bankTransferAlias,
  bankTransferCbu,
  bankTransferHolder,
  whatsappNumber,
  onUnlocked,
}: WorkshopCheckoutModalProps) {
  const mpEnabled = enabledPaymentMethods?.mercadopago !== false;
  const transferEnabled = enabledPaymentMethods?.transfer !== false;

  const [paymentMethod, setPaymentMethod] = useState<'mercadopago' | 'transfer'>(
    mpEnabled ? 'mercadopago' : 'transfer'
  );
  const [mpStatus, setMpStatus] = useState<MercadoPagoStatus | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [transferReceiptUrl, setTransferReceiptUrl] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [copiedField, setCopiedField] = useState<'alias' | 'cbu' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [pendingMpOrder, setPendingMpOrder] = useState<{
    orderId: string;
    orderNumber: string;
    initPoint: string;
    checking: boolean;
    statusMessage: string;
  } | null>(null);

  const [completedState, setCompletedState] = useState<{
    kind: 'single' | 'membership';
    paymentMethod: 'mercadopago' | 'transfer';
    orderNumber: string;
    title: string;
    amount: number;
    workshopId?: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg('');
      setPendingMpOrder(null);
      setCompletedState(null);
      return;
    }

    fetch('/api/mercadopago/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MercadoPagoStatus | null) => {
        if (d) setMpStatus(d);
      })
      .catch(() => {});

    if (user) {
      setCustomerName((prev) => prev || user.displayName || '');
      setCustomerEmail((prev) => prev || user.email || '');
    }
  }, [isOpen, user]);

  useEffect(() => {
    if (paymentMethod === 'mercadopago' && !mpEnabled && transferEnabled) {
      setPaymentMethod('transfer');
    } else if (paymentMethod === 'transfer' && !transferEnabled && mpEnabled) {
      setPaymentMethod('mercadopago');
    }
  }, [mpEnabled, transferEnabled, paymentMethod]);

  const verifyWorkshopMpPayment = async (
    orderId: string,
    orderNumber: string,
    paymentId = ''
  ) => {
    if (!user || !target) return;
    setPendingMpOrder((prev) =>
      prev
        ? {
            ...prev,
            checking: true,
            statusMessage: 'Verificando acreditación en Mercado Pago...',
          }
        : null
    );
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch(
        `/api/mercadopago/check-payment?orderId=${encodeURIComponent(
          orderId
        )}&paymentId=${encodeURIComponent(paymentId)}`,
        {
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );
      if (!resp.ok) {
        throw new Error('No se pudo consultar el pago en Mercado Pago.');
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
        const batch = writeBatch(db);
        const orderRef = doc(db, 'workshop_orders', orderId);
        batch.update(orderRef, {
          paymentStatus: 'paid',
          status: 'habilitado',
          paymentReference: `MP-${finalMpId || 'OK'}`.slice(0, 64),
          mpPaymentId: finalMpId,
          mpReceiptUrl:
            typeof result.receiptUrl === 'string' &&
            result.receiptUrl.startsWith('https://')
              ? result.receiptUrl.slice(0, 500)
              : '',
          mpPaymentMethodType:
            typeof result.paymentMethodType === 'string'
              ? result.paymentMethodType.slice(0, 60)
              : '',
          updatedAt: serverTimestamp(),
        });

        const safeName = (
          customerName.trim() ||
          user.displayName ||
          'Alumna'
        ).slice(0, 100);
        const safeEmail = (
          customerEmail.trim() ||
          user.email ||
          ''
        ).slice(0, 150);

        if (target.kind === 'single') {
          const enrollId = `${user.uid}__${target.workshop.id}`;
          batch.set(doc(db, 'workshop_enrollments', enrollId), {
            userId: user.uid,
            userEmail: safeEmail,
            userName: safeName,
            workshopId: target.workshop.id,
            workshopTitle: target.workshop.title.slice(0, 120),
            workshopOrderId: orderId,
            source: 'mercadopago',
            mpPaymentId: finalMpId,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const expiresDate = new Date(
            Date.now() + target.durationDays * 24 * 60 * 60 * 1000
          );
          batch.set(doc(db, 'workshop_memberships', user.uid), {
            userId: user.uid,
            userEmail: safeEmail,
            userName: safeName,
            workshopOrderId: orderId,
            source: 'mercadopago',
            mpPaymentId: finalMpId,
            status: 'active',
            durationDays: target.durationDays,
            expiresAt: Timestamp.fromDate(expiresDate),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
        setPendingMpOrder(null);
        setCompletedState({
          kind: target.kind,
          paymentMethod: 'mercadopago',
          orderNumber,
          title:
            target.kind === 'single' ? target.workshop.title : target.title,
          amount:
            target.kind === 'single' ? target.workshop.price : target.amount,
          workshopId:
            target.kind === 'single' ? target.workshop.id : undefined,
        });
      } else {
        setPendingMpOrder((prev) =>
          prev
            ? {
                ...prev,
                checking: false,
                statusMessage:
                  result.status === 'rejected'
                    ? 'El pago fue rechazado. Podés intentar nuevamente desde Mercado Pago.'
                    : 'El pago aún figura pendiente en Mercado Pago. Si ya pagaste, tocá "Verificar pago" en unos segundos.',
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
                'No pudimos verificar ahora. Probá tocar "Verificar pago" nuevamente en unos segundos.',
            }
          : null
      );
    }
  };

  useEffect(() => {
    if (!pendingMpOrder) return;
    const onMsg = (ev: MessageEvent) => {
      if (
        ev.data?.type === 'MP_PAYMENT_RESULT' &&
        ev.data.orderId === pendingMpOrder.orderId
      ) {
        verifyWorkshopMpPayment(
          pendingMpOrder.orderId,
          pendingMpOrder.orderNumber,
          ev.data.paymentId || ''
        );
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [pendingMpOrder]);

  if (!isOpen || !target) return null;

  const itemTitle =
    target.kind === 'single' ? target.workshop.title : target.title;
  const itemAmount =
    target.kind === 'single' ? target.workshop.price : target.amount;
  const workshopId = target.kind === 'single' ? target.workshop.id : '';

  const handleCopy = async (val: string, field: 'alias' | 'cbu') => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const handleReceiptSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Subí una foto o captura del comprobante (JPG, PNG o WebP).');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!user) {
      setErrorMsg('Ingresá con tu cuenta de Google para vincular el acceso.');
      return;
    }
    if (!mpEnabled && !transferEnabled) {
      setErrorMsg(
        'No hay medios de pago habilitados en este momento para capacitaciones.'
      );
      return;
    }

    const cleanName = customerName.trim().slice(0, 100);
    const cleanEmail = customerEmail.trim().slice(0, 150);
    if (cleanName.length < 2 || !cleanEmail.includes('@')) {
      setErrorMsg('Completá tu nombre y correo electrónico.');
      return;
    }

    if (paymentMethod === 'transfer') {
      if (transferRef.trim().length < 3 && !transferReceiptUrl) {
        setErrorMsg(
          'Ingresá el número de operación o adjuntá la foto del comprobante.'
        );
        return;
      }
    }

    if (paymentMethod === 'mercadopago' && !mpStatus?.connected) {
      setErrorMsg(
        'Mercado Pago OAuth todavía no está vinculado en el panel admin.'
      );
      return;
    }

    setSubmitting(true);
    const orderRef = doc(collection(db, 'workshop_orders'));
    const orderId = orderRef.id;
    const orderNumber = `CAP-${Math.floor(100000 + Math.random() * 900000)}`;
    const paymentReference =
      paymentMethod === 'mercadopago'
        ? `MP-PEND-${orderNumber}`
        : transferRef.trim().slice(0, 64) || `TRF-${orderNumber}`;

    try {
      await setDoc(orderRef, {
        orderNumber,
        userId: user.uid,
        customerName: cleanName,
        customerEmail: cleanEmail,
        kind: target.kind,
        workshopId,
        workshopTitle: itemTitle.slice(0, 120),
        amount: itemAmount,
        paymentMethod,
        paymentStatus: 'pending',
        paymentReference,
        transferReceiptUrl:
          paymentMethod === 'transfer' ? transferReceiptUrl : '',
        status: 'pendiente',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (paymentMethod === 'mercadopago') {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/mercadopago/create-preference', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            orderId,
            orderNumber,
            items: [
              {
                title: itemTitle,
                quantity: 1,
                unitPrice: itemAmount,
              },
            ],
            shippingCost: 0,
            payer: {
              name: cleanName,
              email: cleanEmail,
            },
          }),
        });
        const pref = (await resp.json()) as {
          initPoint?: string;
          error?: string;
        };
        if (!resp.ok || !pref.initPoint) {
          throw new Error(
            pref.error || 'No pudimos iniciar el checkout de Mercado Pago.'
          );
        }

        window.open(pref.initPoint, 'mp_workshop_checkout', 'width=620,height=740');
        setPendingMpOrder({
          orderId,
          orderNumber,
          initPoint: pref.initPoint,
          checking: false,
          statusMessage:
            'Completá el pago en Mercado Pago para desbloquear el video automáticamente.',
        });
      } else {
        setCompletedState({
          kind: target.kind,
          paymentMethod: 'transfer',
          orderNumber,
          title: itemTitle,
          amount: itemAmount,
          workshopId: workshopId || undefined,
        });
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('{')) {
        handleFirestoreError(err, OperationType.WRITE, 'workshop_orders');
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No pudimos registrar la solicitud.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E1B24]/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Inscripción a capacitación"
    >
      <div className="bg-[var(--sk-surface)] w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-xl sm:rounded-2xl border border-[var(--sk-border)] overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-[var(--sk-border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            {target.kind === 'membership' ? (
              <Crown className="w-4 h-4 text-[var(--sk-primary)]" />
            ) : (
              <PlayCircle className="w-4 h-4 text-[var(--sk-primary)]" />
            )}
            <h2 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
              {target.kind === 'membership'
                ? 'Activar Membresía Taller'
                : 'Desbloquear Capacitación'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--sk-muted)] hover:bg-[var(--sk-canvas)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {completedState ? (
            <div className="text-center py-4 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#EBF7F0] text-[#2E7D6B] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-[var(--sk-mint)]">
                  {completedState.paymentMethod === 'mercadopago'
                    ? 'Acceso desbloqueado al instante'
                    : 'Comprobante enviado'}
                </p>
                <h3 className="font-display text-3xl font-semibold text-[var(--sk-text)] mt-1">
                  {completedState.title}
                </h3>
                <p className="text-sm text-[var(--sk-muted)] mt-1">
                  Orden <span className="font-mono font-semibold">{completedState.orderNumber}</span> ·{' '}
                  <span className="font-mono">{formatCurrency(completedState.amount)}</span>
                </p>
              </div>

              {completedState.paymentMethod === 'transfer' ? (
                <p className="text-xs text-[var(--sk-muted)] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl p-4 text-left leading-relaxed">
                  Recibimos tu comprobante de transferencia. Apenas el taller confirme la acreditación desde el Panel Admin, el videotutorial quedará desbloqueado en esta misma sección.
                </p>
              ) : (
                <p className="text-xs text-[var(--sk-muted)] bg-[#EBF7F0] border border-[#C6E6D4] rounded-xl p-4 text-left leading-relaxed">
                  Tu pago en Mercado Pago ya está acreditado. Podés reproducir el video oculto inmediatamente desde Comunidad.
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                {completedState.paymentMethod === 'mercadopago' && onUnlocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      const k = completedState.kind;
                      const wId = completedState.workshopId;
                      onClose();
                      onUnlocked(k, wId);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl cursor-pointer"
                  >
                    <PlayCircle className="w-4 h-4" />
                    <span>
                      {completedState.kind === 'single'
                        ? 'Ver video ahora'
                        : 'Explorar videos desbloqueados'}
                    </span>
                  </button>
                ) : (
                  <a
                    href={buildWhatsAppUrl(
                      whatsappNumber,
                      `Hola Skarlata DyA! Te envié el comprobante de transferencia para ${completedState.title} (Orden ${completedState.orderNumber}).`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[46px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] text-sm font-medium text-[var(--sk-text)] rounded-xl"
                  >
                    <MessageCircle className="w-4 h-4 text-[var(--sk-primary)]" />
                    <span>Avisar por WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="py-3 px-5 min-h-[46px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] text-sm font-medium text-[var(--sk-text)] rounded-xl cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          ) : pendingMpOrder ? (
            <div className="space-y-4 py-2 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[var(--sk-canvas)] border border-[var(--sk-border)] text-[var(--sk-primary)] flex items-center justify-center mx-auto">
                <Wallet className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
                  Completá el pago en Mercado Pago
                </h3>
                <p className="text-xs text-[var(--sk-muted)] mt-1">
                  Orden <span className="font-mono font-semibold">{pendingMpOrder.orderNumber}</span> ·{' '}
                  {formatCurrency(itemAmount)}
                </p>
              </div>

              <div className="p-3.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)]">
                {pendingMpOrder.statusMessage}
              </div>

              <div className="flex flex-col gap-2.5">
                <a
                  href={pendingMpOrder.initPoint}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Abrir ventana de Mercado Pago</span>
                </a>
                <button
                  type="button"
                  disabled={pendingMpOrder.checking}
                  onClick={() =>
                    verifyWorkshopMpPayment(
                      pendingMpOrder.orderId,
                      pendingMpOrder.orderNumber
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] bg-[var(--sk-surface)] border border-[var(--sk-border)] hover:bg-[var(--sk-canvas)] text-sm font-medium text-[var(--sk-text)] rounded-xl cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${pendingMpOrder.checking ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {pendingMpOrder.checking
                      ? 'Verificando...'
                      : 'Ya pagué · Desbloquear acceso'}
                  </span>
                </button>
              </div>
            </div>
          ) : !user ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[var(--sk-canvas)] text-[var(--sk-primary)] flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-2xl font-semibold text-[var(--sk-text)]">
                  Ingresá con Google para desbloquear
                </h3>
                <p className="text-sm text-[var(--sk-muted)] mt-1">
                  El acceso al video oculto de YouTube queda vinculado a tu cuenta personal para que puedas verlo siempre que quieras.
                </p>
              </div>
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl cursor-pointer"
              >
                Continuar con Google
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Summary banner */}
              <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-[var(--sk-primary)]">
                    {target.kind === 'membership'
                      ? `Membresía · ${target.durationDays} días`
                      : 'Acceso individual ilimitado'}
                  </p>
                  <p className="text-sm font-semibold text-[var(--sk-text)] truncate">
                    {itemTitle}
                  </p>
                </div>
                <span className="text-lg font-mono font-bold text-[var(--sk-text)] shrink-0">
                  {formatCurrency(itemAmount)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                    Tu nombre
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                  />
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sk-primary)] mb-2">
                  Elegí cómo abonar
                </p>
                {!mpEnabled && !transferEnabled ? (
                  <p className="p-3 bg-[#FDF1F4] border border-[#EBC7D3] rounded-xl text-xs text-[#9E2A4D]">
                    Mercado Pago y Transferencia están deshabilitados por el administrador.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {mpEnabled && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('mercadopago')}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          paymentMethod === 'mercadopago'
                            ? 'border-[var(--sk-primary)] bg-[var(--sk-canvas)] ring-1 ring-[var(--sk-primary)]'
                            : 'border-[var(--sk-border)] bg-[var(--sk-surface)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sk-text)]">
                          <Wallet className="w-4 h-4 text-[var(--sk-primary)]" />
                          <span>Mercado Pago</span>
                        </div>
                        <p className="text-[11px] text-[var(--sk-muted)] mt-0.5">
                          Desbloqueo automático al instante
                        </p>
                      </button>
                    )}

                    {transferEnabled && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('transfer')}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          paymentMethod === 'transfer'
                            ? 'border-[var(--sk-primary)] bg-[var(--sk-canvas)] ring-1 ring-[var(--sk-primary)]'
                            : 'border-[var(--sk-border)] bg-[var(--sk-surface)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sk-text)]">
                          <Landmark className="w-4 h-4 text-[var(--sk-primary)]" />
                          <span>Transferencia CBU/Alias</span>
                        </div>
                        <p className="text-[11px] text-[var(--sk-muted)] mt-0.5">
                          Subís comprobante y habilita el taller
                        </p>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {paymentMethod === 'mercadopago' && mpEnabled && (
                <div className="p-3.5 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)] space-y-1">
                  {mpStatus?.connected ? (
                    <p>
                      Cuenta conectada: <strong>{mpStatus.nickname || 'Mercado Pago'}</strong>. Apenas acreditado el pago, podrás ver el video oculto de inmediato.
                    </p>
                  ) : (
                    <p className="text-[#9A5B13]">
                      La tienda todavía no vinculó su cuenta de Mercado Pago OAuth. Podés abonar con Transferencia o avisar al taller.
                    </p>
                  )}
                </div>
              )}

              {paymentMethod === 'transfer' && transferEnabled && (
                <div className="p-4 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl space-y-3 text-xs">
                  <p className="font-semibold text-[var(--sk-text)]">
                    Datos bancarios para transferir {formatCurrency(itemAmount)}:
                  </p>
                  <div className="space-y-1.5">
                    {bankTransferHolder && (
                      <div className="flex items-center justify-between gap-2 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg px-3 py-2">
                        <span className="text-[var(--sk-muted)]">Titular:</span>
                        <span className="font-medium text-[var(--sk-text)]">
                          {bankTransferHolder}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg px-3 py-2">
                      <div>
                        <span className="text-[var(--sk-muted)] mr-1">Alias:</span>
                        <span className="font-mono font-semibold text-[var(--sk-text)]">
                          {bankTransferAlias || 'SKARLATA.DYA.COSTURA'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            bankTransferAlias || 'SKARLATA.DYA.COSTURA',
                            'alias'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--sk-canvas)] border border-[var(--sk-border)] text-[11px] font-medium cursor-pointer"
                      >
                        {copiedField === 'alias' ? (
                          <>
                            <Check className="w-3 h-3 text-[var(--sk-mint)]" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                    {bankTransferCbu && (
                      <div className="flex items-center justify-between gap-2 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg px-3 py-2">
                        <div className="min-w-0 truncate">
                          <span className="text-[var(--sk-muted)] mr-1">CBU:</span>
                          <span className="font-mono font-semibold text-[var(--sk-text)]">
                            {bankTransferCbu}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(bankTransferCbu, 'cbu')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--sk-canvas)] border border-[var(--sk-border)] text-[11px] font-medium shrink-0 cursor-pointer"
                        >
                          {copiedField === 'cbu' ? (
                            <>
                              <Check className="w-3 h-3 text-[var(--sk-mint)]" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-medium text-[var(--sk-text)] mb-1">
                      N° de operación / referencia (opcional si subís captura)
                    </label>
                    <input
                      type="text"
                      maxLength={64}
                      value={transferRef}
                      onChange={(e) => setTransferRef(e.target.value)}
                      placeholder="Ej: MP-994128 o tu nombre"
                      className="w-full px-3 py-2 min-h-[38px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg text-xs text-[var(--sk-text)]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[var(--sk-text)] mb-1">
                      Adjuntar foto del comprobante
                    </label>
                    {transferReceiptUrl ? (
                      <div className="flex items-center gap-3 p-2 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-lg">
                        <img
                          src={transferReceiptUrl}
                          alt="Comprobante adjunto"
                          className="w-14 h-14 rounded object-cover border border-[var(--sk-border)]"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-[var(--sk-mint)]">
                            Comprobante listo para enviar
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTransferReceiptUrl('')}
                          className="p-1.5 rounded-lg text-[#9E2A4D] hover:bg-[#FDF1F4] cursor-pointer"
                          aria-label="Quitar comprobante"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 px-3 py-2.5 min-h-[40px] bg-[var(--sk-surface)] hover:bg-white border border-dashed border-[var(--sk-primary)] rounded-lg text-xs font-medium text-[var(--sk-primary)] cursor-pointer">
                        <Upload className="w-4 h-4" />
                        <span>
                          {uploadingReceipt
                            ? 'Procesando imagen...'
                            : 'Subir comprobante (JPG / PNG)'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleReceiptSelected}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {errorMsg && (
                <p className="p-3 bg-[#FDF1F4] border border-[#EBC7D3] rounded-xl text-xs text-[#9E2A4D]">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || (!mpEnabled && !transferEnabled)}
                className="w-full py-3 px-4 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? 'Procesando...'
                  : paymentMethod === 'mercadopago'
                    ? `Pagar ${formatCurrency(itemAmount)} con Mercado Pago`
                    : `Enviar comprobante · ${formatCurrency(itemAmount)}`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
