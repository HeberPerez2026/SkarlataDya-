import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadFirebaseConfig(): {
  projectId: string;
  firestoreDatabaseId: string;
} {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        projectId: string;
        firestoreDatabaseId: string;
      };
    }
  }
  throw new Error('No se encontró firebase-applet-config.json');
}

const firebaseConfig = loadFirebaseConfig();
const BOOTSTRAPPED_SUPERADMIN_EMAIL = 'turok2soe@gmail.com';

export function getAppBaseUrl(req?: Request): string {
  const configured = (process.env.APP_URL || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }

  if (req) {
    const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
    const host = Array.isArray(rawHost)
      ? rawHost[0]
      : typeof rawHost === 'string'
        ? rawHost.split(',')[0].trim()
        : '';

    if (host) {
      const rawProto = req.headers['x-forwarded-proto'];
      const protoHeader = Array.isArray(rawProto)
        ? rawProto[0]
        : typeof rawProto === 'string'
          ? rawProto.split(',')[0].trim()
          : '';
      const proto =
        protoHeader ||
        (host.startsWith('localhost') || host.startsWith('127.0.0.1')
          ? 'http'
          : 'https');
      return `${proto}://${host}`.replace(/\/+$/, '');
    }
  }

  const vercelProdUrl = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  if (vercelProdUrl) {
    return `https://${vercelProdUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }

  const vercelUrl = (process.env.VERCEL_URL || '').trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }

  const port = Number(process.env.PORT) || 3000;
  return `http://localhost:${port}`;
}

export function getCallbackUrl(req?: Request): string {
  return `${getAppBaseUrl(req)}/auth/mercadopago/callback`;
}

// ------------------------------------------------------------------
// Firebase ID Token Cryptographic Verification (Zero IAM Required)
// ------------------------------------------------------------------
interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthedRequest extends Request {
  firebaseUser?: VerifiedFirebaseUser;
}

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('No se pudieron obtener certificados de Firebase Auth');
  }

  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    '='
  );
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as Record<
    string,
    unknown
  >;
}

async function verifyFirebaseBearerToken(
  authHeader: string | undefined
): Promise<VerifiedFirebaseUser> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Token de autorización requerido');
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Formato de token inválido');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw new Error('Algoritmo de firma inválido');
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Certificado de firma no encontrado');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const sigBuf = Buffer.from(
    sigB64.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  );
  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error('Firma del token inválida');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (
    payload.aud !== firebaseConfig.projectId ||
    payload.iss !== expectedIss ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.sub !== 'string' ||
    !payload.sub
  ) {
    throw new Error('Token expirado o inválido para este proyecto');
  }

  const email = typeof payload.email === 'string' ? payload.email : '';
  const emailVerified = payload.email_verified === true;
  if (!email || !emailVerified) {
    throw new Error('Cuenta de Google sin correo verificado');
  }

  return {
    uid: payload.sub,
    email: email.toLowerCase(),
    emailVerified,
  };
}

async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    req.firebaseUser = await verifyFirebaseBearerToken(req.headers.authorization);
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'No autorizado',
    });
  }
}

async function isUserAdminInFirestore(
  authHeader: string,
  user: VerifiedFirebaseUser
): Promise<boolean> {
  if (user.email === BOOTSTRAPPED_SUPERADMIN_EMAIL) {
    return true;
  }
  const token = authHeader.slice(7).trim();
  const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/admins/${encodeURIComponent(user.uid)}`;
  const fsResp = await fetch(fsUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!fsResp.ok) {
    return false;
  }
  const fsDoc = (await fsResp.json()) as {
    fields?: { active?: { booleanValue?: boolean } };
  };
  return fsDoc.fields?.active?.booleanValue === true;
}

async function isRegularAdminOnlyInFirestore(
  authHeader: string,
  user: VerifiedFirebaseUser
): Promise<boolean> {
  if (user.email === BOOTSTRAPPED_SUPERADMIN_EMAIL) {
    return false;
  }
  const token = authHeader.slice(7).trim();
  const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/admins/${encodeURIComponent(user.uid)}`;
  const fsResp = await fetch(fsUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!fsResp.ok) {
    return false;
  }
  const fsDoc = (await fsResp.json()) as {
    fields?: {
      active?: { booleanValue?: boolean };
      role?: { stringValue?: string };
    };
  };
  return (
    fsDoc.fields?.active?.booleanValue === true &&
    fsDoc.fields?.role?.stringValue === 'admin'
  );
}

