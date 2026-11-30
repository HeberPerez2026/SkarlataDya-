import { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  MercadoPagoPaymentDetail,
  Order,
  OrderItem,
  OrderStatus,
  OrderTracking,
  PaymentMethod,
  PaymentStatus,
} from '../types';

const GUEST_ORDERS_STORAGE_KEY = 'skarlata_guest_orders_v1';

export interface GuestOrderCredential {
  orderId: string;
  orderNumber: string;
  guestAccessKey: string;
  customerEmail: string;
  createdAtIso: string;
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function deriveGuestAccessKey(
  orderNumber: string,
  email: string
): Promise<string> {
  const normalizedCode = orderNumber.trim().toUpperCase();
  const normalizedEmail = email.trim().toLowerCase();
  return sha256Hex(`${normalizedCode}:${normalizedEmail}`);
}

export function normalizeOrderCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/^#/, '');
  if (!cleaned) return '';
  return cleaned.startsWith('SK-') ? cleaned : `SK-${cleaned}`;
}

export function isValidOrderCodeFormat(code: string): boolean {
  return /^SK-[0-9A-Z]{3,21}$/.test(code);
}

export function getGuestOrderCredentials(): GuestOrderCredential[] {
  try {
    const raw = localStorage.getItem(GUEST_ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is GuestOrderCredential =>
        Boolean(item) &&
        typeof item.orderId === 'string' &&
        typeof item.orderNumber === 'string' &&
        typeof item.guestAccessKey === 'string'
    );
  } catch {
    return [];
  }
}

