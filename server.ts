import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
) as {
  projectId: string;
  firestoreDatabaseId: string;
};

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAPPED_SUPERADMIN_EMAIL = 'turok2soe@gmail.com';

function getAppBaseUrl(): string {
  const configured = (process.env.APP_URL || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

function getCallbackUrl(): string {
  return `${getAppBaseUrl()}/auth/mercadopago/callback`;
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

    // Verify against Firestore /admins/{uid} using the caller's own Firebase token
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
// Mercado Pago OAuth State & Seller Token Store (Server Memory Only)
// ------------------------------------------------------------------
interface MercadoPagoSellerConnection {
  accessToken: string;
  refreshToken: string;
  sellerId: string;
  nickname: string;
  expiresAt: number;
}

interface PendingOAuthState {
  uid: string;
  expiresAt: number;
}

const pendingOAuthStates = new Map<string, PendingOAuthState>();
let connectedSeller: MercadoPagoSellerConnection | null = null;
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

async function getActiveSellerAccessToken(): Promise<string | null> {
  if (!connectedSeller) return null;
  const creds = getMpCredentials();
  const fiveMinutes = 5 * 60 * 1000;

  if (
    Date.now() + fiveMinutes >= connectedSeller.expiresAt &&
    connectedSeller.refreshToken &&
    creds
  ) {
    const refreshResp = await fetch('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: connectedSeller.refreshToken,
      }),
    });

    if (refreshResp.ok) {
      const refreshed = (await refreshResp.json()) as {
        access_token: string;
        refresh_token?: string;
        expires_in?: number;
      };
      connectedSeller = {
        ...connectedSeller,
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token || connectedSeller.refreshToken,
        expiresAt: Date.now() + (refreshed.expires_in || 15552000) * 1000,
      };
    }
  }

  return connectedSeller.accessToken;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Mercado Pago Public Connection Status (No tokens or secrets exposed)
  app.get('/api/mercadopago/status', (_req, res) => {
    const creds = getMpCredentials();
    res.json({
      configured: Boolean(creds),
      connected: Boolean(connectedSeller),
      sellerId: connectedSeller?.sellerId,
      nickname: connectedSeller?.nickname,
      callbackUrl: getCallbackUrl(),
      expiresAt: connectedSeller?.expiresAt,
    });
  });

  // Admin-only: Generate Mercado Pago OAuth Authorization URL
  app.get(
    '/api/mercadopago/oauth/url',
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const creds = getMpCredentials();
      if (!creds) {
        res.status(400).json({
          error:
            'Faltan MERCADOPAGO_CLIENT_ID y MERCADOPAGO_CLIENT_SECRET en las variables de entorno del servidor.',
          callbackUrl: getCallbackUrl(),
        });
        return;
      }

      const state = crypto.randomBytes(24).toString('hex');
      pendingOAuthStates.set(state, {
        uid: req.firebaseUser!.uid,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });

      const params = new URLSearchParams({
        client_id: creds.clientId,
        response_type: 'code',
        platform_id: 'mp',
        state,
        redirect_uri: getCallbackUrl(),
      });

      const url = `https://auth.mercadopago.com/authorization?${params.toString()}`;
      res.json({ url, callbackUrl: getCallbackUrl() });
    }
  );

  // Mercado Pago OAuth Callback (handles with or without trailing slash)
  app.get(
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

      const pending = pendingOAuthStates.get(state);
      pendingOAuthStates.delete(state);
      if (!pending || pending.expiresAt < Date.now() || !code) {
        res.status(400).send(`
          <html><body style="font-family:sans-serif;padding:24px;">
            <p>El enlace de autorización expiró o es inválido. Volvé a intentarlo desde el Panel Admin.</p>
          </body></html>
        `);
        return;
      }

      const creds = getMpCredentials();
      if (!creds) {
        res.status(500).send('<p>Mercado Pago no está configurado en el servidor.</p>');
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
            redirect_uri: getCallbackUrl(),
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

        connectedSeller = {
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token || '',
          sellerId,
          nickname,
          expiresAt: Date.now() + (tokenData.expires_in || 15552000) * 1000,
        };

        res.send(`
          <html>
            <body style="font-family:sans-serif;padding:24px;text-align:center;">
              <script>
                if (window.opener) {
                  window.opener.postMessage({
                    type: 'MP_OAUTH_SUCCESS',
                    sellerId: ${JSON.stringify(sellerId)},
                    nickname: ${JSON.stringify(nickname)}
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
  app.post(
    '/api/mercadopago/oauth/disconnect',
    requireAdmin,
    (_req: AuthedRequest, res: Response) => {
      connectedSeller = null;
      res.json({ disconnected: true });
    }
  );

  // Authenticated Customer: Create Mercado Pago Checkout Pro Preference
  app.post(
    '/api/mercadopago/create-preference',
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const accessToken = await getActiveSellerAccessToken();
      if (!accessToken) {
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

      const baseUrl = getAppBaseUrl();
      const returnBase = `${baseUrl}/mp-return?order_id=${encodeURIComponent(orderId)}`;

      try {
        const prefResp = await fetch(
          'https://api.mercadopago.com/checkout/preferences',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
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

  // Mercado Pago Return Popup Landing Page (keeps iframe intact)
  app.get(['/mp-return', '/mp-return/'], (req: Request, res: Response) => {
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
  app.get(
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

      const accessToken = await getActiveSellerAccessToken();
      if (!accessToken) {
        res.status(409).json({ error: 'Mercado Pago no está conectado' });
        return;
      }

      try {
        if (paymentId && /^\d+$/.test(paymentId)) {
          const payResp = await fetch(
            `https://api.mercadopago.com/v1/payments/${paymentId}`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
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
          { headers: { Authorization: `Bearer ${accessToken}` } }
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
        res.status(502).json({ error: 'Error consultando estado en Mercado Pago' });
      }
    }
  );

  // Mercado Pago IPN Webhook
  app.post('/api/mercadopago/webhook', async (req: Request, res: Response) => {
    const paymentId =
      typeof req.body?.data?.id === 'string' ||
      typeof req.body?.data?.id === 'number'
        ? String(req.body.data.id)
        : typeof req.query['data.id'] === 'string'
          ? req.query['data.id']
          : '';

    const accessToken = await getActiveSellerAccessToken();
    if (paymentId && /^\d+$/.test(paymentId) && accessToken) {
      try {
        const payResp = await fetch(
          `https://api.mercadopago.com/v1/payments/${paymentId}`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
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

  // Vite Dev Middleware vs Static Production Build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Skarlata DyA server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