interface FirestoreOrderSnapshot {
  id: string;
  userId: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference: string;
  mpPaymentId: string;
  total: number;
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

async function verifyGuestOrderAccess(
  orderNumberRaw: string,
  guestAccessKeyRaw: string
): Promise<FirestoreOrderSnapshot | null> {
  const orderNumber = orderNumberRaw.trim().toUpperCase();
  const guestAccessKey = guestAccessKeyRaw.trim();
  if (
    !/^SK-[0-9A-Z]{3,21}$/.test(orderNumber) ||
    guestAccessKey.length < 32 ||
    guestAccessKey.length > 128
  ) {
    return null;
  }

  const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/order_tracking/${encodeURIComponent(orderNumber)}`;
  try {
    const resp = await fetch(fsUrl);
    if (!resp.ok) return null;
    const fsDoc = (await resp.json()) as {
      fields?: Record<
        string,
        {
          stringValue?: string;
          booleanValue?: boolean;
          integerValue?: string;
          doubleValue?: number;
        }
      >;
    };
    const f = fsDoc.fields || {};
    if (f.isGuest?.booleanValue !== true) return null;
    const storedHash = f.guestVerifyHash?.stringValue || '';
    if (!storedHash || storedHash.length < 32) return null;

    const candidateHash = sha256Hex(guestAccessKey);
    const a = Buffer.from(candidateHash, 'utf8');
    const b = Buffer.from(storedHash, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const rawTotal =
      typeof f.total?.doubleValue === 'number'
        ? f.total.doubleValue
        : Number(f.total?.integerValue || 0);

    return {
      id: f.orderId?.stringValue || '',
      userId: f.userId?.stringValue || '',
      orderNumber,
      status: f.status?.stringValue || '',
      paymentMethod: f.paymentMethod?.stringValue || '',
      paymentStatus: f.paymentStatus?.stringValue || '',
      paymentReference: f.paymentReference?.stringValue || '',
      mpPaymentId: f.mpPaymentId?.stringValue || '',
      total: rawTotal,
    };
  } catch {
    return null;
  }
}

async function fetchAuthorizedOrderFromFirestore(
  authHeader: string,
  user: VerifiedFirebaseUser,
  orderId: string,
  orderCollection: 'orders' | 'workshop_orders' = 'orders'
): Promise<{
  order: FirestoreOrderSnapshot | null;
  isAdmin: boolean;
  forbidden: boolean;
}> {
  const safeCollection =
    orderCollection === 'workshop_orders' ? 'workshop_orders' : 'orders';
  const isAdmin = await isUserAdminInFirestore(authHeader, user);
  const token = authHeader.slice(7).trim();
  const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${safeCollection}/${encodeURIComponent(orderId)}`;
  const fsResp = await fetch(fsUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (fsResp.status === 403) {
    return { order: null, isAdmin, forbidden: true };
  }
  if (!fsResp.ok) {
    return { order: null, isAdmin, forbidden: false };
  }
  const fsDoc = (await fsResp.json()) as {
    fields?: Record<
      string,
      {
        stringValue?: string;
        integerValue?: string;
        doubleValue?: number;
      }
    >;
  };
  const f = fsDoc.fields || {};
  const ownerId = f.userId?.stringValue || '';
  if (!isAdmin && ownerId !== user.uid) {
    return { order: null, isAdmin, forbidden: true };
  }
  const rawTotal =
    typeof f.total?.doubleValue === 'number'
      ? f.total.doubleValue
      : typeof f.amount?.doubleValue === 'number'
        ? f.amount.doubleValue
        : Number(f.total?.integerValue || f.amount?.integerValue || 0);

  return {
    order: {
      id: orderId,
      userId: ownerId,
      orderNumber: f.orderNumber?.stringValue || '',
      status: f.status?.stringValue || '',
      paymentMethod: f.paymentMethod?.stringValue || '',
      paymentStatus: f.paymentStatus?.stringValue || '',
      paymentReference: f.paymentReference?.stringValue || '',
      mpPaymentId: f.mpPaymentId?.stringValue || '',
      total: rawTotal,
    },
    isAdmin,
    forbidden: false,
  };
}

interface FirestoreFieldValue {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
}

async function fetchFirestoreDocument(
  authHeader: string,
  collectionName: string,
  docId: string
): Promise<Record<string, FirestoreFieldValue> | null> {
  const token = authHeader.slice(7).trim();
  const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const fsResp = await fetch(fsUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!fsResp.ok) return null;
  const fsDoc = (await fsResp.json()) as {
    fields?: Record<string, FirestoreFieldValue>;
  };
  return fsDoc.fields || null;
}

async function verifyMpPaymentStillApproved(
  authHeader: string,
  mpPaymentId: string
): Promise<boolean> {
  if (!/^\d{5,20}$/.test(mpPaymentId)) return false;
  const seller = await resolveSellerConnection(authHeader);
  if (!seller?.accessToken) return false;
  try {
    const payResp = await fetch(
      `https://api.mercadopago.com/v1/payments/${mpPaymentId}`,
      { headers: { Authorization: `Bearer ${seller.accessToken}` } }
    );
    if (!payResp.ok) return false;
    const pay = (await payResp.json()) as MercadoPagoPaymentApiResponse;
    return pay.status === 'approved';
  } catch {
    return false;
  }
}

async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const user = await verifyFirebaseBearerToken(authHeader);
    req.firebaseUser = user;

    const ok = await isUserAdminInFirestore(authHeader!, user);
    if (!ok) {
      res.status(403).json({ error: 'Se requiere rol de administrador activo' });
      return;
    }

    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'No autorizado',
    });
  }
}

async function requireRegularAdminOnly(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const user = await verifyFirebaseBearerToken(authHeader);
    req.firebaseUser = user;

    const ok = await isRegularAdminOnlyInFirestore(authHeader!, user);
    if (!ok) {
      res.status(403).json({
        error:
          'La cuenta Superadmin no puede modificar ni vincular datos de cobro ni Mercado Pago de los administradores.',
      });
      return;
    }

    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'No autorizado',
    });
  }
}

// ------------------------------------------------------------------
// Mercado Pago OAuth State Signing & Sealed Token Persistence
// ------------------------------------------------------------------
interface MercadoPagoSellerConnection {
  accessToken: string;
  refreshToken: string;
  sellerId: string;
  nickname: string;
  expiresAt: number;
}

interface SignedOAuthState {
  uid: string;
  redirectUri: string;
  exp: number;
  nonce: string;
}

interface VerifiedMpPaymentInfo {
  approved: boolean;
  status: string;
  statusDetail: string;
  paymentId: string;
  receiptUrl: string;
  paymentMethodType: string;
  last4: string;
  transactionAmount: number;
  dateApproved: string;
}

interface MercadoPagoPaymentApiResponse {
  id: number;
  status: string;
  status_detail?: string;
  external_reference?: string;
  payment_method_id?: string;
  payment_type_id?: string;
  transaction_amount?: number;
  date_approved?: string;
  date_created?: string;
  card?: {
    last_four_digits?: string;
  };
  payer?: {
    email?: string;
  };
  transaction_details?: {
    external_resource_url?: string;
  };
  refunds?: {
    id?: number | string;
    status?: string;
    amount?: number;
    date_created?: string;
  }[];
}

