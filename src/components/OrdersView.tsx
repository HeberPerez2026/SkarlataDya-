import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Package,
  LogIn,
  LogOut,
  XCircle,
  Receipt,
  ExternalLink,
  AlertTriangle,
  RotateCcw,
  FileImage,
  X,
  Search,
  Upload,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../firebase';
import { MercadoPagoPaymentDetail, Order, OrderStatus } from '../types';
import { formatCurrency } from '../data/starterCatalog';
import {
  cancelOrderWithRefundAndStockRestore,
  compressReceiptImageFile,
  fetchMercadoPagoPaymentDetails,
  getGuestOrderCredentials,
  submitRefundProofForCancelledOrder,
} from '../utils/orderActions';

interface OrdersViewProps {
  user: User | null;
  authReady: boolean;
  onGoToCatalog: () => void;
  onOpenOrderLookup: (initialCode?: string) => void;
}

const STATUS_LABELS: Record<OrderStatus, { text: string; tone: string }> = {
  pendiente: { text: 'Pendiente de confección', tone: 'text-[#9A5B13]' },
  en_confeccion: { text: 'En taller (confeccionando)', tone: 'text-[#7852B2]' },
  enviado: { text: 'Despachado en camino', tone: 'text-[#1E6091]' },
  entregado: { text: 'Entregado', tone: 'text-[#2E7D6B]' },
  cancelado: { text: 'Cancelado', tone: 'text-[#9E2A4D]' },
};

