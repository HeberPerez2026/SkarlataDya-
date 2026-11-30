import { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { MercadoPagoPaymentDetail, Order } from '../types';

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

export interface CancelOrderOutcome {
  refundedMp: boolean;
  refundId: string;
  stockRestoredCount: number;
}

export async function cancelOrderWithRefundAndStockRestore({
  order,
  user,
}: {
  order: Order;
  user: User;
}): Promise<CancelOrderOutcome> {
  if (order.status === 'cancelado') {
    return { refundedMp: false, refundId: '', stockRestoredCount: 0 };
  }

  let refundedMp = false;
  let refundId = '';
  let refundStatus = '';
  let mpPaymentId = order.mpPaymentId || '';

  // 1. If paid via Mercado Pago, trigger automatic refund BEFORE cancelling in Firestore
  if (order.paymentMethod === 'mercadopago' && order.paymentStatus === 'paid') {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/mercadopago/refund', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        orderId: order.id,
        mpPaymentId: order.mpPaymentId || '',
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

    refundedMp = true;
    refundId = data.refundId || '';
    refundStatus = data.refundStatus || 'approved';
    mpPaymentId = data.mpPaymentId || mpPaymentId;
  }

  // 2. Atomically cancel the order and restore inventory for all existing products
  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', order.id);

  const orderUpdate: Record<string, unknown> = {
    status: 'cancelado',
    updatedAt: serverTimestamp(),
  };

  if (refundedMp) {
    orderUpdate.paymentStatus = 'refunded';
    orderUpdate.refundId = refundId.slice(0, 64);
    orderUpdate.refundStatus = refundStatus.slice(0, 40);
    orderUpdate.refundedAt = serverTimestamp();
    if (mpPaymentId) {
      orderUpdate.mpPaymentId = mpPaymentId.slice(0, 64);
    }
  }

  batch.update(orderRef, orderUpdate);

  // Aggregate quantities per productId in case cart had multiple color/custom variants of same product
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
  };
}

export async function fetchMercadoPagoPaymentDetails(
  user: User,
  orderId: string,
  paymentId = '',
  collectionName: 'orders' | 'workshop_orders' = 'orders'
): Promise<MercadoPagoPaymentDetail> {
  const idToken = await user.getIdToken();
  const resp = await fetch(
    `/api/mercadopago/payment-details?orderId=${encodeURIComponent(
      orderId
    )}&paymentId=${encodeURIComponent(paymentId)}&collection=${encodeURIComponent(collectionName)}`,
    {
      headers: { Authorization: `Bearer ${idToken}` },
    }
  );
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
