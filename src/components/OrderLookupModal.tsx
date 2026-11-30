import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Search,
  X,
  Package,
  CheckCircle2,
  XCircle,
  Upload,
  RotateCcw,
  Receipt,
  ExternalLink,
  MessageCircle,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import {
  MercadoPagoPaymentDetail,
  OrderStatus,
  OrderTracking,
} from '../types';
import { buildWhatsAppUrl, formatCurrency } from '../data/starterCatalog';
import {
  cancelOrderWithRefundAndStockRestore,
  compressReceiptImageFile,
  deriveGuestAccessKey,
  fetchMercadoPagoPaymentDetails,
  fetchOrderTrackingByCode,
  getGuestAccessKeyForOrderNumber,
  getGuestOrderCredentials,
  GuestOrderCredential,
  normalizeOrderCode,
  saveGuestOrderCredential,
  sha256Hex,
  submitRefundProofForCancelledOrder,
} from '../utils/orderActions';

interface OrderLookupModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string;
  user: User | null;
  whatsappNumber: string;
  brandName: string;
}

const STATUS_LABELS: Record<OrderStatus, { text: string; tone: string }> = {
  pendiente: { text: 'Pendiente de confección', tone: 'text-[#9A5B13]' },
  en_confeccion: { text: 'En taller (confeccionando)', tone: 'text-[#7852B2]' },
  enviado: { text: 'Despachado en camino', tone: 'text-[#1E6091]' },
  entregado: { text: 'Entregado', tone: 'text-[#2E7D6B]' },
  cancelado: { text: 'Cancelado', tone: 'text-[#9E2A4D]' },
};