export function saveGuestOrderCredential(entry: GuestOrderCredential): void {
  try {
    const existing = getGuestOrderCredentials().filter(
      (e) => e.orderNumber !== entry.orderNumber
    );
    const updated = [entry, ...existing].slice(0, 25);
    localStorage.setItem(GUEST_ORDERS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota issues
  }
}

export function getGuestAccessKeyForOrderNumber(orderNumber: string): string {
  const norm = normalizeOrderCode(orderNumber);
  const found = getGuestOrderCredentials().find(
    (e) => e.orderNumber.toUpperCase() === norm
  );
  return found?.guestAccessKey || '';
}

export async function fetchOrderTrackingByCode(
  rawCode: string
): Promise<OrderTracking | null> {
  const code = normalizeOrderCode(rawCode);
  if (!isValidOrderCodeFormat(code)) {
    throw new Error(
      'Ingresá un código de operación válido (por ejemplo: SK-1234AB).'
    );
  }
  const snap = await getDoc(doc(db, 'order_tracking', code));
  if (!snap.exists()) return null;
  return {
    id: snap.id,
    ...(snap.data() as Omit<OrderTracking, 'id'>),
  };
}

export async function compressReceiptImageFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen'));
      el.src = objectUrl;
    });

    const maxDim = 1200;
    const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Error procesando el comprobante');
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (dataUrl.length > 260000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.58);
    }
    if (dataUrl.length > 345000) {
      throw new Error(
        'La imagen del comprobante es demasiado pesada. Probá con una captura más liviana.'
      );
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface CancellableOrderTarget {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  mpPaymentId?: string;
  items: OrderItem[];
  isGuest?: boolean;
}

export interface CancelOrderOutcome {
  refundedMp: boolean;
  refundId: string;
  stockRestoredCount: number;
  awaitingProofVerification: boolean;
}

export async function cancelOrderWithRefundAndStockRestore({
  order,
  user,
  guestAccessKey,
  refundProofUrl,
  refundBankInfo,
}: {
  order: CancellableOrderTarget;
  user: User | null;
  guestAccessKey?: string;
  refundProofUrl?: string;
  refundBankInfo?: string;
}): Promise<CancelOrderOutcome> {
  if (order.status === 'cancelado') {
    return {
      refundedMp: false,
      refundId: '',
      stockRestoredCount: 0,
      awaitingProofVerification: false,
    };
  }

  let refundedMp = false;
  let refundId = '';
  let refundStatus = '';
  let mpPaymentId = order.mpPaymentId || '';

  // 1. If Mercado Pago, trigger automatic refund check/execution via OAuth BEFORE cancelling in Firestore
  if (order.paymentMethod === 'mercadopago') {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (user) {
      const idToken = await user.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    } else if (guestAccessKey) {
      headers['X-Guest-Key'] = guestAccessKey;
    } else {
      throw new Error(
        'Falta validar tu identidad o email del pedido para procesar el reembolso automático.'
      );
    }

    const resp = await fetch('/api/mercadopago/refund', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        orderId: order.id,
        orderNumber: order.orderNumber,
        guestAccessKey: guestAccessKey || '',
        mpPaymentId: order.mpPaymentId || '',
      }),
    });

    const data = (await resp.json()) as {
      refunded?: boolean;
      noApprovedPayment?: boolean;
      refundId?: string;
      refundStatus?: string;
      mpPaymentId?: string;
      error?: string;
    };

    if (!resp.ok || (!data.refunded && !data.noApprovedPayment)) {
      throw new Error(
        data.error ||
          'No se pudo procesar la devolución automática en Mercado Pago.'
      );
    }

    if (data.refunded) {
      refundedMp = true;
      refundId = data.refundId || '';
      refundStatus = data.refundStatus || 'approved';
      mpPaymentId = data.mpPaymentId || mpPaymentId;
    }
  }

  const cleanProofUrl = (refundProofUrl || '').trim().slice(0, 350000);
  const cleanBankInfo = (refundBankInfo || '').trim().slice(0, 200);
  const hasCustomerProof = Boolean(cleanProofUrl);

  // 2. Atomically cancel the order, sync order_tracking projection, and restore inventory
  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', order.id);
  const trackingRef = doc(db, 'order_tracking', order.orderNumber);
  const trackingSnap = await getDoc(trackingRef);

  const orderUpdate: Record<string, unknown> = {
    status: 'cancelado',
    updatedAt: serverTimestamp(),
  };

  const trackingUpdate: Record<string, unknown> = {
    status: 'cancelado',
    updatedAt: serverTimestamp(),
  };

  if (refundedMp) {
    orderUpdate.paymentStatus = 'refunded';
    orderUpdate.refundId = refundId.slice(0, 64);
    orderUpdate.refundStatus = refundStatus.slice(0, 40);
    orderUpdate.refundVerificationStatus = 'approved';
    orderUpdate.refundedAt = serverTimestamp();

    trackingUpdate.paymentStatus = 'refunded';
    trackingUpdate.refundId = refundId.slice(0, 64);
    trackingUpdate.refundStatus = refundStatus.slice(0, 40);
    trackingUpdate.refundVerificationStatus = 'approved';
    trackingUpdate.refundedAt = serverTimestamp();

    if (mpPaymentId) {
      orderUpdate.mpPaymentId = mpPaymentId.slice(0, 64);
      trackingUpdate.mpPaymentId = mpPaymentId.slice(0, 64);
    }
  } else if (hasCustomerProof) {
    orderUpdate.refundVerificationStatus = 'pending_verification';
    orderUpdate.refundProofUrl = cleanProofUrl;
    if (cleanBankInfo) {
      orderUpdate.refundBankInfo = cleanBankInfo;
    }
    orderUpdate.refundRequestedAt = serverTimestamp();

    trackingUpdate.refundVerificationStatus = 'pending_verification';
  }

  batch.update(orderRef, orderUpdate);
  if (trackingSnap.exists()) {
    batch.update(trackingRef, trackingUpdate);
  }

  const qtyByProduct = new Map<string, number>();
  for (const item of order.items || []) {
    if (!item.productId) continue;
    qtyByProduct.set(
      item.productId,
      (qtyByProduct.get(item.productId) || 0) +
        Math.max(1, Number(item.quantity) || 1)
    );
  }

  let stockRestoredCount = 0;
  for (const [productId, qty] of qtyByProduct.entries()) {
    const prodRef = doc(db, 'products', productId);
    const prodSnap = await getDoc(prodRef);
    if (prodSnap.exists()) {
      const currentStock = Number(prodSnap.data().stock || 0);
      const currentSales = Number(prodSnap.data().salesCount || 0);
      const boundedRestore = Math.min(50, qty);
      batch.update(prodRef, {
        stock: currentStock + boundedRestore,
        salesCount: Math.max(0, currentSales - boundedRestore),
        updatedAt: serverTimestamp(),
      });
      stockRestoredCount += boundedRestore;
    }
  }

  await batch.commit();

  return {
    refundedMp,
    refundId,
    stockRestoredCount,
    awaitingProofVerification: !refundedMp && hasCustomerProof,
  };
}

