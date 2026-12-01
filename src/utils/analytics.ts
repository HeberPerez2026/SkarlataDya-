import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { AnalyticsEventType, Product } from '../types';

const SESSION_ID_KEY = 'sk_visitor_session_v1';
const PAGE_VIEW_LOGGED_KEY = 'sk_pv_logged_v1';
const PRODUCT_VIEW_PREFIX = 'sk_prodv_v1_';

function sanitizeIdPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function getOrCreateVisitorSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? sanitizeIdPart(crypto.randomUUID())
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const sessionId = `vis_${rand}`.slice(0, 64);
    sessionStorage.setItem(SESSION_ID_KEY, sessionId);
    return sessionId;
  } catch {
    return `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

async function recordAnalyticsEvent(params: {
  eventType: AnalyticsEventType;
  productId?: string;
  productName?: string;
  category?: string;
}): Promise<void> {
  try {
    const now = new Date();
    const sessionId = getOrCreateVisitorSessionId();
    await addDoc(collection(db, 'analytics_events'), {
      sessionId,
      eventType: params.eventType,
      productId: (params.productId || '').slice(0, 128),
      productName: (params.productName || '').slice(0, 120),
      category: (params.category || '').slice(0, 40),
      hourOfDay: now.getHours(),
      dayOfWeek: now.getDay(),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Telemetry is best-effort and must never interrupt shopping
  }
}

export function trackStorePageViewOnce(): void {
  try {
    if (sessionStorage.getItem(PAGE_VIEW_LOGGED_KEY) === '1') return;
    sessionStorage.setItem(PAGE_VIEW_LOGGED_KEY, '1');
  } catch {
    // Proceed cleanly even if sessionStorage is restricted
  }
  void recordAnalyticsEvent({ eventType: 'page_view' });
}

export function trackProductViewOncePerSession(product: Product): void {
  const key = `${PRODUCT_VIEW_PREFIX}${product.id}`;
  try {
    if (sessionStorage.getItem(key) === '1') return;
    sessionStorage.setItem(key, '1');
  } catch {
    // Ignore storage unavailability
  }
  void recordAnalyticsEvent({
    eventType: 'product_view',
    productId: product.id,
    productName: product.name,
    category: product.category,
  });
}

export function trackAddToCartEvent(product: Product): void {
  void recordAnalyticsEvent({
    eventType: 'add_to_cart',
    productId: product.id,
    productName: product.name,
    category: product.category,
  });
}