export function OrderLookupModal({
  isOpen,
  onClose,
  initialCode = '',
  user,
  whatsappNumber,
  brandName,
}: OrderLookupModalProps) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const [recentOrders, setRecentOrders] = useState<GuestOrderCredential[]>([]);

  // Guest email unlock (when checking from another browser without cached key)
  const [guestAccessKey, setGuestAccessKey] = useState('');
  const [verifyEmailInput, setVerifyEmailInput] = useState('');
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  // Cancellation & refund proof upload states
  const [showCancelPanel, setShowCancelPanel] = useState(false);
  const [refundProofUrl, setRefundProofUrl] = useState('');
  const [refundBankInfo, setRefundBankInfo] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [processingAction, setProcessingAction] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Mercado Pago Receipt Viewer
  const [mpReceipt, setMpReceipt] = useState<{
    loading: boolean;
    detail: MercadoPagoPaymentDetail | null;
    error: string;
  } | null>(null);

  const runLookup = async (rawCode: string) => {
    const clean = normalizeOrderCode(rawCode);
    if (!clean) {
      setLookupError('Ingresá tu código de operación (ej: SK-1234AB).');
      return;
    }
    setSearching(true);
    setLookupError('');
    setActionFeedback(null);
    setShowCancelPanel(false);
    setMpReceipt(null);
    setRefundProofUrl('');
    setRefundBankInfo('');

    try {
      const found = await fetchOrderTrackingByCode(clean);
      if (!found) {
        setTracking(null);
        setLookupError(
          `No encontramos ningún pedido con el código #${clean}. Verificá que esté bien escrito.`
        );
        return;
      }
      setTracking(found);
      const cachedKey = getGuestAccessKeyForOrderNumber(found.orderNumber);
      setGuestAccessKey(cachedKey);
    } catch (err) {
      setTracking(null);
      setLookupError(
        err instanceof Error
          ? err.message
          : 'No pudimos consultar ese código en este momento.'
      );
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setRecentOrders(getGuestOrderCredentials());
    if (initialCode) {
      setCodeInput(initialCode);
      runLookup(initialCode);
    } else {
      setLookupError('');
      setActionFeedback(null);
    }
  }, [isOpen, initialCode]);

  if (!isOpen) return null;

  const isSignedInOwner = Boolean(
    user && tracking && tracking.userId === user.uid
  );
  const hasGuestOwnership = Boolean(
    tracking?.isGuest &&
      guestAccessKey &&
      tracking.guestVerifyHash
  );
  const canManageOrder = isSignedInOwner || hasGuestOwnership;

  const handleVerifyGuestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tracking || !tracking.isGuest) return;
    setVerifyingEmail(true);
    setActionFeedback(null);
    try {
      const candidateKey = await deriveGuestAccessKey(
        tracking.orderNumber,
        verifyEmailInput
      );
      const candidateHash = await sha256Hex(candidateKey);
      if (candidateHash !== tracking.guestVerifyHash) {
        setActionFeedback({
          type: 'error',
          message:
            'El correo no coincide con el registrado en esta compra.',
        });
        return;
      }
      setGuestAccessKey(candidateKey);
      saveGuestOrderCredential({
        orderId: tracking.orderId,
        orderNumber: tracking.orderNumber,
        guestAccessKey: candidateKey,
        customerEmail: verifyEmailInput.trim().toLowerCase(),
        createdAtIso: new Date().toISOString(),
      });
      setVerifyEmailInput('');
      setActionFeedback({
        type: 'success',
        message: 'Identidad confirmada. Ya podés gestionar tu pedido o devolución.',
      });
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleUploadProofFile = async (
    e: React.ChangeEvent<HTMLInputElement>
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
      setRefundProofUrl(dataUrl);
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No pudimos procesar la imagen del comprobante.',
      });
    } finally {
      setUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleCancelOrder = async () => {
    if (!tracking || !canManageOrder) return;
    setProcessingAction(true);
    setActionFeedback(null);
    try {
      const outcome = await cancelOrderWithRefundAndStockRestore({
        order: {
          id: tracking.orderId,
          orderNumber: tracking.orderNumber,
          status: tracking.status,
          paymentMethod: tracking.paymentMethod,
          paymentStatus: tracking.paymentStatus,
          mpPaymentId: tracking.mpPaymentId,
          items: tracking.items,
          isGuest: tracking.isGuest,
        },
        user: isSignedInOwner ? user : null,
        guestAccessKey: guestAccessKey || undefined,
        refundProofUrl: refundProofUrl || undefined,
        refundBankInfo: refundBankInfo || undefined,
      });
      const refreshed = await fetchOrderTrackingByCode(tracking.orderNumber);
      if (refreshed) setTracking(refreshed);
      setShowCancelPanel(false);
      setRefundProofUrl('');
      setRefundBankInfo('');
      setActionFeedback({
        type: 'success',
        message: outcome.refundedMp
          ? `Pedido #${tracking.orderNumber} cancelado. Dinero devuelto automáticamente por Mercado Pago${outcome.refundId ? ` (Ref. ${outcome.refundId})` : ''} y stock restaurado.`
          : outcome.awaitingProofVerification
            ? `Pedido #${tracking.orderNumber} cancelado. Tu comprobante fue enviado para verificación y devolución.`
            : `Pedido #${tracking.orderNumber} cancelado y stock restaurado.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo cancelar el pedido.',
      });
    } finally {
      setProcessingAction(false);
    }
  };

  const handleSubmitRefundProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tracking || !canManageOrder) return;
    setProcessingAction(true);
    setActionFeedback(null);
    try {
      await submitRefundProofForCancelledOrder({
        orderId: tracking.orderId,
        orderNumber: tracking.orderNumber,
        refundProofUrl,
        refundBankInfo,
      });
      const refreshed = await fetchOrderTrackingByCode(tracking.orderNumber);
      if (refreshed) setTracking(refreshed);
      setRefundProofUrl('');
      setRefundBankInfo('');
      setActionFeedback({
        type: 'success',
        message:
          'Comprobante recibido. El administrador lo verificará para completar la devolución del dinero.',
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo enviar el comprobante de devolución.',
      });
    } finally {
      setProcessingAction(false);
    }
  };

  const handleOpenMpReceipt = async () => {
    if (!tracking || !canManageOrder) return;
    setMpReceipt({ loading: true, detail: null, error: '' });
    try {
      const detail = await fetchMercadoPagoPaymentDetails(
        isSignedInOwner ? user : null,
        tracking.orderId,
        tracking.mpPaymentId || '',
        'orders',
        !isSignedInOwner && guestAccessKey
          ? { orderNumber: tracking.orderNumber, guestAccessKey }
          : undefined
      );
      setMpReceipt({ loading: false, detail, error: '' });
    } catch (err) {
      setMpReceipt({
        loading: false,
        detail: null,
        error:
          err instanceof Error
            ? err.message
            : 'No pudimos consultar el comprobante en Mercado Pago.',
      });
    }
  };

  const needsRefundProofSubmission = Boolean(
    tracking &&
      tracking.status === 'cancelado' &&
      tracking.paymentMethod !== 'mercadopago' &&
      tracking.paymentMethod !== 'cod' &&
      tracking.paymentStatus !== 'refunded' &&
      tracking.refundVerificationStatus !== 'approved' &&
      tracking.refundVerificationStatus !== 'pending_verification'
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Consultar estado de pedido por código de operación"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-2xl max-h-[94vh] bg-white rounded-t-3xl md:rounded-2xl border border-[#E7DCF5] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E7DCF5] flex items-center justify-between bg-[#FCFAFE]">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#7852B2]" />
            <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
              Consultar estado del pedido
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar consulta de pedido"
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#5A506B] hover:bg-[#F4EFFB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runLookup(codeInput);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#5A506B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Ingresá tu código de operación (ej: SK-4829A1)"
                className="w-full pl-10 pr-3.5 py-2.5 min-h-[44px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm font-mono text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-5 py-2.5 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl whitespace-nowrap cursor-pointer"
            >
              {searching ? 'Buscando...' : 'Buscar pedido'}
            </button>
          </form>

          {recentOrders.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-[#5A506B]">
                Tus códigos recientes:
              </span>
              {recentOrders.slice(0, 5).map((entry) => (
                <button
                  key={entry.orderNumber}
                  type="button"
                  onClick={() => {
                    setCodeInput(entry.orderNumber);
                    runLookup(entry.orderNumber);
                  }}
                  className="px-2.5 py-1 bg-[#F4EFFB] hover:bg-[#EAE1F4] border border-[#E7DCF5] rounded-lg font-mono text-[11px] font-semibold text-[#7852B2] cursor-pointer"
                >
                  #{entry.orderNumber}
                </button>
              ))}
            </div>
          )}

          {lookupError && (
            <div
              role="alert"
              className="p-3.5 bg-[#FDF1F4] border border-[#EBC7D3] rounded-xl text-xs font-medium text-[#9E2A4D]"
            >
              {lookupError}
            </div>
          )}

          {actionFeedback && (
            <div
              role="status"
              className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                actionFeedback.type === 'success'
                  ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
                  : 'bg-[#FDF1F4] border-[#EBC7D3] text-[#9E2A4D]'
              }`}
            >
              <span>{actionFeedback.message}</span>
              <button
                type="button"
                onClick={() => setActionFeedback(null)}
                className="p-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {tracking && (
            <div className="bg-[#FCFAFE] border border-[#E7DCF5] rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EAE1F4]">
                <div>
                  <p className="font-mono text-base font-bold text-[#1E1B24]">
                    Operación #{tracking.orderNumber}
                  </p>
                  <p className="text-xs text-[#5A506B] mt-0.5">
                    Titular: {tracking.customerFirstName}
                    {tracking.isGuest ? ' · Compra sin registro' : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p
                    className={`text-xs font-semibold ${
                      STATUS_LABELS[tracking.status].tone
                    }`}
                  >
                    {STATUS_LABELS[tracking.status].text}
                  </p>
                  <p className="text-base font-mono tabular-nums font-bold text-[#1E1B24] mt-0.5">
                    {formatCurrency(tracking.total)}
                  </p>
                </div>
              </div>

              {/* Order Items */}
              <div className="space-y-2">
                {tracking.items.map((item, idx) => (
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

              {/* Payment & Refund Summary */}
              <div className="pt-3 border-t border-[#EAE1F4] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[#5A506B]">
                  <span>
                    Pago:{' '}
                    <strong className="text-[#1E1B24]">
                      {tracking.paymentMethod === 'mercadopago'
                        ? `Mercado Pago (${tracking.paymentReference})`
                        : tracking.paymentMethod === 'card'
                          ? `Tarjeta •••• ${tracking.paymentLast4}`
                          : tracking.paymentMethod === 'transfer'
                            ? `Transferencia (${tracking.paymentReference})`
                            : 'Contra entrega'}
                    </strong>
                  </span>
                  <span
                    className={`font-semibold ${
                      tracking.paymentStatus === 'refunded'
                        ? 'text-[#2E7D6B]'
                        : tracking.paymentStatus === 'paid'
                          ? 'text-[#2E7D6B]'
                          : 'text-[#9A5B13]'
                    }`}
                  >
                    {tracking.paymentStatus === 'paid'
                      ? 'Pago acreditado'
                      : tracking.paymentStatus === 'refunded'
                        ? `Dinero devuelto${tracking.refundId ? ` (#${tracking.refundId})` : ''}`
                        : 'Pago pendiente / en revisión'}
                  </span>
                </div>

                {tracking.refundVerificationStatus === 'pending_verification' && (
                  <div className="p-3 bg-[#FFF6E5] border border-[#F3D8A4] rounded-xl text-[#9A5B13] flex items-start gap-2">
                    <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Devolución en proceso de verificación de comprobante
                      </p>
                      <p className="text-[11px] mt-0.5">
                        El administrador está revisando el comprobante enviado para liberar tu devolución.
                      </p>
                    </div>
                  </div>
                )}

                {tracking.refundVerificationStatus === 'approved' && (
                  <div className="p-3 bg-[#EBF7F0] border border-[#C6E6D4] rounded-xl text-[#2E7D6B] flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Devolución aprobada y completada
                        {tracking.refundId ? ` (Ref. #${tracking.refundId})` : ''}
                      </p>
                      {tracking.refundAdminNote && (
                        <p className="text-[11px] mt-0.5">
                          Nota del taller: {tracking.refundAdminNote}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {tracking.refundVerificationStatus === 'rejected' && (
                  <div className="p-3 bg-[#FDF1F4] border border-[#EBC7D3] rounded-xl text-[#9E2A4D] space-y-1">
                    <p className="font-semibold">
                      Comprobante rechazado en verificación
                    </p>
                    {tracking.refundAdminNote && (
                      <p className="text-[11px]">{tracking.refundAdminNote}</p>
                    )}
                    <p className="text-[11px]">
                      Podés volver a adjuntar un comprobante más claro debajo.
                    </p>
                  </div>
                )}
              </div>

              {/* Guest email confirmation prompt if opened from another browser */}
              {tracking.isGuest && !canManageOrder && (
                <form
                  onSubmit={handleVerifyGuestEmail}
                  className="p-3.5 bg-white border border-[#E7DCF5] rounded-xl space-y-2.5"
                >
                  <div className="flex items-start gap-2 text-xs">
                    <ShieldCheck className="w-4 h-4 text-[#7852B2] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#1E1B24]">
                        ¿Querés cancelar, pedir devolución o ver el comprobante MP?
                      </p>
                      <p className="text-[#5A506B]">
                        Confirmá el email de contacto que usaste en la compra para validar tu identidad.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      required
                      value={verifyEmailInput}
                      onChange={(e) => setVerifyEmailInput(e.target.value)}
                      placeholder="Email de la compra"
                      className="flex-1 px-3 py-2 min-h-[38px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-lg text-xs text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                    />
                    <button
                      type="submit"
                      disabled={verifyingEmail}
                      className="px-3.5 py-2 min-h-[38px] bg-[#7852B2] text-white text-xs font-medium rounded-lg cursor-pointer"
                    >
                      {verifyingEmail ? 'Verificando...' : 'Confirmar email'}
                    </button>
                  </div>
                </form>
              )}

              {/* Actions when ownership is verified */}
              {canManageOrder && (
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  {tracking.paymentMethod === 'mercadopago' &&
                    (tracking.paymentStatus === 'paid' ||
                      tracking.paymentStatus === 'refunded' ||
                      Boolean(tracking.mpPaymentId)) && (
                      <button
                        type="button"
                        onClick={handleOpenMpReceipt}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[#E8F4FD] border border-[#CBE6F7] text-xs font-semibold text-[#007BB5] rounded-xl cursor-pointer"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>Comprobante Mercado Pago</span>
                      </button>
                    )}

                  {tracking.status === 'pendiente' && !showCancelPanel && (
                    <button
                      type="button"
                      onClick={() => setShowCancelPanel(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[#FDF1F4] border border-[#EBC7D3] text-xs font-semibold text-[#9E2A4D] rounded-xl cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>
                        {tracking.paymentMethod === 'mercadopago'
                          ? 'Cancelar y reembolsar automático'
                          : 'Cancelar pedido / solicitar devolución'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Cancel confirmation panel */}
              {canManageOrder && showCancelPanel && tracking.status === 'pendiente' && (
                <div className="p-4 bg-white border border-[#EBC7D3] rounded-xl space-y-3">
                  <p className="text-xs font-semibold text-[#1E1B24]">
                    {tracking.paymentMethod === 'mercadopago'
                      ? `Confirmar cancelación y devolución automática por Mercado Pago (${formatCurrency(tracking.total)})`
                      : `Confirmar cancelación del pedido #${tracking.orderNumber}`}
                  </p>
                  <p className="text-xs text-[#5A506B] leading-relaxed">
                    {tracking.paymentMethod === 'mercadopago'
                      ? 'Si el pago se acreditó en Mercado Pago, se devolverá automáticamente a tu cuenta y las piezas volverán al stock.'
                      : 'Se cancelará el pedido y se restaurará el stock. Si ya abonaste por transferencia o tarjeta, adjuntá el comprobante de pago para que el taller lo verifique y te devuelva el dinero.'}
                  </p>

                  {tracking.paymentMethod !== 'mercadopago' &&
                    tracking.paymentMethod !== 'cod' && (
                      <div className="space-y-2.5 pt-1">
                        <div>
                          <label className="block text-[11px] font-medium text-[#1E1B24] mb-1">
                            Alias / CBU donde recibir el reintegro (opcional)
                          </label>
                          <input
                            type="text"
                            maxLength={200}
                            value={refundBankInfo}
                            onChange={(e) => setRefundBankInfo(e.target.value)}
                            placeholder="Ej: mi.alias.mp o CBU 0000..."
                            className="w-full px-3 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-lg text-xs text-[#1E1B24]"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-lg text-xs font-medium text-[#1E1B24] cursor-pointer">
                            <Upload className="w-3.5 h-3.5 text-[#7852B2]" />
                            <span>
                              {uploadingProof
                                ? 'Subiendo...'
                                : refundProofUrl
                                  ? 'Cambiar comprobante de pago'
                                  : 'Adjuntar comprobante de pago'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleUploadProofFile}
                              disabled={uploadingProof}
                              className="sr-only"
                            />
                          </label>
                          {refundProofUrl && (
                            <span className="text-[11px] font-medium text-[#2E7D6B]">
                              Comprobante adjunto
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={processingAction}
                      onClick={() => setShowCancelPanel(false)}
                      className="px-3.5 py-2 bg-white border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-lg cursor-pointer"
                    >
                      Volver
                    </button>
                    <button
                      type="button"
                      disabled={processingAction}
                      onClick={handleCancelOrder}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9E2A4D] text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>
                        {processingAction
                          ? 'Procesando...'
                          : tracking.paymentMethod === 'mercadopago'
                            ? 'Confirmar cancelación y reembolso'
                            : 'Confirmar cancelación'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Submit refund proof on an already cancelled order */}
              {canManageOrder && needsRefundProofSubmission && (
                <form
                  onSubmit={handleSubmitRefundProof}
                  className="p-4 bg-white border border-[#E7DCF5] rounded-xl space-y-3"
                >
                  <p className="text-xs font-semibold text-[#1E1B24]">
                    Solicitar devolución previa verificación de comprobante
                  </p>
                  <p className="text-[11px] text-[#5A506B]">
                    Adjuntá la captura de tu pago y tu Alias/CBU para que verifiquemos el pago recibido y te hagamos la devolución.
                  </p>
                  <input
                    type="text"
                    maxLength={200}
                    value={refundBankInfo}
                    onChange={(e) => setRefundBankInfo(e.target.value)}
                    placeholder="Alias o CBU/CVU para reintegro"
                    className="w-full px-3 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-lg text-xs text-[#1E1B24]"
                  />
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-lg text-xs font-medium text-[#1E1B24] cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#7852B2]" />
                      <span>
                        {uploadingProof
                          ? 'Cargando...'
                          : refundProofUrl
                            ? 'Cambiar imagen'
                            : 'Subir comprobante'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadProofFile}
                        disabled={uploadingProof}
                        className="sr-only"
                      />
                    </label>
                    {refundProofUrl && (
                      <span className="text-[11px] font-medium text-[#2E7D6B]">
                        Imagen lista
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={processingAction || !refundProofUrl}
                      className="ml-auto px-4 py-2 bg-[var(--sk-primary)] disabled:bg-[#B8A4CF] text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      {processingAction ? 'Enviando...' : 'Enviar para verificación'}
                    </button>
                  </div>
                </form>
              )}

              {/* MP Receipt detail box */}
              {mpReceipt && (
                <div className="p-3.5 bg-white border border-[#CBE6F7] rounded-xl space-y-2 text-xs">
                  {mpReceipt.loading ? (
                    <p className="text-[#5A506B]">
                      Consultando comprobante en Mercado Pago...
                    </p>
                  ) : mpReceipt.error ? (
                    <p className="text-[#9E2A4D]">{mpReceipt.error}</p>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span className="text-[#5A506B]">ID Operación MP</span>
                        <span className="font-mono font-semibold text-[#1E1B24]">
                          {mpReceipt.detail?.paymentId ||
                            tracking.mpPaymentId ||
                            tracking.paymentReference}
                        </span>
                      </div>
                      {(mpReceipt.detail?.receiptUrl || tracking.mpReceiptUrl) && (
                        <a
                          href={
                            mpReceipt.detail?.receiptUrl || tracking.mpReceiptUrl
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[#007BB5] font-semibold hover:underline"
                        >
                          <span>Abrir comprobante oficial MP</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <a
                  href={buildWhatsAppUrl(
                    whatsappNumber,
                    `Hola ${brandName}! Consulto por mi pedido #${tracking.orderNumber}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7852B2] hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Consultar por WhatsApp</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