export async function submitRefundProofForCancelledOrder({
  orderId,
  orderNumber,
  refundProofUrl,
  refundBankInfo,
}: {
  orderId: string;
  orderNumber: string;
  refundProofUrl: string;
  refundBankInfo: string;
}): Promise<void> {
  const cleanProof = refundProofUrl.trim().slice(0, 350000);
  const cleanBank = refundBankInfo.trim().slice(0, 200);
  if (!cleanProof) {
    throw new Error(
      'Adjuntá la imagen del comprobante de pago para solicitar la devolución.'
    );
  }

  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', orderId);
  const trackingRef = doc(db, 'order_tracking', orderNumber);
  const trackingSnap = await getDoc(trackingRef);

  batch.update(orderRef, {
    refundVerificationStatus: 'pending_verification',
    refundProofUrl: cleanProof,
    refundBankInfo: cleanBank,
    refundRequestedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (trackingSnap.exists()) {
    batch.update(trackingRef, {
      refundVerificationStatus: 'pending_verification',
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

export async function adminVerifyAndCompleteManualRefund({
  order,
  decision,
  adminNote,
  adminRefundReceiptUrl,
  refundReference,
}: {
  order: Order;
  decision: 'approved' | 'rejected';
  adminNote?: string;
  adminRefundReceiptUrl?: string;
  refundReference?: string;
}): Promise<void> {
  const cleanNote = (adminNote || '').trim().slice(0, 300);
  const cleanReceipt = (adminRefundReceiptUrl || '').trim().slice(0, 350000);
  const cleanRef = (
    refundReference || `DEV-${Date.now().toString(36).toUpperCase()}`
  )
    .trim()
    .slice(0, 64);

  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', order.id);
  const trackingRef = doc(db, 'order_tracking', order.orderNumber);
  const trackingSnap = await getDoc(trackingRef);

  if (decision === 'approved') {
    const orderUpdate: Record<string, unknown> = {
      status: 'cancelado',
      paymentStatus: 'refunded',
      refundVerificationStatus: 'approved',
      refundId: cleanRef,
      refundStatus: 'approved',
      refundedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanNote) orderUpdate.refundAdminNote = cleanNote;
    if (cleanReceipt) orderUpdate.adminRefundReceiptUrl = cleanReceipt;

    batch.update(orderRef, orderUpdate);

    if (trackingSnap.exists()) {
      batch.update(trackingRef, {
        status: 'cancelado',
        paymentStatus: 'refunded',
        refundVerificationStatus: 'approved',
        refundId: cleanRef,
        refundStatus: 'approved',
        ...(cleanNote ? { refundAdminNote: cleanNote } : {}),
        refundedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Restore inventory if the order was not yet cancelled
    if (order.status !== 'cancelado') {
      const qtyByProduct = new Map<string, number>();
      for (const item of order.items || []) {
        if (!item.productId) continue;
        qtyByProduct.set(
          item.productId,
          (qtyByProduct.get(item.productId) || 0) +
            Math.max(1, Number(item.quantity) || 1)
        );
      }
      for (const [productId, qty] of qtyByProduct.entries()) {
        const prodRef = doc(db, 'products', productId);
        const prodSnap = await getDoc(prodRef);
        if (prodSnap.exists()) {
          const currentStock = Number(prodSnap.data().stock || 0);
          const currentSales = Number(prodSnap.data().salesCount || 0);
          const boundedRestore = Math.min(50, qty);
          batch.update(prodRef, {
            stock: currentStock + boundedRestore,
            salesCount: Math.max(0, currentSales - boundedRestore),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
  } else {
    batch.update(orderRef, {
      refundVerificationStatus: 'rejected',
      refundAdminNote:
        cleanNote ||
        'No pudimos verificar el comprobante enviado. Adjuntá una captura legible para continuar.',
      updatedAt: serverTimestamp(),
    });
    if (trackingSnap.exists()) {
      batch.update(trackingRef, {
        refundVerificationStatus: 'rejected',
        refundAdminNote:
          cleanNote ||
          'No pudimos verificar el comprobante enviado. Adjuntá una captura legible para continuar.',
        updatedAt: serverTimestamp(),
      });
    }
  }

  await batch.commit();
}

export async function fetchMercadoPagoPaymentDetails(
  user: User | null,
  orderId: string,
  paymentId = '',
  collectionName: 'orders' | 'workshop_orders' = 'orders',
  guestCreds?: { orderNumber: string; guestAccessKey: string }
): Promise<MercadoPagoPaymentDetail> {
  const headers: Record<string, string> = {};
  if (user) {
    const idToken = await user.getIdToken();
    headers.Authorization = `Bearer ${idToken}`;
  } else if (guestCreds?.guestAccessKey) {
    headers['X-Guest-Key'] = guestCreds.guestAccessKey;
  } else {
    throw new Error('Iniciá sesión o validá el pedido para ver el comprobante.');
  }

  const params = new URLSearchParams({
    orderId,
    paymentId,
    collection: collectionName,
  });
  if (guestCreds?.orderNumber) {
    params.set('orderNumber', guestCreds.orderNumber);
  }

  const resp = await fetch(`/api/mercadopago/payment-details?${params.toString()}`, {
    headers,
  });
  const data = (await resp.json()) as MercadoPagoPaymentDetail & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(
      data.error || 'No pudimos consultar el comprobante en Mercado Pago.'
    );
  }
  return data;
}

export async function requestWorkshopOrderMpRefund({
  orderId,
  mpPaymentId,
  user,
}: {
  orderId: string;
  mpPaymentId?: string;
  user: User;
}): Promise<{
  refundId: string;
  refundStatus: string;
  mpPaymentId: string;
}> {
  const idToken = await user.getIdToken();
  const resp = await fetch('/api/mercadopago/refund', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      orderId,
      mpPaymentId: mpPaymentId || '',
      orderCollection: 'workshop_orders',
    }),
  });

  const data = (await resp.json()) as {
    refunded?: boolean;
    refundId?: string;
    refundStatus?: string;
    mpPaymentId?: string;
    error?: string;
  };

  if (!resp.ok || !data.refunded) {
    throw new Error(
      data.error ||
        'No se pudo procesar la devolución automática en Mercado Pago.'
    );
  }

  return {
    refundId: data.refundId || '',
    refundStatus: data.refundStatus || 'approved',
    mpPaymentId: data.mpPaymentId || mpPaymentId || '',
  };
}