function mapMpPaymentToResult(
  pay: MercadoPagoPaymentApiResponse
): VerifiedMpPaymentInfo {
  const methodLabel = [pay.payment_method_id, pay.payment_type_id]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 60);
  const rawReceipt = pay.transaction_details?.external_resource_url || '';
  const safeReceipt = rawReceipt.startsWith('https://')
    ? rawReceipt.slice(0, 500)
    : '';
  return {
    approved: pay.status === 'approved',
    status: pay.status,
    statusDetail: pay.status_detail || '',
    paymentId: String(pay.id),
    receiptUrl: safeReceipt,
    paymentMethodType: methodLabel,
    last4: pay.card?.last_four_digits || '',
    transactionAmount: Number(pay.transaction_amount) || 0,
    dateApproved: pay.date_approved || pay.date_created || '',
  };
}

let memorySeller: MercadoPagoSellerConnection | null = null;
const verifiedPaymentsByOrderId = new Map<string, VerifiedMpPaymentInfo>();

function getMpCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = (process.env.MERCADOPAGO_CLIENT_ID || '').trim();
  const clientSecret = (process.env.MERCADOPAGO_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function signOAuthState(payload: SignedOAuthState, secret: string): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyOAuthState(
  stateToken: string,
  secret: string
): SignedOAuthState | null {
  const parts = stateToken.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as SignedOAuthState;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.redirectUri !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function deriveSealKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret).digest();
}

function sealSellerConnection(
  conn: MercadoPagoSellerConnection,
  secret: string
): string {
  const iv = crypto.randomBytes(12);
  const key = deriveSealKey(secret);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(conn), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function unsealSellerConnection(
  sealed: string,
  secret: string
): MercadoPagoSellerConnection | null {
  try {
    const parts = sealed.split('.');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const encrypted = Buffer.from(parts[2], 'base64url');
    const key = deriveSealKey(secret);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(decrypted) as MercadoPagoSellerConnection;
    if (!parsed || typeof parsed.accessToken !== 'string' || !parsed.accessToken) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function loadSellerFromFirestoreIntegration(
  authHeader: string | undefined
): Promise<MercadoPagoSellerConnection | null> {
  const creds = getMpCredentials();
  if (!creds) return null;

  const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/integrations/mercadopago`;
  const headers: Record<string, string> = {};
  if (authHeader && authHeader.startsWith('Bearer ')) {
    headers.Authorization = `Bearer ${authHeader.slice(7).trim()}`;
  }

  try {
    const resp = await fetch(fsUrl, { headers });
    if (!resp.ok) return null;
    const fsDoc = (await resp.json()) as {
      fields?: { sealedToken?: { stringValue?: string } };
    };
    const sealedToken = fsDoc.fields?.sealedToken?.stringValue;
    if (!sealedToken) return null;
    return unsealSellerConnection(sealedToken, creds.clientSecret);
  } catch {
    return null;
  }
}

async function loadPublicMpSiteStatus(): Promise<{
  connected: boolean;
  nickname?: string;
  sellerId?: string;
} | null> {
  const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/site_config/main`;
  try {
    const resp = await fetch(fsUrl);
    if (!resp.ok) return null;
    const fsDoc = (await resp.json()) as {
      fields?: {
        mpConnected?: { booleanValue?: boolean };
        mpNickname?: { stringValue?: string };
        mpSellerId?: { stringValue?: string };
      };
    };
    if (fsDoc.fields?.mpConnected?.booleanValue !== true) {
      return { connected: false };
    }
    return {
      connected: true,
      nickname: fsDoc.fields?.mpNickname?.stringValue || 'Mercado Pago',
      sellerId: fsDoc.fields?.mpSellerId?.stringValue || '',
    };
  } catch {
    return null;
  }
}

async function refreshSellerIfNeeded(
  seller: MercadoPagoSellerConnection
): Promise<MercadoPagoSellerConnection> {
  const creds = getMpCredentials();
  const fiveMinutes = 5 * 60 * 1000;
  if (
    Date.now() + fiveMinutes >= seller.expiresAt &&
    seller.refreshToken &&
    creds
  ) {
    try {
      const refreshResp = await fetch('https://api.mercadopago.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: creds.clientId,
          client_secret: creds.clientSecret,
          grant_type: 'refresh_token',
          refresh_token: seller.refreshToken,
        }),
      });
      if (refreshResp.ok) {
        const refreshed = (await refreshResp.json()) as {
          access_token: string;
          refresh_token?: string;
          expires_in?: number;
        };
        return {
          ...seller,
          accessToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token || seller.refreshToken,
          expiresAt: Date.now() + (refreshed.expires_in || 15552000) * 1000,
        };
      }
    } catch {
      // Fall back to existing token if refresh call transiently fails
    }
  }
  return seller;
}

async function resolveSellerConnection(
  authHeader?: string
): Promise<MercadoPagoSellerConnection | null> {
  if (memorySeller) {
    memorySeller = await refreshSellerIfNeeded(memorySeller);
    return memorySeller;
  }

  const fromFirestore = await loadSellerFromFirestoreIntegration(authHeader);
  if (fromFirestore) {
    memorySeller = await refreshSellerIfNeeded(fromFirestore);
    return memorySeller;
  }

  const directAccessToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
  if (directAccessToken) {
    return {
      accessToken: directAccessToken,
      refreshToken: '',
      sellerId: '',
      nickname: 'Mercado Pago',
      expiresAt: Date.now() + 86400000,
    };
  }

  return null;
}

