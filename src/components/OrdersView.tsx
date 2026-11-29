import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Package, LogIn, LogOut, XCircle } from 'lucide-react';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../firebase';
import { Order, OrderStatus } from '../types';
import { formatCurrency } from '../data/starterCatalog';

interface OrdersViewProps {
  user: User | null;
  authReady: boolean;
  onGoToCatalog: () => void;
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
}: OrdersViewProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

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

  const handleCancelOrder = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: 'cancelado',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    } finally {
      setCancellingId(null);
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

  if (!user) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F4EFFB] text-[#7852B2] flex items-center justify-center mx-auto mb-4">
            <Package className="w-6 h-6" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#1E1B24] mb-2">
            Seguí tus pedidos en tiempo real
          </h1>
          <p className="text-sm text-[#5A506B] leading-relaxed mb-6">
            Iniciá sesión con tu cuenta de Google para consultar el avance de confección, tus diseños personalizados y comprobantes de pago.
          </p>
          <button
            type="button"
            onClick={() => signInWithGoogle()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Ingresar con Google</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10 md:py-14">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#7852B2] mb-1">
            Cuenta de cliente · {user.email}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B24]">
            Mis Pedidos
          </h1>
        </div>
        <button
          type="button"
          onClick={() => signOutUser()}
          className="inline-flex items-center gap-2 px-4 py-2 min-h-[42px] bg-white border border-[#E7DCF5] hover:bg-[#F4EFFB] text-xs font-medium text-[#5A506B] rounded-xl transition-colors self-start sm:self-auto cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Cerrar sesión</span>
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-10 text-center">
          <h2 className="font-display text-2xl font-semibold text-[#1E1B24] mb-2">
            Todavía no realizaste pedidos
          </h2>
          <p className="text-sm text-[#5A506B] mb-6">
            Cuando confirmes tu primera compra, vas a ver aquí cada etapa desde el taller hasta tu domicilio.
          </p>
          <button
            type="button"
            onClick={onGoToCatalog}
            className="px-5 py-2.5 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
          >
            Explorar catálogo
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const statusMeta = STATUS_LABELS[order.status];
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
                      Envío a {order.shippingAddress}, {order.shippingCity}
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

                <div className="pt-3 border-t border-[#F0EAF7] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5A506B]">
                  <span>
                    Pago:{' '}
                    {order.paymentMethod === 'mercadopago'
                      ? `Mercado Pago (${order.paymentReference})`
                      : order.paymentMethod === 'card'
                        ? `Tarjeta •••• ${order.paymentLast4}`
                        : order.paymentMethod === 'transfer'
                          ? `Transferencia (${order.paymentReference})`
                          : 'Contra entrega'}{' '}
                    ·{' '}
                    {order.paymentStatus === 'paid'
                      ? 'Acreditado'
                      : order.paymentMethod === 'mercadopago'
                        ? 'Pendiente de acreditación'
                        : 'A cobrar en entrega'}
                  </span>

                  {order.status === 'pendiente' && (
                    <button
                      type="button"
                      disabled={cancellingId === order.id}
                      onClick={() => handleCancelOrder(order.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9E2A4D] hover:underline cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>
                        {cancellingId === order.id
                          ? 'Cancelando...'
                          : 'Cancelar pedido'}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
