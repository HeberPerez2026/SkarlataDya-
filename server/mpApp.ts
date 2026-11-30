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

async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const user = await verifyFirebaseBearerToken(authHeader);
    req.firebaseUser = user;

    if (user.email === BOOTSTRAPPED_SUPERADMIN_EMAIL) {
      next();
      return;
    }

    const token = authHeader!.slice(7).trim();
    const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/admins/${encodeURIComponent(user.uid)}`;
    const fsResp = await fetch(fsUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!fsResp.ok) {
      res.status(403).json({ error: 'Se requiere rol de administrador activo' });
      return;
    }
    const fsDoc = (await fsResp.json()) as {
      fields?: { active?: { booleanValue?: boolean } };
    };
    if (fsDoc.fields?.active?.booleanValue !== true) {
      res.status(403).json({ error: 'Cuenta administradora pausada' });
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

let memorySeller: MercadoPagoSellerConnection | null = null;
const verifiedPaymentsByOrderId = new Map<
  string,
  { approved: boolean; status: string; statusDetail: string; paymentId: string }
>();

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
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const creds = getMpCredentials();
  if (!creds) return null;

  const token = authHeader.slice(7).trim();
  const fsUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/integrations/mercadopago`;

  try {
    const resp = await fetch(fsUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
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

  // Admin-only: Generate Mercado Pago OAuth Authorization URL
  router.get(
    '/api/mercadopago/oauth/url',
    requireAdmin,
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

  // Admin-only: Disconnect Mercado Pago OAuth Seller
  router.post(
    '/api/mercadopago/oauth/disconnect',
    requireAdmin,
    (_req: AuthedRequest, res: Response) => {
      memorySeller = null;
      res.json({ disconnected: true });
    }
  );

  // Authenticated Customer: Create Mercado Pago Checkout Pro Preference
  router.post(
    '/api/mercadopago/create-preference',
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const seller = await resolveSellerConnection(req.headers.authorization);
      if (!seller?.accessToken) {
        res.status(409).json({
          error:
            'La tienda todavía no vinculó su cuenta de Mercado Pago por OAuth.',
        });
        return;
      }

      const body = req.body as {
        orderId?: string;
        orderNumber?: string;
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
                email: String(
                  body.payer?.email || req.firebaseUser!.email
                ).slice(0, 150),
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
                uid: req.firebaseUser!.uid,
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

  // Authenticated Customer: Verify Mercado Pago Payment Status
  router.get(
    '/api/mercadopago/check-payment',
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const orderId =
        typeof req.query.orderId === 'string' ? req.query.orderId.trim() : '';
      const paymentId =
        typeof req.query.paymentId === 'string'
          ? req.query.paymentId.trim()
          : '';

      if (!orderId) {
        res.status(400).json({ error: 'orderId requerido' });
        return;
      }

      const cached = verifiedPaymentsByOrderId.get(orderId);
      if (cached && cached.approved) {
        res.json(cached);
        return;
      }

      const seller = await resolveSellerConnection(req.headers.authorization);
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
            const pay = (await payResp.json()) as {
              id: number;
              status: string;
              status_detail?: string;
              external_reference?: string;
            };
            if (pay.external_reference === orderId) {
              const result = {
                approved: pay.status === 'approved',
                status: pay.status,
                statusDetail: pay.status_detail || '',
                paymentId: String(pay.id),
              };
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
          });
          return;
        }

        const searchData = (await searchResp.json()) as {
          results?: {
            id: number;
            status: string;
            status_detail?: string;
          }[];
        };

        const latest = searchData.results?.[0];
        if (!latest) {
          res.json({
            approved: false,
            status: 'pending',
            statusDetail: '',
            paymentId: '',
          });
          return;
        }

        const result = {
          approved: latest.status === 'approved',
          status: latest.status,
          statusDetail: latest.status_detail || '',
          paymentId: String(latest.id),
        };
        verifiedPaymentsByOrderId.set(orderId, result);
        res.json(result);
      } catch {
        res
          .status(502)
          .json({ error: 'Error consultando estado en Mercado Pago' });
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
          const pay = (await payResp.json()) as {
            id: number;
            status: string;
            status_detail?: string;
            external_reference?: string;
          };
          if (pay.external_reference) {
            verifiedPaymentsByOrderId.set(pay.external_reference, {
              approved: pay.status === 'approved',
              status: pay.status,
              statusDetail: pay.status_detail || '',
              paymentId: String(pay.id),
            });
          }
        }
      } catch {
        // Ignore transient lookup errors on webhook ack
      }
    }

    res.status(200).json({ received: true });
  });

  return router;
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(createMpRouter());
  return app;
}