export function createMpRouter(): Router {
  const router = Router();

  // Healthcheck
  router.get('/api/health', (req: Request, res: Response) => {
    res.json({
      ok: true,
      callbackUrl: getCallbackUrl(req),
      mpConfigured: Boolean(getMpCredentials()),
    });
  });

  // Mercado Pago Public Connection Status (No tokens or secrets exposed)
  router.get('/api/mercadopago/status', async (req: Request, res: Response) => {
    const creds = getMpCredentials();
    const callbackUrl = getCallbackUrl(req);

    const seller = await resolveSellerConnection(req.headers.authorization);
    if (seller) {
      res.json({
        configured: Boolean(creds),
        connected: true,
        sellerId: seller.sellerId || undefined,
        nickname: seller.nickname || 'Mercado Pago',
        callbackUrl,
        expiresAt: seller.expiresAt,
      });
      return;
    }

    const publicStatus = await loadPublicMpSiteStatus();
    res.json({
      configured: Boolean(creds),
      connected: Boolean(publicStatus?.connected),
      sellerId: publicStatus?.sellerId || undefined,
      nickname: publicStatus?.nickname || undefined,
      callbackUrl,
    });
  });

  // Regular Admin only: Generate Mercado Pago OAuth Authorization URL
  router.get(
    '/api/mercadopago/oauth/url',
    requireRegularAdminOnly,
    (req: AuthedRequest, res: Response) => {
      const creds = getMpCredentials();
      const callbackUrl = getCallbackUrl(req);
      if (!creds) {
        res.status(400).json({
          error:
            'No se detectaron MERCADOPAGO_CLIENT_ID y MERCADOPAGO_CLIENT_SECRET en el entorno del servidor (recordá redeployar en Vercel después de agregar variables).',
          callbackUrl,
        });
        return;
      }

      const state = signOAuthState(
        {
          uid: req.firebaseUser!.uid,
          redirectUri: callbackUrl,
          exp: Date.now() + 10 * 60 * 1000,
          nonce: crypto.randomBytes(8).toString('hex'),
        },
        creds.clientSecret
      );

      const params = new URLSearchParams({
        client_id: creds.clientId,
        response_type: 'code',
        platform_id: 'mp',
        state,
        redirect_uri: callbackUrl,
      });

      const url = `https://auth.mercadopago.com/authorization?${params.toString()}`;
      res.json({ url, callbackUrl });
    }
  );

  // Mercado Pago OAuth Callback (handles with or without trailing slash)
  router.get(
    ['/auth/mercadopago/callback', '/auth/mercadopago/callback/'],
    async (req: Request, res: Response) => {
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const oauthError =
        typeof req.query.error === 'string' ? req.query.error : '';

      if (oauthError) {
        res.status(400).send(`
          <html><body style="font-family:sans-serif;padding:24px;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'MP_OAUTH_ERROR', error: ${JSON.stringify(oauthError)} }, '*');
                window.close();
              }
            </script>
            <p>Autorización cancelada. Podés cerrar esta ventana.</p>
          </body></html>
        `);
        return;
      }

      const creds = getMpCredentials();
      if (!creds) {
        res
          .status(500)
          .send('<p>Mercado Pago no está configurado en el servidor.</p>');
        return;
      }

      const verifiedState = verifyOAuthState(state, creds.clientSecret);
      if (!verifiedState || !code) {
        res.status(400).send(`
          <html><body style="font-family:sans-serif;padding:24px;">
            <p>El enlace de autorización expiró o es inválido. Volvé a intentarlo desde el Panel Admin.</p>
          </body></html>
        `);
        return;
      }

      try {
        const tokenResp = await fetch('https://api.mercadopago.com/oauth/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: creds.clientId,
            client_secret: creds.clientSecret,
            grant_type: 'authorization_code',
            code,
            redirect_uri: verifiedState.redirectUri,
          }),
        });

        if (!tokenResp.ok) {
          const detail = await tokenResp.text();
          throw new Error(`Error al intercambiar código OAuth: ${detail}`);
        }

        const tokenData = (await tokenResp.json()) as {
          access_token: string;
          refresh_token?: string;
          user_id?: number | string;
          expires_in?: number;
        };

        let nickname = 'Cuenta Mercado Pago';
        let sellerId = String(tokenData.user_id || '');
        try {
          const meResp = await fetch('https://api.mercadopago.com/users/me', {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
          });
          if (meResp.ok) {
            const me = (await meResp.json()) as {
              id?: number | string;
              nickname?: string;
            };
            if (me.id) sellerId = String(me.id);
            if (me.nickname) nickname = me.nickname;
          }
        } catch {
          // Non-fatal metadata lookup
        }

        const expiresAt =
          Date.now() + (tokenData.expires_in || 15552000) * 1000;
        const connection: MercadoPagoSellerConnection = {
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token || '',
          sellerId,
          nickname,
          expiresAt,
        };
        memorySeller = connection;

        const sealedToken = sealSellerConnection(
          connection,
          creds.clientSecret
        );

        res.send(`
          <html>
            <body style="font-family:sans-serif;padding:24px;text-align:center;">
              <script>
                if (window.opener) {
                  window.opener.postMessage({
                    type: 'MP_OAUTH_SUCCESS',
                    sellerId: ${JSON.stringify(sellerId)},
                    nickname: ${JSON.stringify(nickname)},
                    expiresAt: ${JSON.stringify(expiresAt)},
                    sealedToken: ${JSON.stringify(sealedToken)}
                  }, '*');
                  window.close();
                } else {
                  window.location.href = '/';
                }
              </script>
              <p>Mercado Pago conectado correctamente. Esta ventana se cerrará automáticamente.</p>
            </body>
          </html>
        `);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Error al conectar Mercado Pago';
        res.status(500).send(`
          <html><body style="font-family:sans-serif;padding:24px;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'MP_OAUTH_ERROR', error: ${JSON.stringify(msg)} }, '*');
              }
            </script>
            <p>${msg.replace(/</g, '&lt;')}</p>
          </body></html>
        `);
      }
    }
  );

  // Regular Admin only: Disconnect Mercado Pago OAuth Seller
  router.post(
    '/api/mercadopago/oauth/disconnect',
    requireRegularAdminOnly,
    (_req: AuthedRequest, res: Response) => {
      memorySeller = null;
      verifiedPaymentsByOrderId.clear();
      res.json({ disconnected: true });
    }
  );

  // Authenticated Customer or Verified Guest: Create Mercado Pago Checkout Pro Preference
  router.post(
    '/api/mercadopago/create-preference',
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as {
        orderId?: string;
        orderNumber?: string;
        guestAccessKey?: string;
        items?: {
          title?: string;
          quantity?: number;
          unitPrice?: number;
        }[];
        shippingCost?: number;
        payer?: {
          name?: string;
          email?: string;
        };
      };

      const orderId =
        typeof body.orderId === 'string' ? body.orderId.trim() : '';
      const orderNumber =
        typeof body.orderNumber === 'string' ? body.orderNumber.trim() : '';
      const guestAccessKey =
        typeof body.guestAccessKey === 'string'
          ? body.guestAccessKey.trim()
          : typeof req.headers['x-guest-key'] === 'string'
            ? req.headers['x-guest-key'].trim()
            : '';

      const authHeader = req.headers.authorization;
      let actorUid = '';
      let actorEmail = '';

      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const user = await verifyFirebaseBearerToken(authHeader);
          actorUid = user.uid;
          actorEmail = user.email;
        } catch (err) {
          res.status(401).json({
            error: err instanceof Error ? err.message : 'No autorizado',
          });
          return;
        }
      } else {
        const guestOrder = await verifyGuestOrderAccess(
          orderNumber,
          guestAccessKey
        );
        if (!guestOrder || guestOrder.id !== orderId) {
          res.status(401).json({
            error: 'Autorización inválida para generar cobro de invitado.',
          });
          return;
        }
        actorUid = guestOrder.userId;
        actorEmail =
          typeof body.payer?.email === 'string' ? body.payer.email.trim() : '';
      }

      const seller = await resolveSellerConnection(authHeader);
      if (!seller?.accessToken) {
        res.status(409).json({
          error:
            'La tienda todavía no vinculó su cuenta de Mercado Pago por OAuth.',
        });
        return;
      }

      const rawItems = Array.isArray(body.items) ? body.items : [];
      const shippingCost = Math.max(0, Number(body.shippingCost) || 0);

      if (!orderId || !orderNumber || rawItems.length === 0) {
        res.status(400).json({ error: 'Datos de orden inválidos para cobro' });
        return;
      }

      const mpItems = rawItems.slice(0, 20).map((item, idx) => ({
        id: `item-${idx + 1}`,
        title: String(item.title || 'Producto Skarlata DyA').slice(0, 120),
        quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
        unit_price: Math.max(1, Number(item.unitPrice) || 1),
        currency_id: 'ARS',
      }));

      if (shippingCost > 0) {
        mpItems.push({
          id: 'shipping',
          title: 'Envío a domicilio',
          quantity: 1,
          unit_price: shippingCost,
          currency_id: 'ARS',
        });
      }

      const baseUrl = getAppBaseUrl(req);
      const returnBase = `${baseUrl}/mp-return?order_id=${encodeURIComponent(orderId)}`;

      try {
        const prefResp = await fetch(
          'https://api.mercadopago.com/checkout/preferences',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${seller.accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              items: mpItems,
              payer: {
                name: String(body.payer?.name || '').slice(0, 100),
                email: String(body.payer?.email || actorEmail).slice(0, 150),
              },
              external_reference: orderId,
              statement_descriptor: 'SKARLATA DYA',
              back_urls: {
                success: `${returnBase}&mp_status=approved`,
                pending: `${returnBase}&mp_status=pending`,
                failure: `${returnBase}&mp_status=failure`,
              },
              auto_return: 'approved',
              notification_url: `${baseUrl}/api/mercadopago/webhook`,
              metadata: {
                orderId,
                orderNumber,
                uid: actorUid,
              },
            }),
          }
        );

        if (!prefResp.ok) {
          const detail = await prefResp.text();
          throw new Error(`Mercado Pago rechazó la preferencia: ${detail}`);
        }

        const prefData = (await prefResp.json()) as {
          id: string;
          init_point: string;
        };

        res.json({
          preferenceId: prefData.id,
          initPoint: prefData.init_point,
        });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'No pudimos iniciar el cobro en Mercado Pago.',
        });
      }
    }
  );

  // Mercado Pago Return Popup Landing Page
  router.get(['/mp-return', '/mp-return/'], (req: Request, res: Response) => {
    const orderId =
      typeof req.query.order_id === 'string' ? req.query.order_id : '';
    const status =
      typeof req.query.status === 'string'
        ? req.query.status
        : typeof req.query.mp_status === 'string'
          ? req.query.mp_status
          : 'pending';
    const paymentId =
      typeof req.query.payment_id === 'string' ? req.query.payment_id : '';

    res.send(`
      <html>
        <body style="font-family:sans-serif;padding:24px;text-align:center;">
          <script>
            if (window.opener) {
              window.opener.postMessage({
                type: 'MP_PAYMENT_RESULT',
                orderId: ${JSON.stringify(orderId)},
                status: ${JSON.stringify(status)},
                paymentId: ${JSON.stringify(paymentId)}
              }, '*');
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
          <p>Procesando respuesta de Mercado Pago. Podés cerrar esta ventana.</p>
        </body>
      </html>
    `);
  });

  // Authenticated Customer or Verified Guest: Verify Mercado Pago Payment Status
  router.get(
    '/api/mercadopago/check-payment',
    async (req: Request, res: Response) => {
      const orderId =
        typeof req.query.orderId === 'string' ? req.query.orderId.trim() : '';
      const paymentId =
        typeof req.query.paymentId === 'string'
          ? req.query.paymentId.trim()
          : '';
      const orderNumber =
        typeof req.query.orderNumber === 'string'
          ? req.query.orderNumber.trim()
          : '';
      const guestKey =
        typeof req.headers['x-guest-key'] === 'string'
          ? req.headers['x-guest-key'].trim()
          : typeof req.query.guestKey === 'string'
            ? req.query.guestKey.trim()
            : '';

      if (!orderId) {
        res.status(400).json({ error: 'orderId requerido' });
        return;
      }

      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          await verifyFirebaseBearerToken(authHeader);
        } catch (err) {
          res.status(401).json({
            error: err instanceof Error ? err.message : 'No autorizado',
          });
          return;
        }
      } else {
        const guestOrder = await verifyGuestOrderAccess(orderNumber, guestKey);
        if (!guestOrder || guestOrder.id !== orderId) {
          res.status(401).json({ error: 'Autorización inválida' });
          return;
        }
      }

      const cached = verifiedPaymentsByOrderId.get(orderId);
      if (cached && cached.approved) {
        res.json(cached);
        return;
      }

      const seller = await resolveSellerConnection(authHeader);
      if (!seller?.accessToken) {
        res.status(409).json({ error: 'Mercado Pago no está conectado' });
        return;
      }

      try {
        if (paymentId && /^\d+$/.test(paymentId)) {
          const payResp = await fetch(
            `https://api.mercadopago.com/v1/payments/${paymentId}`,
            { headers: { Authorization: `Bearer ${seller.accessToken}` } }
          );
          if (payResp.ok) {
            const pay = (await payResp.json()) as MercadoPagoPaymentApiResponse;
            if (pay.external_reference === orderId) {
              const result = mapMpPaymentToResult(pay);
              verifiedPaymentsByOrderId.set(orderId, result);
              res.json(result);
              return;
            }
          }
        }

        const searchResp = await fetch(
          `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(
            orderId
          )}&sort=date_created&criteria=desc`,
          { headers: { Authorization: `Bearer ${seller.accessToken}` } }
        );

        if (!searchResp.ok) {
          res.json({
            approved: false,
            status: 'pending',
            statusDetail: '',
            paymentId: '',
            receiptUrl: '',
            paymentMethodType: '',
            last4: '',
            transactionAmount: 0,
            dateApproved: '',
          });
          return;
        }

        const searchData = (await searchResp.json()) as {
          results?: MercadoPagoPaymentApiResponse[];
        };

        const latest = searchData.results?.[0];
        if (!latest) {
          res.json({
            approved: false,
            status: 'pending',
            statusDetail: '',
            paymentId: '',
            receiptUrl: '',
            paymentMethodType: '',
            last4: '',
            transactionAmount: 0,
            dateApproved: '',
          });
          return;
        }

        const result = mapMpPaymentToResult(latest);
        verifiedPaymentsByOrderId.set(orderId, result);
        res.json(result);
      } catch {
        res
          .status(502)
          .json({ error: 'Error consultando estado en Mercado Pago' });
      }
    }
  );

  // Authenticated Order Owner, Verified Guest, or Admin: Inspect Linked Mercado Pago Payment Receipt Details
  router.get(
    '/api/mercadopago/payment-details',
    async (req: Request, res: Response) => {
      const orderId =
        typeof req.query.orderId === 'string' ? req.query.orderId.trim() : '';
      const queryPaymentId =
        typeof req.query.paymentId === 'string'
          ? req.query.paymentId.trim()
          : '';
      const orderCollection =
        req.query.collection === 'workshop_orders'
          ? 'workshop_orders'
          : 'orders';
      const orderNumber =
        typeof req.query.orderNumber === 'string'
          ? req.query.orderNumber.trim()
          : '';
      const guestKey =
        typeof req.headers['x-guest-key'] === 'string'
          ? req.headers['x-guest-key'].trim()
          : typeof req.query.guestKey === 'string'
            ? req.query.guestKey.trim()
            : '';

      if (!orderId) {
        res.status(400).json({ error: 'orderId requerido' });
        return;
      }

      const authHeader = req.headers.authorization;
      let order: FirestoreOrderSnapshot | null = null;

      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const user = await verifyFirebaseBearerToken(authHeader);
          const access = await fetchAuthorizedOrderFromFirestore(
            authHeader,
            user,
            orderId,
            orderCollection
          );
          if (access.forbidden) {
            res
              .status(403)
              .json({ error: 'No tenés permiso para ver este comprobante' });
            return;
          }
          order = access.order;
        } catch (err) {
          res.status(401).json({
            error: err instanceof Error ? err.message : 'No autorizado',
          });
          return;
        }
      } else if (orderCollection === 'orders') {
        const guestOrder = await verifyGuestOrderAccess(orderNumber, guestKey);
        if (guestOrder && guestOrder.id === orderId) {
          order = guestOrder;
        } else {
          res
            .status(401)
            .json({ error: 'No tenés permiso para ver este comprobante' });
          return;
        }
      } else {
        res.status(401).json({ error: 'No autorizado' });
        return;
      }

      if (!order) {
        res.status(404).json({ error: 'Pedido no encontrado' });
        return;
      }

      const seller = await resolveSellerConnection(authHeader);
      if (!seller?.accessToken) {
        res
          .status(409)
          .json({ error: 'Mercado Pago no está conectado en el servidor' });
        return;
      }

      const candidateFromRef = order.paymentReference.replace(/^MP-/, '').trim();
      const rawPaymentId =
        queryPaymentId && /^\d+$/.test(queryPaymentId)
          ? queryPaymentId
          : order.mpPaymentId && /^\d+$/.test(order.mpPaymentId)
            ? order.mpPaymentId
            : /^\d+$/.test(candidateFromRef)
              ? candidateFromRef
              : '';

      try {
        let payment: MercadoPagoPaymentApiResponse | null = null;
        if (rawPaymentId) {
          const payResp = await fetch(
            `https://api.mercadopago.com/v1/payments/${rawPaymentId}`,
            { headers: { Authorization: `Bearer ${seller.accessToken}` } }
          );
          if (payResp.ok) {
            const candidate = (await payResp.json()) as MercadoPagoPaymentApiResponse;
            if (!candidate.external_reference || candidate.external_reference === orderId) {
              payment = candidate;
            }
          }
        }

        if (!payment) {
          const searchResp = await fetch(
            `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(
              orderId
            )}&sort=date_created&criteria=desc`,
            { headers: { Authorization: `Bearer ${seller.accessToken}` } }
          );
          if (searchResp.ok) {
            const searchData = (await searchResp.json()) as {
              results?: MercadoPagoPaymentApiResponse[];
            };
            payment = searchData.results?.[0] || null;
          }
        }

        if (!payment) {
          res.json({ found: false });
          return;
        }

        const mapped = mapMpPaymentToResult(payment);
        res.json({
          found: true,
          ...mapped,
          payerEmail: payment.payer?.email || '',
          refunds: Array.isArray(payment.refunds) ? payment.refunds : [],
        });
      } catch {
        res.status(502).json({
          error: 'No pudimos obtener el comprobante desde Mercado Pago',
        });
      }
    }
  );

  // Authenticated Order Owner, Verified Guest (pending order), or Admin: Issue Automatic Mercado Pago Refund
  router.post(
    '/api/mercadopago/refund',
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as {
        orderId?: string;
        orderNumber?: string;
        guestAccessKey?: string;
        mpPaymentId?: string;
        orderCollection?: 'orders' | 'workshop_orders';
      };
      const orderId =
        typeof body.orderId === 'string' ? body.orderId.trim() : '';
      const orderNumber =
        typeof body.orderNumber === 'string' ? body.orderNumber.trim() : '';
      const guestAccessKey =
        typeof body.guestAccessKey === 'string'
          ? body.guestAccessKey.trim()
          : typeof req.headers['x-guest-key'] === 'string'
            ? req.headers['x-guest-key'].trim()
            : '';
      const orderCollection =
        body.orderCollection === 'workshop_orders'
          ? 'workshop_orders'
          : 'orders';

      if (!orderId) {
        res.status(400).json({ error: 'orderId requerido para reembolso' });
        return;
      }

      const authHeader = req.headers.authorization;
      let order: FirestoreOrderSnapshot | null = null;
      let isAdmin = false;

      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const user = await verifyFirebaseBearerToken(authHeader);
          const access = await fetchAuthorizedOrderFromFirestore(
            authHeader,
            user,
            orderId,
            orderCollection
          );
          if (access.forbidden) {
            res.status(403).json({
              error: 'No tenés permiso para cancelar ni reembolsar este pedido.',
            });
            return;
          }
          order = access.order;
          isAdmin = access.isAdmin;
        } catch (err) {
          res.status(401).json({
            error: err instanceof Error ? err.message : 'No autorizado',
          });
          return;
        }
      } else if (orderCollection === 'orders') {
        const guestOrder = await verifyGuestOrderAccess(
          orderNumber,
          guestAccessKey
        );
        if (!guestOrder || guestOrder.id !== orderId) {
          res.status(403).json({
            error: 'No tenés permiso para cancelar ni reembolsar este pedido.',
          });
          return;
        }
        order = guestOrder;
        isAdmin = false;
      } else {
        res.status(401).json({ error: 'No autorizado' });
        return;
      }

      if (!order) {
        res.status(404).json({ error: 'Pedido no encontrado.' });
        return;
      }

      if (!isAdmin && order.status !== 'pendiente') {
        res.status(403).json({
          error:
            'Solo podés cancelar automáticamente pedidos que aún están pendientes.',
        });
        return;
      }
      if (order.paymentMethod !== 'mercadopago') {
        res.status(400).json({
          error: 'Este pedido no fue abonado con Mercado Pago.',
        });
        return;
      }
      if (order.paymentStatus === 'refunded') {
        res.json({
          refunded: true,
          alreadyRefunded: true,
          refundId: '',
          refundStatus: 'approved',
          mpPaymentId: order.mpPaymentId || '',
        });
        return;
      }

      const seller = await resolveSellerConnection(authHeader);
      if (!seller?.accessToken) {
        if (order.paymentStatus !== 'paid') {
          res.json({
            refunded: false,
            noApprovedPayment: true,
            refundId: '',
            refundStatus: 'not_paid',
            mpPaymentId: '',
          });
          return;
        }
        res.status(409).json({
          error:
            'La cuenta de Mercado Pago de la tienda no está conectada para procesar la devolución.',
        });
        return;
      }

      const bodyPaymentId =
        typeof body.mpPaymentId === 'string' ? body.mpPaymentId.trim() : '';
      const refDigits = order.paymentReference.replace(/^MP-/, '').trim();
      let numericPaymentId =
        bodyPaymentId && /^\d+$/.test(bodyPaymentId)
          ? bodyPaymentId
          : order.mpPaymentId && /^\d+$/.test(order.mpPaymentId)
            ? order.mpPaymentId
            : /^\d+$/.test(refDigits)
              ? refDigits
              : '';

      if (!numericPaymentId) {
        try {
          const searchResp = await fetch(
            `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(
              orderId
            )}&sort=date_created&criteria=desc`,
            { headers: { Authorization: `Bearer ${seller.accessToken}` } }
          );
          if (searchResp.ok) {
            const searchData = (await searchResp.json()) as {
              results?: MercadoPagoPaymentApiResponse[];
            };
            const refundedPay = searchData.results?.find(
              (p) => p.status === 'refunded'
            );
            if (refundedPay?.id) {
              const firstRefund = refundedPay.refunds?.[0];
              res.json({
                refunded: true,
                alreadyRefunded: true,
                refundId: firstRefund?.id ? String(firstRefund.id) : '',
                refundStatus: firstRefund?.status || 'approved',
                mpPaymentId: String(refundedPay.id),
              });
              return;
            }
            const approvedPay = searchData.results?.find(
              (p) => p.status === 'approved'
            );
            if (approvedPay?.id) {
              numericPaymentId = String(approvedPay.id);
            }
          }
        } catch {
          // Will be handled below if still missing
        }
      }

      if (!numericPaymentId) {
        if (order.paymentStatus !== 'paid') {
          res.json({
            refunded: false,
            noApprovedPayment: true,
            refundId: '',
            refundStatus: 'not_paid',
            mpPaymentId: '',
          });
          return;
        }
        res.status(404).json({
          error:
            'No encontramos el ID numérico del pago en Mercado Pago para realizar la devolución automática.',
        });
        return;
      }

      try {
        const refundResp = await fetch(
          `https://api.mercadopago.com/v1/payments/${numericPaymentId}/refunds`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${seller.accessToken}`,
              'Content-Type': 'application/json',
              'X-Idempotency-Key': `refund-${orderId}-${numericPaymentId}`,
            },
            body: JSON.stringify({}),
          }
        );

        const refundText = await refundResp.text();
        let refundJson: {
          id?: number | string;
          status?: string;
          message?: string;
          cause?: { code?: string; description?: string }[];
        } = {};
        try {
          refundJson = JSON.parse(refundText) as typeof refundJson;
        } catch {
          // Non-JSON response
        }

        if (refundResp.ok) {
          res.json({
            refunded: true,
            refundId: String(refundJson.id || ''),
            refundStatus: String(refundJson.status || 'approved'),
            mpPaymentId: numericPaymentId,
          });
          return;
        }

        // Check if already refunded on Mercado Pago side
        const checkResp = await fetch(
          `https://api.mercadopago.com/v1/payments/${numericPaymentId}`,
          { headers: { Authorization: `Bearer ${seller.accessToken}` } }
        );
        if (checkResp.ok) {
          const payData = (await checkResp.json()) as MercadoPagoPaymentApiResponse;
          if (payData.status === 'refunded') {
            const firstRefund = payData.refunds?.[0];
            res.json({
              refunded: true,
              alreadyRefunded: true,
              refundId: firstRefund?.id ? String(firstRefund.id) : '',
              refundStatus: firstRefund?.status || 'approved',
              mpPaymentId: numericPaymentId,
            });
            return;
          }
        }

        const causeMsg =
          refundJson.cause?.[0]?.description || refundJson.message || '';
        res.status(502).json({
          error: causeMsg
            ? `Mercado Pago rechazó la devolución: ${causeMsg}`
            : 'Mercado Pago no pudo procesar el reembolso automático en este momento.',
        });
      } catch {
        res.status(502).json({
          error:
            'Error de conexión con Mercado Pago al intentar devolver el dinero.',
        });
      }
    }
  );

  // Mercado Pago IPN Webhook
  router.post('/api/mercadopago/webhook', async (req: Request, res: Response) => {
    const paymentId =
      typeof req.body?.data?.id === 'string' ||
      typeof req.body?.data?.id === 'number'
        ? String(req.body.data.id)
        : typeof req.query['data.id'] === 'string'
          ? req.query['data.id']
          : '';

    const seller = await resolveSellerConnection(undefined);
    if (paymentId && /^\d+$/.test(paymentId) && seller?.accessToken) {
      try {
        const payResp = await fetch(
          `https://api.mercadopago.com/v1/payments/${paymentId}`,
          { headers: { Authorization: `Bearer ${seller.accessToken}` } }
        );
        if (payResp.ok) {
          const pay = (await payResp.json()) as MercadoPagoPaymentApiResponse;
          if (pay.external_reference) {
            verifiedPaymentsByOrderId.set(
              pay.external_reference,
              mapMpPaymentToResult(pay)
            );
          }
        }
      } catch {
        // Ignore transient lookup errors on webhook ack
      }
    }

    res.status(200).json({ received: true });
  });

  // Authenticated & Paid-Verified Student or Admin: Retrieve Unlisted YouTube Video ID for Playback
  router.get(
    '/api/workshops/:workshopId/watch',
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const workshopId =
        typeof req.params.workshopId === 'string'
          ? req.params.workshopId.trim()
          : '';
      if (!workshopId || !/^[a-zA-Z0-9_\-]{1,128}$/.test(workshopId)) {
        res.status(400).json({ error: 'Capacitación inválida' });
        return;
      }

      const authHeader = req.headers.authorization!;
      const user = req.firebaseUser!;

      try {
        const isAdmin = await isUserAdminInFirestore(authHeader, user);
        let authorized = isAdmin;

        if (!authorized) {
          // 1. Check single-workshop enrollment
          const enrollmentDoc = await fetchFirestoreDocument(
            authHeader,
            'workshop_enrollments',
            `${user.uid}__${workshopId}`
          );
          if (enrollmentDoc?.status?.stringValue === 'active') {
            const source = enrollmentDoc.source?.stringValue || '';
            if (source === 'mercadopago') {
              const mpId = enrollmentDoc.mpPaymentId?.stringValue || '';
              authorized = await verifyMpPaymentStillApproved(authHeader, mpId);
            } else {
              authorized = source === 'transfer' || source === 'admin';
            }
          }
        }

        if (!authorized) {
          // 2. Check active community membership + includedInMembership flag
          const [membershipDoc, workshopDoc] = await Promise.all([
            fetchFirestoreDocument(authHeader, 'workshop_memberships', user.uid),
            fetchFirestoreDocument(authHeader, 'workshops', workshopId),
          ]);
          const expiresRaw = membershipDoc?.expiresAt?.timestampValue || '';
          const expiresMs = expiresRaw ? Date.parse(expiresRaw) : 0;
          const isIncluded =
            workshopDoc?.includedInMembership?.booleanValue === true;

          if (
            membershipDoc?.status?.stringValue === 'active' &&
            expiresMs > Date.now() &&
            isIncluded
          ) {
            const source = membershipDoc.source?.stringValue || '';
            if (source === 'mercadopago') {
              const mpId = membershipDoc.mpPaymentId?.stringValue || '';
              authorized = await verifyMpPaymentStillApproved(authHeader, mpId);
            } else {
              authorized = source === 'transfer' || source === 'admin';
            }
          }
        }

        if (!authorized) {
          res.status(403).json({
            error:
              'Necesitás comprar esta capacitación o tener una membresía activa para ver el video.',
          });
          return;
        }

        const secretDoc = await fetchFirestoreDocument(
          authHeader,
          'workshop_secrets',
          workshopId
        );
        const youtubeVideoId = secretDoc?.youtubeVideoId?.stringValue || '';
        if (!youtubeVideoId) {
          res.status(404).json({
            error:
              'Todavía no se cargó el enlace del video oculto para esta capacitación.',
          });
          return;
        }

        res.json({
          watchAccess: true,
          workshopId,
          youtubeVideoId,
        });
      } catch {
        res.status(502).json({
          error: 'No pudimos verificar el acceso al video de capacitación.',
        });
      }
    }
  );

  return router;
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(createMpRouter());
  return app;
}