export function OrdersView({
  user,
  authReady,
  onGoToCatalog,
  onOpenOrderLookup,
}: OrdersViewProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [guestCodeInput, setGuestCodeInput] = useState('');

  const [confirmCancelOrder, setConfirmCancelOrder] = useState<Order | null>(
    null
  );
  const [cancelProofUrl, setCancelProofUrl] = useState('');
  const [cancelBankInfo, setCancelBankInfo] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const [refundProofModalOrder, setRefundProofModalOrder] =
    useState<Order | null>(null);
  const [modalProofUrl, setModalProofUrl] = useState('');
  const [modalBankInfo, setModalBankInfo] = useState('');
  const [submittingProof, setSubmittingProof] = useState(false);

  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [mpReceiptModal, setMpReceiptModal] = useState<{
    order: Order;
    loading: boolean;
    detail: MercadoPagoPaymentDetail | null;
    error: string;
  } | null>(null);

  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setOrders([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const q = query(
      collection(db, 'orders'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Order[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }));
        setOrders(list);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    return () => unsub();
  }, [user, authReady]);

  const handleUploadProof = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setActionFeedback({
        type: 'error',
        message: 'Subí una imagen JPG, PNG o WebP del comprobante.',
      });
      return;
    }
    setUploadingProof(true);
    setActionFeedback(null);
    try {
      const dataUrl = await compressReceiptImageFile(file);
      setter(dataUrl);
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo procesar la imagen del comprobante.',
      });
    } finally {
      setUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleConfirmCancel = async () => {
    if (!user || !confirmCancelOrder) return;
    const targetOrder = confirmCancelOrder;
    setCancellingId(targetOrder.id);
    setActionFeedback(null);

    try {
      const outcome = await cancelOrderWithRefundAndStockRestore({
        order: targetOrder,
        user,
        refundProofUrl: cancelProofUrl || undefined,
        refundBankInfo: cancelBankInfo || undefined,
      });
      setConfirmCancelOrder(null);
      setCancelProofUrl('');
      setCancelBankInfo('');
      setActionFeedback({
        type: 'success',
        message: outcome.refundedMp
          ? `Pedido #${targetOrder.orderNumber} cancelado. Devolución automática procesada en Mercado Pago${outcome.refundId ? ` (Ref. ${outcome.refundId})` : ''} y stock restaurado.`
          : outcome.awaitingProofVerification
            ? `Pedido #${targetOrder.orderNumber} cancelado. Tu comprobante fue enviado para verificación y devolución.`
            : `Pedido #${targetOrder.orderNumber} cancelado y stock restaurado correctamente.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo cancelar el pedido ni procesar la devolución.',
      });
    } finally {
      setCancellingId(null);
    }
  };

  const handleSubmitRefundProofModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundProofModalOrder) return;
    setSubmittingProof(true);
    setActionFeedback(null);
    try {
      await submitRefundProofForCancelledOrder({
        orderId: refundProofModalOrder.id,
        orderNumber: refundProofModalOrder.orderNumber,
        refundProofUrl: modalProofUrl,
        refundBankInfo: modalBankInfo,
      });
      setRefundProofModalOrder(null);
      setModalProofUrl('');
      setModalBankInfo('');
      setActionFeedback({
        type: 'success',
        message:
          'Comprobante enviado. El taller lo verificará para completar la devolución del dinero.',
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No pudimos enviar el comprobante de devolución.',
      });
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleOpenMpReceipt = async (order: Order) => {
    if (!user) return;
    setMpReceiptModal({
      order,
      loading: true,
      detail: null,
      error: '',
    });

    try {
      const detail = await fetchMercadoPagoPaymentDetails(
        user,
        order.id,
        order.mpPaymentId || ''
      );
      setMpReceiptModal({
        order,
        loading: false,
        detail,
        error: '',
      });
    } catch (err) {
      setMpReceiptModal({
        order,
        loading: false,
        detail: null,
        error:
          err instanceof Error
            ? err.message
            : 'No pudimos cargar el comprobante desde Mercado Pago.',
      });
    }
  };

  if (!authReady || loading) {
    return (
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-8 animate-pulse space-y-4">
          <div className="h-6 w-48 bg-[#EAE1F4] rounded" />
          <div className="h-20 w-full bg-[#F4EFFB] rounded-xl" />
        </div>
      </section>
    );
  }

  const recentGuestOrders = getGuestOrderCredentials();

  if (!user) {
    return (
      <section className="max-w-2xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        {/* Instant Guest Order Code Lookup Card */}
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#F4EFFB] text-[#7852B2] flex items-center justify-center shrink-0">
              <Search className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-3xl font-semibold text-[#1E1B24]">
                Consultar estado de tu pedido
              </h1>
              <p className="text-sm text-[#5A506B] mt-1">
                Si compraste sin registrarte, ingresá tu código de operación (ej: SK-4829A1) para ver el avance o solicitar cancelación/reembolso.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onOpenOrderLookup(guestCodeInput);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={guestCodeInput}
              onChange={(e) => setGuestCodeInput(e.target.value.toUpperCase())}
              placeholder="Código de operación (ej: SK-4829A1)"
              className="flex-1 px-4 py-2.5 min-h-[44px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm font-mono text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
            />
            <button
              type="submit"
              className="px-5 py-2.5 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl whitespace-nowrap cursor-pointer"
            >
              Consultar por código
            </button>
          </form>

          {recentGuestOrders.length > 0 && (
            <div className="pt-2 border-t border-[#F0EAF7] space-y-2">
              <p className="text-xs font-medium text-[#5A506B]">
                Pedidos realizados en este navegador:
              </p>
              <div className="flex flex-wrap gap-2">
                {recentGuestOrders.slice(0, 6).map((entry) => (
                  <button
                    key={entry.orderNumber}
                    type="button"
                    onClick={() => onOpenOrderLookup(entry.orderNumber)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F4EFFB] hover:bg-[#EAE1F4] border border-[#E7DCF5] rounded-xl font-mono text-xs font-semibold text-[#7852B2] cursor-pointer"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>#{entry.orderNumber}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Optional Google Login */}
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-[#1E1B24]">
            ¿Compraste con tu cuenta de Google?
          </p>
          <p className="text-xs text-[#5A506B]">
            Iniciá sesión para ver el historial completo vinculado a tu cuenta.
          </p>
          <button
            type="button"
            onClick={() => signInWithGoogle()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] bg-[#FCFAFE] hover:bg-[#F4EFFB] border border-[#E7DCF5] text-xs font-medium text-[#1E1B24] rounded-xl transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4 text-[#7852B2]" />
            <span>Ingresar con Google</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10 md:py-14">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#7852B2] mb-1">
            Cuenta de cliente · {user.email}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B24]">
            Mis Pedidos
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenOrderLookup()}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[42px] bg-[#F4EFFB] border border-[#E7DCF5] hover:border-[#7852B2] text-xs font-semibold text-[#7852B2] rounded-xl transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span>Consultar por código</span>
          </button>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[42px] bg-white border border-[#E7DCF5] hover:bg-[#F4EFFB] text-xs font-medium text-[#5A506B] rounded-xl transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {actionFeedback && (
        <div
          role="status"
          className={`mb-5 p-4 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
              : 'bg-[#FDF1F4] border-[#EBC7D3] text-[#9E2A4D]'
          }`}
        >
          <span>{actionFeedback.message}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            aria-label="Cerrar aviso"
            className="p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {orders.length === 0 ? (
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-10 text-center">
          <h2 className="font-display text-2xl font-semibold text-[#1E1B24] mb-2">
            Todavía no realizaste pedidos con esta cuenta
          </h2>
          <p className="text-sm text-[#5A506B] mb-6">
            Podés explorar la tienda o consultar una compra sin registro con tu código de operación.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToCatalog}
              className="px-5 py-2.5 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Explorar catálogo
            </button>
            <button
              type="button"
              onClick={() => onOpenOrderLookup()}
              className="px-5 py-2.5 min-h-[44px] bg-white border border-[#E7DCF5] text-sm font-medium text-[#1E1B24] rounded-xl cursor-pointer"
            >
              Consultar por código
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const statusMeta = STATUS_LABELS[order.status];
            const paymentLabel =
              order.paymentStatus === 'paid'
                ? 'Acreditado'
                : order.paymentStatus === 'refunded'
                  ? `Reembolsado${order.refundId ? ` (#${order.refundId})` : ''}`
                  : order.paymentMethod === 'mercadopago'
                    ? 'Pendiente de acreditación'
                    : order.paymentMethod === 'transfer'
                      ? 'Comprobante en revisión por el administrador'
                      : 'A cobrar en entrega';

            const canUploadRefundProof =
              order.status === 'cancelado' &&
              order.paymentMethod !== 'mercadopago' &&
              order.paymentMethod !== 'cod' &&
              order.paymentStatus !== 'refunded' &&
              order.refundVerificationStatus !== 'approved' &&
              order.refundVerificationStatus !== 'pending_verification';

            return (
              <article
                key={order.id}
                className="bg-white border border-[#E7DCF5] rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0EAF7]">
                  <div>
                    <p className="font-mono text-sm font-semibold text-[#1E1B24]">
                      Pedido #{order.orderNumber}
                    </p>
                    <p className="text-xs text-[#5A506B] mt-0.5">
                      {order.shippingAddress || order.shippingCity
                        ? `Envío a ${[order.shippingAddress, order.shippingCity].filter(Boolean).join(', ')}`
                        : 'Compra con retiro / entrega a coordinar'}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className={`text-xs font-semibold ${statusMeta.tone}`}>
                      {statusMeta.text}
                    </p>
                    <p className="text-base font-mono tabular-nums font-semibold text-[#1E1B24] mt-0.5">
                      {formatCurrency(order.total)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {order.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#1E1B24] truncate">
                          {item.quantity}x {item.productName}
                        </p>
                        <p className="text-xs text-[#5A506B]">
                          {item.selectedColor}
                          {item.customText ? ` · Bordado: "${item.customText}"` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-[#5A506B] shrink-0">
                        {formatCurrency(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                {order.refundVerificationStatus === 'pending_verification' && (
                  <div className="p-3 bg-[#FFF6E5] border border-[#F3D8A4] rounded-xl text-xs text-[#9A5B13] flex items-center gap-2">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>
                      Comprobante en verificación para liberar la devolución del dinero.
                    </span>
                  </div>
                )}

                {order.refundVerificationStatus === 'approved' && (
                  <div className="p-3 bg-[#EBF7F0] border border-[#C6E6D4] rounded-xl text-xs text-[#2E7D6B] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Devolución aprobada{order.refundId ? ` (#${order.refundId})` : ''}.
                        {order.refundAdminNote ? ` ${order.refundAdminNote}` : ''}
                      </span>
                    </div>
                    {order.adminRefundReceiptUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewImageUrl(order.adminRefundReceiptUrl!)
                        }
                        className="font-semibold underline cursor-pointer"
                      >
                        Ver comprobante de reintegro
                      </button>
                    )}
                  </div>
                )}

                {order.refundVerificationStatus === 'rejected' && (
                  <div className="p-3 bg-[#FDF1F4] border border-[#EBC7D3] rounded-xl text-xs text-[#9E2A4D]">
                    <p className="font-semibold">
                      Comprobante de devolución observado:
                    </p>
                    <p className="mt-0.5">
                      {order.refundAdminNote ||
                        'El comprobante no pudo validarse. Subilo nuevamente.'}
                    </p>
                  </div>
                )}

                <div className="pt-3 border-t border-[#F0EAF7] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5A506B]">
                  <span
                    className={
                      order.paymentStatus === 'refunded'
                        ? 'text-[#2E7D6B] font-medium'
                        : ''
                    }
                  >
                    Pago:{' '}
                    {order.paymentMethod === 'mercadopago'
                      ? `Mercado Pago (${order.paymentReference})`
                      : order.paymentMethod === 'card'
                        ? `Tarjeta •••• ${order.paymentLast4}`
                        : order.paymentMethod === 'transfer'
                          ? `Transferencia (${order.paymentReference})`
                          : 'Contra entrega'}{' '}
                    · {paymentLabel}
                  </span>

                  <div className="flex flex-wrap items-center gap-3">
                    {order.paymentMethod === 'mercadopago' &&
                      (order.paymentStatus === 'paid' ||
                        order.paymentStatus === 'refunded' ||
                        Boolean(order.mpPaymentId)) && (
                        <button
                          type="button"
                          onClick={() => handleOpenMpReceipt(order)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#009EE3] hover:underline cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Comprobante Mercado Pago</span>
                        </button>
                      )}

                    {order.paymentMethod === 'transfer' &&
                      order.transferReceiptUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImageUrl(order.transferReceiptUrl!)
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7852B2] hover:underline cursor-pointer"
                        >
                          <FileImage className="w-3.5 h-3.5" />
                          <span>Ver comprobante enviado</span>
                        </button>
                      )}

                    {canUploadRefundProof && (
                      <button
                        type="button"
                        onClick={() => {
                          setRefundProofModalOrder(order);
                          setModalProofUrl(order.transferReceiptUrl || '');
                          setModalBankInfo(order.refundBankInfo || '');
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7852B2] hover:underline cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Subir comprobante para devolución</span>
                      </button>
                    )}

                    {order.status === 'pendiente' && (
                      <button
                        type="button"
                        disabled={cancellingId === order.id}
                        onClick={() => {
                          setConfirmCancelOrder(order);
                          setCancelProofUrl(order.transferReceiptUrl || '');
                          setCancelBankInfo('');
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9E2A4D] hover:underline cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancelar pedido</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal for Order Cancellation & Automatic/Verified Refund */}
      {confirmCancelOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar cancelación y devolución"
          onClick={() => !cancellingId && setConfirmCancelOrder(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E7DCF5] rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FDF1F4] text-[#9E2A4D] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
                  ¿Cancelar pedido #{confirmCancelOrder.orderNumber}?
                </h2>
                <p className="text-xs text-[#5A506B] mt-1 leading-relaxed">
                  {confirmCancelOrder.paymentMethod === 'mercadopago' ? (
                    <>
                      Esta acción cancelará el pedido, procesará la{' '}
                      <strong className="text-[#1E1B24]">
                        devolución automática por Mercado Pago (
                        {formatCurrency(confirmCancelOrder.total)})
                      </strong>{' '}
                      si el pago fue acreditado y restaurará el stock en catálogo.
                    </>
                  ) : (
                    <>
                      Esta acción cancelará el pedido y restaurará el stock. Si ya abonaste, adjuntá tu comprobante para que el taller lo verifique antes de emitir la devolución.
                    </>
                  )}
                </p>
              </div>
            </div>

            {confirmCancelOrder.paymentMethod !== 'mercadopago' &&
              confirmCancelOrder.paymentMethod !== 'cod' && (
                <div className="p-3.5 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#1E1B24] mb-1">
                      Alias o CBU/CVU para recibir la devolución
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={cancelBankInfo}
                      onChange={(e) => setCancelBankInfo(e.target.value)}
                      placeholder="Ej: mi.alias.mp o CBU 0000..."
                      className="w-full px-3 py-2 bg-white border border-[#E7DCF5] rounded-lg text-xs text-[#1E1B24]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#E7DCF5] rounded-lg text-xs font-medium text-[#1E1B24] cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#7852B2]" />
                      <span>
                        {uploadingProof
                          ? 'Subiendo...'
                          : cancelProofUrl
                            ? 'Cambiar comprobante'
                            : 'Adjuntar comprobante de pago'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUploadProof(e, setCancelProofUrl)}
                        disabled={uploadingProof}
                        className="sr-only"
                      />
                    </label>
                    {cancelProofUrl && (
                      <span className="text-[11px] font-medium text-[#2E7D6B]">
                        Comprobante listo
                      </span>
                    )}
                  </div>
                </div>
              )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={Boolean(cancellingId)}
                onClick={() => setConfirmCancelOrder(null)}
                className="px-4 py-2.5 min-h-[40px] bg-white border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-xl cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={Boolean(cancellingId)}
                onClick={handleConfirmCancel}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[#9E2A4D] hover:bg-[#821E3D] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {cancellingId
                    ? 'Procesando devolución...'
                    : confirmCancelOrder.paymentMethod === 'mercadopago'
                      ? 'Confirmar cancelación y reembolso'
                      : 'Confirmar cancelación'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Upload Proof for Already Cancelled Order */}
      {refundProofModalOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Adjuntar comprobante para devolución"
          onClick={() => !submittingProof && setRefundProofModalOrder(null)}
        >
          <form
            onSubmit={handleSubmitRefundProofModal}
            className="w-full max-w-md bg-white border border-[#E7DCF5] rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
              Comprobante para devolución #{refundProofModalOrder.orderNumber}
            </h2>
            <p className="text-xs text-[#5A506B] leading-relaxed">
              Adjuntá la captura de tu pago y tu Alias/CBU para que verifiquemos la operación antes de realizar la devolución.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                Alias / CBU / CVU de reintegro
              </label>
              <input
                type="text"
                maxLength={200}
                value={modalBankInfo}
                onChange={(e) => setModalBankInfo(e.target.value)}
                placeholder="Ej: mi.alias.mp o CBU 0000..."
                className="w-full px-3.5 py-2.5 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs text-[#1E1B24]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs font-medium text-[#1E1B24] cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#7852B2]" />
                <span>
                  {uploadingProof
                    ? 'Cargando...'
                    : modalProofUrl
                      ? 'Cambiar imagen'
                      : 'Subir comprobante'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleUploadProof(e, setModalProofUrl)}
                  disabled={uploadingProof}
                  className="sr-only"
                />
              </label>
              {modalProofUrl && (
                <span className="text-xs font-medium text-[#2E7D6B]">
                  Imagen lista
                </span>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submittingProof}
                onClick={() => setRefundProofModalOrder(null)}
                className="px-4 py-2 bg-white border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingProof || !modalProofUrl}
                className="px-4 py-2 bg-[var(--sk-primary)] disabled:bg-[#B8A4CF] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                {submittingProof ? 'Enviando...' : 'Enviar para verificación'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mercado Pago Linked Receipt Modal */}
      {mpReceiptModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Comprobante de Mercado Pago"
          onClick={() => setMpReceiptModal(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E7DCF5] rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-[#009EE3]" />
                <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
                  Comprobante Mercado Pago
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMpReceiptModal(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#5A506B] hover:bg-[#F4EFFB] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#5A506B]">Pedido</span>
                <span className="font-mono font-semibold text-[#1E1B24]">
                  #{mpReceiptModal.order.orderNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A506B]">ID Operación MP</span>
                <span className="font-mono font-semibold text-[#1E1B24]">
                  {mpReceiptModal.detail?.paymentId ||
                    mpReceiptModal.order.mpPaymentId ||
                    mpReceiptModal.order.paymentReference}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A506B]">Importe</span>
                <span className="font-mono font-semibold text-[#1E1B24]">
                  {formatCurrency(
                    mpReceiptModal.detail?.transactionAmount ||
                      mpReceiptModal.order.total
                  )}
                </span>
              </div>
              {(mpReceiptModal.detail?.paymentMethodType ||
                mpReceiptModal.order.mpPaymentMethodType) && (
                <div className="flex justify-between">
                  <span className="text-[#5A506B]">Medio utilizado</span>
                  <span className="font-medium text-[#1E1B24] uppercase">
                    {mpReceiptModal.detail?.paymentMethodType ||
                      mpReceiptModal.order.mpPaymentMethodType}
                    {mpReceiptModal.detail?.last4
                      ? ` •••• ${mpReceiptModal.detail.last4}`
                      : ''}
                  </span>
                </div>
              )}
              {mpReceiptModal.detail?.dateApproved && (
                <div className="flex justify-between">
                  <span className="text-[#5A506B]">Fecha de aprobación</span>
                  <span className="text-[#1E1B24]">
                    {new Date(
                      mpReceiptModal.detail.dateApproved
                    ).toLocaleString('es-AR')}
                  </span>
                </div>
              )}
              {mpReceiptModal.order.paymentStatus === 'refunded' && (
                <div className="flex justify-between text-[#2E7D6B] font-semibold pt-1 border-t border-[#EAE1F4]">
                  <span>Estado</span>
                  <span>
                    Reembolsado
                    {mpReceiptModal.order.refundId
                      ? ` (#${mpReceiptModal.order.refundId})`
                      : ''}
                  </span>
                </div>
              )}
            </div>

            {mpReceiptModal.loading && (
              <p className="text-xs text-[#5A506B] text-center">
                Consultando detalle actualizado en Mercado Pago...
              </p>
            )}
            {mpReceiptModal.error && (
              <p className="text-xs text-[#9E2A4D]">{mpReceiptModal.error}</p>
            )}

            {(mpReceiptModal.detail?.receiptUrl ||
              mpReceiptModal.order.mpReceiptUrl) && (
              <a
                href={
                  mpReceiptModal.detail?.receiptUrl ||
                  mpReceiptModal.order.mpReceiptUrl
                }
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] bg-[#009EE3] hover:bg-[#0086C3] text-white text-xs font-semibold rounded-xl"
              >
                <span>Abrir comprobante oficial de Mercado Pago</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Bank Transfer Receipt Image Lightbox */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Comprobante de transferencia"
          onClick={() => setPreviewImageUrl(null)}
        >
          <div
            className="max-w-lg w-full bg-white rounded-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#1E1B24]">
                Comprobante adjunto
              </p>
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-[#5A506B] hover:bg-[#F4EFFB] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImageUrl}
              alt="Comprobante de transferencia o devolución"
              className="w-full max-h-[70vh] object-contain rounded-xl border border-[#E7DCF5]"
            />
          </div>
        </div>
      )}
    </section>
  );
}
