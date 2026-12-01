import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BarChart3,
  Box,
  ClipboardList,
  Users,
  Plus,
  Minus,
  Pencil,
  Trash2,
  LogIn,
  LogOut,
  ShieldAlert,
  Search,
  Check,
  MessageCircle,
  Palette,
  UserPlus,
  ShieldCheck,
  Eye,
  Wallet,
  ExternalLink,
  Truck,
  Receipt,
  FileImage,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  X,
  PlayCircle,
  Clock,
  Upload,
  ShoppingBag,
  TrendingUp,
  UserCheck,
  Lock,
} from 'lucide-react';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../firebase';
import {
  AdminInviteRecord,
  AdminRole,
  AdminTab,
  AdminUserRecord,
  AnalyticsEvent,
  Customer,
  MercadoPagoPaymentDetail,
  MercadoPagoStatus,
  Order,
  OrderStatus,
  Product,
  SiteConfig,
  UserRole,
} from '../types';
import { DEFAULT_SITE_CONFIG } from '../data/defaultSiteConfig';
import { formatCurrency, buildWhatsAppUrl } from '../data/starterCatalog';
import { SafeImage } from './SafeImage';
import {
  EditorSectionTab,
  SiteConfigEditorContent,
} from './LiveSiteEditor';
import {
  adminVerifyAndCompleteManualRefund,
  cancelOrderWithRefundAndStockRestore,
  compressReceiptImageFile,
  fetchMercadoPagoPaymentDetails,
} from '../utils/orderActions';
import { AdminWorkshopsTab } from './AdminWorkshopsTab';

function toJsDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    const d = (val as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof (val as { seconds?: number }).seconds === 'number') {
    const d = new Date((val as { seconds: number }).seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

interface AdminDashboardProps {
  user: User | null;
  authReady: boolean;
  userRole: UserRole;
  roleReady: boolean;
  products: Product[];
  draftConfig: SiteConfig;
  onChangeDraft: (cfg: SiteConfig) => void;
  onSaveSiteConfig: () => Promise<void>;
  onResetSiteConfig: () => void;
  savingSiteConfig: boolean;
  isSiteDirty: boolean;
  siteSaveFeedback: string;
  editMode: boolean;
  onEnterLiveEditMode: (tab?: EditorSectionTab) => void;
  onToggleEditMode: () => void;
  onOpenNewProduct: () => void;
  onOpenEditProduct: (product: Product) => void;
  onGoToStore: () => void;
  requestedTab?: { tab: AdminTab; nonce: number } | null;
  mpStatus?: MercadoPagoStatus | null;
  mpLoading?: boolean;
  mpFeedback?: string;
  onConnectMercadoPago?: () => void;
  onDisconnectMercadoPago?: () => void;
  onRefreshMpStatus?: () => Promise<void> | void;
}

const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'en_confeccion', label: 'En confección' },
  { value: 'enviado', label: 'Enviado' },
  { value: 'entregado', label: 'Entregado' },
  { value: 'cancelado', label: 'Cancelado' },
];

export function AdminDashboard({
  user,
  authReady,
  userRole,
  roleReady,
  draftConfig,
  onChangeDraft,
  onSaveSiteConfig,
  onResetSiteConfig,
  savingSiteConfig,
  isSiteDirty,
  siteSaveFeedback,
  editMode,
  onEnterLiveEditMode,
  onToggleEditMode,
  onOpenNewProduct,
  onOpenEditProduct,
  onGoToStore,
  requestedTab,
  mpStatus = null,
  mpLoading = false,
  mpFeedback = '',
  onConnectMercadoPago,
  onDisconnectMercadoPago,
  onRefreshMpStatus,
}: AdminDashboardProps) {
  const isAdminAuthorized =
    userRole === 'admin' || userRole === 'superadmin';
  const isSuperAdmin = userRole === 'superadmin';

  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);
  const [siteEditorTab, setSiteEditorTab] = useState<EditorSectionTab>('texts');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [adminInvites, setAdminInvites] = useState<AdminInviteRecord[]>([]);
  const [analyticsEvents, setAnalyticsEvents] = useState<AnalyticsEvent[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Filters & UI states
  const [productSearch, setProductSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    'all' | OrderStatus
  >('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearProducts, setConfirmClearProducts] = useState(false);
  const [clearingProducts, setClearingProducts] = useState(false);

  // CRM Notes state
  const [editingNoteUid, setEditingNoteUid] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Order & Customer confirmation, refund, receipt & deletion states
  const [orderActionFeedback, setOrderActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmCancelOrder, setConfirmCancelOrder] = useState<Order | null>(
    null
  );
  const [processingOrderCancel, setProcessingOrderCancel] = useState(false);
  const [markManualRefundVerifiedOnCancel, setMarkManualRefundVerifiedOnCancel] =
    useState(false);
  const [cancelRefundRef, setCancelRefundRef] = useState('');
  const [cancelRefundNote, setCancelRefundNote] = useState('');

  const [verifyRefundModalOrder, setVerifyRefundModalOrder] =
    useState<Order | null>(null);
  const [verifyRefundRef, setVerifyRefundRef] = useState('');
  const [verifyRefundNote, setVerifyRefundNote] = useState('');
  const [verifyAdminReceiptUrl, setVerifyAdminReceiptUrl] = useState('');
  const [uploadingRefundReceipt, setUploadingRefundReceipt] = useState(false);
  const [processingRefundVerify, setProcessingRefundVerify] = useState(false);

  const [confirmTransferOrder, setConfirmTransferOrder] =
    useState<Order | null>(null);
  const [confirmingTransfer, setConfirmingTransfer] = useState(false);
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState<Order | null>(
    null
  );
  const [confirmClearAllOrders, setConfirmClearAllOrders] = useState(false);
  const [deletingOrders, setDeletingOrders] = useState(false);
  const [confirmCustomerDelete, setConfirmCustomerDelete] = useState<{
    customer: Customer;
    mode: 'customer_and_orders' | 'orders_only';
  } | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState(false);
  const [mpReceiptModal, setMpReceiptModal] = useState<{
    order: Order;
    loading: boolean;
    detail: MercadoPagoPaymentDetail | null;
    error: string;
  } | null>(null);
  const [transferPreviewUrl, setTransferPreviewUrl] = useState<string | null>(
    null
  );

  // Superadmin Invite Form & Database Reset state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<AdminRole>('admin');
  const [clearDataOnInvite, setClearDataOnInvite] = useState(true);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState('');
  const [confirmWipeStore, setConfirmWipeStore] = useState(false);
  const [wipingStore, setWipingStore] = useState(false);

  // Ensure switching between Google/Admin accounts resets any cached local UI states
  const prevAdminUidRef = useRef<string | null>(null);
  useEffect(() => {
    const currentUid = user?.uid || null;
    if (prevAdminUidRef.current !== currentUid) {
      prevAdminUidRef.current = currentUid;
      setProducts([]);
      setOrders([]);
      setCustomers([]);
      setAdmins([]);
      setAdminInvites([]);
      setAnalyticsEvents([]);
      setOrderActionFeedback(null);
      setInviteFeedback('');
      setProductSearch('');
      setOrderSearch('');
      setCustomerSearch('');
      setExpandedOrderId(null);
      setConfirmCancelOrder(null);
      setVerifyRefundModalOrder(null);
      setConfirmTransferOrder(null);
      setConfirmDeleteOrder(null);
      setConfirmClearAllOrders(false);
      setConfirmCustomerDelete(null);
      setMpReceiptModal(null);
      setTransferPreviewUrl(null);
      setConfirmWipeStore(false);
    }
  }, [user?.uid]);

  // Attach real-time Firestore listeners once admin verified
  useEffect(() => {
    if (!isAdminAuthorized) {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);

    const unsubProducts = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const list: Product[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Product, 'id'>),
        }));
        setProducts(list);
        setLoadingData(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'products');
      }
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
      (snap) => {
        const list: Order[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }));
        setOrders(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), orderBy('totalSpent', 'desc')),
      (snap) => {
        const list: Customer[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Customer, 'id'>),
        }));
        setCustomers(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'customers');
      }
    );

    return () => {
      unsubProducts();
      unsubOrders();
      unsubCustomers();
    };
  }, [isAdminAuthorized]);

  // Superadmin-only real-time listeners for admins, invites & visitor analytics
  useEffect(() => {
    if (!isSuperAdmin) {
      setAdmins([]);
      setAdminInvites([]);
      setAnalyticsEvents([]);
      return;
    }

    const unsubAdmins = onSnapshot(
      collection(db, 'admins'),
      (snap) => {
        setAdmins(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminUserRecord, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'admins');
      }
    );

    const unsubInvites = onSnapshot(
      query(collection(db, 'admin_invites'), orderBy('createdAt', 'desc')),
      (snap) => {
        setAdminInvites(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminInviteRecord, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'admin_invites');
      }
    );

    const unsubAnalytics = onSnapshot(
      query(collection(db, 'analytics_events'), orderBy('createdAt', 'desc')),
      (snap) => {
        setAnalyticsEvents(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AnalyticsEvent, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'analytics_events');
      }
    );

    return () => {
      unsubAdmins();
      unsubInvites();
      unsubAnalytics();
    };
  }, [isSuperAdmin]);

  const handleClearAllProducts = async () => {
    if (products.length === 0) return;
    setClearingProducts(true);
    try {
      const batch = writeBatch(db);
      for (const p of products) {
        batch.delete(doc(db, 'products', p.id));
      }
      await batch.commit();
      setConfirmClearProducts(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'products');
    } finally {
      setClearingProducts(false);
    }
  };

  // Analytics Computations (including Superadmin Funnel, Hourly Activity, Top Viewed/Purchased & Joining Customers)
  const analytics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelado');
    const totalOrderRevenue = validOrders.reduce((s, o) => s + o.total, 0);
    const activeOrdersCount = orders.filter(
      (o) => o.status === 'pendiente' || o.status === 'en_confeccion'
    ).length;
    const avgTicket =
      validOrders.length > 0 ? totalOrderRevenue / validOrders.length : 0;
    const lowStockProducts = products.filter((p) => p.stock <= 3 && p.active);

    const allCategoryNames = Array.from(
      new Set([
        ...draftConfig.categories,
        ...products.map((p) => p.category),
      ])
    );

    const categoryTotals = allCategoryNames.map((cat) => {
      const catProducts = products.filter((p) => p.category === cat);
      const revenue = catProducts.reduce(
        (sum, p) => sum + p.price * (p.salesCount || 0),
        0
      );
      const units = catProducts.reduce(
        (sum, p) => sum + (p.salesCount || 0),
        0
      );
      return { category: cat, revenue, units };
    });

    const maxCatRevenue = Math.max(
      1,
      ...categoryTotals.map((c) => c.revenue)
    );

    const paymentBreakdown = {
      mercadopago: validOrders.filter((o) => o.paymentMethod === 'mercadopago')
        .length,
      card: validOrders.filter((o) => o.paymentMethod === 'card').length,
      transfer: validOrders.filter((o) => o.paymentMethod === 'transfer')
        .length,
      cod: validOrders.filter((o) => o.paymentMethod === 'cod').length,
    };

    const topProducts = [...products]
      .sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0))
      .slice(0, 5);

    // Superadmin Storefront Funnel & Hourly Telemetry
    const visitorSessions = new Set<string>();
    const cartSessions = new Set<string>();
    let totalPageViewsCount = 0;
    let totalCartActionsCount = 0;

    const productLookup = new Map<string, Product>();
    for (const p of products) {
      productLookup.set(p.id, p);
    }

    const viewedMap = new Map<
      string,
      {
        key: string;
        productId: string;
        name: string;
        category: string;
        imageUrl: string;
        price: number;
        views: number;
      }
    >();

    const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}h`,
      views: 0,
      operations: 0,
      orders: 0,
    }));

    for (const ev of analyticsEvents) {
      if (ev.sessionId) {
        visitorSessions.add(ev.sessionId);
      }
      const evDate = toJsDate(ev.createdAt);
      const hour =
        typeof ev.hourOfDay === 'number' && ev.hourOfDay >= 0 && ev.hourOfDay <= 23
          ? ev.hourOfDay
          : evDate
            ? evDate.getHours()
            : -1;

      if (ev.eventType === 'page_view') {
        totalPageViewsCount += 1;
        if (hour >= 0) hourlyBuckets[hour].views += 1;
      } else if (ev.eventType === 'product_view') {
        if (hour >= 0) hourlyBuckets[hour].views += 1;
        const vKey = ev.productId || ev.productName;
        if (vKey) {
          const matched = ev.productId ? productLookup.get(ev.productId) : undefined;
          const prev = viewedMap.get(vKey);
          viewedMap.set(vKey, {
            key: vKey,
            productId: ev.productId,
            name: matched?.name || ev.productName || 'Producto',
            category: matched?.category || ev.category || '',
            imageUrl: matched?.imageUrl || '',
            price: matched?.price || 0,
            views: (prev?.views || 0) + 1,
          });
        }
      } else if (ev.eventType === 'add_to_cart') {
        if (ev.sessionId) cartSessions.add(ev.sessionId);
        totalCartActionsCount += 1;
        if (hour >= 0) hourlyBuckets[hour].operations += 1;
      }
    }

    const purchasedMap = new Map<
      string,
      {
        key: string;
        productId: string;
        name: string;
        category: string;
        imageUrl: string;
        units: number;
        revenue: number;
      }
    >();

    for (const order of validOrders) {
      const dt = toJsDate(order.createdAt);
      if (dt) {
        const h = dt.getHours();
        if (h >= 0 && h <= 23) {
          hourlyBuckets[h].operations += 1;
          hourlyBuckets[h].orders += 1;
        }
      }
      for (const item of order.items || []) {
        const pKey = item.productId || item.productName;
        if (!pKey) continue;
        const matched = item.productId ? productLookup.get(item.productId) : undefined;
        const prev = purchasedMap.get(pKey);
        const qty = Number(item.quantity) || 1;
        const lineRev = (Number(item.unitPrice) || 0) * qty;
        purchasedMap.set(pKey, {
          key: pKey,
          productId: item.productId,
          name: matched?.name || item.productName,
          category: matched?.category || '',
          imageUrl: matched?.imageUrl || item.imageUrl || '',
          units: (prev?.units || 0) + qty,
          revenue: (prev?.revenue || 0) + lineRev,
        });
      }
    }

    for (const prod of products) {
      if ((prod.salesCount || 0) > 0 && !purchasedMap.has(prod.id)) {
        purchasedMap.set(prod.id, {
          key: prod.id,
          productId: prod.id,
          name: prod.name,
          category: prod.category,
          imageUrl: prod.imageUrl,
          units: prod.salesCount,
          revenue: prod.price * prod.salesCount,
        });
      }
    }

    const maxHourlyActivity = Math.max(
      1,
      ...hourlyBuckets.map((b) => Math.max(b.views, b.operations))
    );

    const peakViewsBucket = hourlyBuckets.reduce((best, cur) =>
      cur.views > best.views ? cur : best
    );
    const peakOpsBucket = hourlyBuckets.reduce((best, cur) =>
      cur.operations > best.operations ? cur : best
    );

    const topViewedProducts = Array.from(viewedMap.values())
      .sort((a, b) => b.views - a.views)
      .slice(0, 5);

    const topPurchasedProducts = Array.from(purchasedMap.values())
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
      .slice(0, 5);

    const uniqueVisitorsCount = visitorSessions.size;
    const uniqueCartSessionsCount = cartSessions.size;
    const addToCartRatePct =
      uniqueVisitorsCount > 0
        ? Math.min(100, Math.round((uniqueCartSessionsCount / uniqueVisitorsCount) * 100))
        : 0;
    const purchaseRatePct =
      uniqueVisitorsCount > 0
        ? Math.min(100, Math.round((validOrders.length / uniqueVisitorsCount) * 100))
        : 0;

    const recentCustomers = [...customers]
      .sort(
        (a, b) =>
          (toJsDate(b.createdAt)?.getTime() || 0) -
          (toJsDate(a.createdAt)?.getTime() || 0)
      )
      .slice(0, 8);

    const guestOrdersCount = validOrders.filter((o) => o.isGuest).length;

    return {
      totalOrderRevenue,
      activeOrdersCount,
      avgTicket,
      lowStockProducts,
      categoryTotals,
      maxCatRevenue,
      paymentBreakdown,
      topProducts,
      validOrdersCount: validOrders.length,
      uniqueVisitorsCount,
      totalPageViewsCount,
      uniqueCartSessionsCount,
      totalCartActionsCount,
      addToCartRatePct,
      purchaseRatePct,
      hourlyBuckets,
      maxHourlyActivity,
      peakViewsBucket: peakViewsBucket.views > 0 ? peakViewsBucket : null,
      peakOpsBucket: peakOpsBucket.operations > 0 ? peakOpsBucket : null,
      topViewedProducts,
      topPurchasedProducts,
      recentCustomers,
      guestOrdersCount,
    };
  }, [orders, products, customers, analyticsEvents, draftConfig.categories]);

  // Filtered Lists
  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      const matchesStatus =
        orderStatusFilter === 'all' || o.status === orderStatusFilter;
      const matchesSearch =
        !q ||
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [orders, orderStatusFilter, orderSearch]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  // Product Mutations
  const handleQuickStockDelta = async (product: Product, delta: number) => {
    const nextStock = Math.max(0, product.stock + delta);
    try {
      await updateDoc(doc(db, 'products', product.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleToggleProductActive = async (product: Product) => {
    try {
      await updateDoc(doc(db, 'products', product.id), {
        active: !product.active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await deleteDoc(doc(db, 'products', productId));
      setConfirmDeleteId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
    }
  };

  const handleOrderStatusChange = async (
    order: Order,
    nextStatus: OrderStatus
  ) => {
    if (nextStatus === 'cancelado' && order.status !== 'cancelado') {
      setMarkManualRefundVerifiedOnCancel(false);
      setCancelRefundRef('');
      setCancelRefundNote('');
      setConfirmCancelOrder(order);
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      const trackingRef = doc(db, 'order_tracking', order.orderNumber);
      const trackingSnap = await getDoc(trackingRef);
      if (trackingSnap.exists()) {
        batch.update(trackingRef, {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleConfirmAdminCancelOrder = async () => {
    if (!user || !confirmCancelOrder) return;
    const target = confirmCancelOrder;
    setProcessingOrderCancel(true);
    setOrderActionFeedback(null);
    try {
      const outcome = await cancelOrderWithRefundAndStockRestore({
        order: target,
        user,
      });

      const hasExistingProof = Boolean(
        target.refundProofUrl || target.transferReceiptUrl
      );
      let manualRefundApproved = false;
      if (
        !outcome.refundedMp &&
        target.paymentMethod !== 'mercadopago' &&
        target.paymentMethod !== 'cod' &&
        target.paymentStatus !== 'refunded' &&
        hasExistingProof &&
        markManualRefundVerifiedOnCancel
      ) {
        await adminVerifyAndCompleteManualRefund({
          order: { ...target, status: 'cancelado' },
          decision: 'approved',
          adminNote: cancelRefundNote,
          refundReference: cancelRefundRef,
        });
        manualRefundApproved = true;
      }

      setConfirmCancelOrder(null);
      setMarkManualRefundVerifiedOnCancel(false);
      setCancelRefundRef('');
      setCancelRefundNote('');
      setOrderActionFeedback({
        type: 'success',
        message: outcome.refundedMp
          ? `Pedido #${target.orderNumber} cancelado. Dinero devuelto automáticamente por Mercado Pago${outcome.refundId ? ` (Ref. ${outcome.refundId})` : ''} y stock restaurado.`
          : manualRefundApproved
            ? `Pedido #${target.orderNumber} cancelado, comprobante verificado y devolución registrada. Stock restaurado.`
            : `Pedido #${target.orderNumber} cancelado y stock restaurado al inventario.`,
      });
    } catch (err) {
      setOrderActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo cancelar el pedido ni procesar la devolución.',
      });
    } finally {
      setProcessingOrderCancel(false);
    }
  };

  const handleOpenVerifyRefundModal = (order: Order) => {
    setVerifyRefundModalOrder(order);
    setVerifyRefundRef(order.refundId || '');
    setVerifyRefundNote(order.refundAdminNote || '');
    setVerifyAdminReceiptUrl(order.adminRefundReceiptUrl || '');
  };

  const handleUploadAdminRefundReceipt = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setOrderActionFeedback({
        type: 'error',
        message: 'Subí una imagen JPG, PNG o WebP del comprobante de reintegro.',
      });
      return;
    }
    setUploadingRefundReceipt(true);
    try {
      const dataUrl = await compressReceiptImageFile(file);
      setVerifyAdminReceiptUrl(dataUrl);
    } catch (err) {
      setOrderActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo procesar la imagen del comprobante.',
      });
    } finally {
      setUploadingRefundReceipt(false);
      e.target.value = '';
    }
  };

  const handleSubmitVerifyRefundDecision = async (
    decision: 'approved' | 'rejected'
  ) => {
    if (!verifyRefundModalOrder) return;
    setProcessingRefundVerify(true);
    setOrderActionFeedback(null);
    try {
      await adminVerifyAndCompleteManualRefund({
        order: verifyRefundModalOrder,
        decision,
        adminNote: verifyRefundNote,
        adminRefundReceiptUrl: verifyAdminReceiptUrl,
        refundReference: verifyRefundRef,
      });
      setOrderActionFeedback({
        type: 'success',
        message:
          decision === 'approved'
            ? `Comprobante de #${verifyRefundModalOrder.orderNumber} verificado y devolución marcada como realizada.`
            : `Comprobante de #${verifyRefundModalOrder.orderNumber} observado/rechazado. El cliente podrá subir otro comprobante.`,
      });
      setVerifyRefundModalOrder(null);
    } catch (err) {
      setOrderActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No pudimos actualizar la verificación del comprobante.',
      });
    } finally {
      setProcessingRefundVerify(false);
    }
  };

  const handleConfirmTransferPayment = async () => {
    if (!confirmTransferOrder) return;
    const target = confirmTransferOrder;
    setConfirmingTransfer(true);
    setOrderActionFeedback(null);
    try {
      const nextStatus =
        target.status === 'pendiente' ? 'en_confeccion' : target.status;
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', target.id), {
        paymentStatus: 'paid',
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      const trackingRef = doc(db, 'order_tracking', target.orderNumber);
      const trackingSnap = await getDoc(trackingRef);
      if (trackingSnap.exists()) {
        batch.update(trackingRef, {
          paymentStatus: 'paid',
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setConfirmTransferOrder(null);
      setOrderActionFeedback({
        type: 'success',
        message: `Pago de transferencia confirmado para #${target.orderNumber}. El pedido quedó habilitado para confección y envío.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${target.id}`);
    } finally {
      setConfirmingTransfer(false);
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
            : 'No se pudo consultar el comprobante en Mercado Pago.',
      });
    }
  };

  const handleDeleteSingleOrder = async () => {
    if (!confirmDeleteOrder) return;
    setDeletingOrders(true);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'orders', confirmDeleteOrder.id));
      batch.delete(doc(db, 'order_tracking', confirmDeleteOrder.orderNumber));
      await batch.commit();
      setOrderActionFeedback({
        type: 'success',
        message: `Pedido #${confirmDeleteOrder.orderNumber} eliminado del historial.`,
      });
      setConfirmDeleteOrder(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `orders/${confirmDeleteOrder.id}`
      );
    } finally {
      setDeletingOrders(false);
    }
  };

  const handleClearAllOrdersHistory = async () => {
    if (orders.length === 0) return;
    setDeletingOrders(true);
    try {
      const chunkSize = 200;
      for (let i = 0; i < orders.length; i += chunkSize) {
        const batch = writeBatch(db);
        for (const o of orders.slice(i, i + chunkSize)) {
          batch.delete(doc(db, 'orders', o.id));
          if (o.orderNumber) {
            batch.delete(doc(db, 'order_tracking', o.orderNumber));
          }
        }
        await batch.commit();
      }
      setConfirmClearAllOrders(false);
      setOrderActionFeedback({
        type: 'success',
        message: 'Se eliminó todo el historial de compras.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'orders');
    } finally {
      setDeletingOrders(false);
    }
  };

  const handleConfirmCustomerDelete = async () => {
    if (isSuperAdmin || !confirmCustomerDelete) return;
    const { customer, mode } = confirmCustomerDelete;
    setDeletingCustomer(true);
    try {
      const customerOrders = orders.filter((o) => o.userId === customer.uid);
      const chunkSize = 200;
      for (let i = 0; i < customerOrders.length; i += chunkSize) {
        const batch = writeBatch(db);
        for (const o of customerOrders.slice(i, i + chunkSize)) {
          batch.delete(doc(db, 'orders', o.id));
          if (o.orderNumber) {
            batch.delete(doc(db, 'order_tracking', o.orderNumber));
          }
        }
        await batch.commit();
      }

      if (mode === 'customer_and_orders') {
        await deleteDoc(doc(db, 'customers', customer.id));
      } else {
        await updateDoc(doc(db, 'customers', customer.id), {
          ordersCount: 0,
          totalSpent: 0,
          updatedAt: serverTimestamp(),
        });
      }
      setConfirmCustomerDelete(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `customers/${customer.id}`
      );
    } finally {
      setDeletingCustomer(false);
    }
  };

  const handleSaveCustomerNote = async (customerId: string) => {
    setSavingNote(true);
    try {
      await updateDoc(doc(db, 'customers', customerId), {
        notes: noteDraft.trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      });
      setEditingNoteUid(null);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `customers/${customerId}`
      );
    } finally {
      setSavingNote(false);
    }
  };

  // Wipe storefront catalog/orders/workshops/analytics so new admin starts clean while preserving customers & admin payment settings
  const clearEntireStoreDatabase = async () => {
    if (!user || !isSuperAdmin) return;
    const collectionsToClear = [
      'products',
      'orders',
      'workshops',
      'workshop_secrets',
      'workshop_orders',
      'workshop_enrollments',
      'workshop_memberships',
      'analytics_events',
    ] as const;

    const refsToDelete: ReturnType<typeof doc>[] = [];
    for (const colName of collectionsToClear) {
      const snap = await getDocs(collection(db, colName));
      for (const d of snap.docs) {
        refsToDelete.push(d.ref);
        if (colName === 'orders') {
          const orderNum = d.data()?.orderNumber;
          if (typeof orderNum === 'string' && /^SK-[0-9A-Z]+$/.test(orderNum)) {
            refsToDelete.push(doc(db, 'order_tracking', orderNum));
          }
        }
      }
    }

    const chunkSize = 400;
    for (let i = 0; i < refsToDelete.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + chunkSize)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    await setDoc(doc(db, 'site_config', 'main'), {
      ...DEFAULT_SITE_CONFIG,
      enabledPaymentMethods: draftConfig.enabledPaymentMethods,
      bankTransferAlias: draftConfig.bankTransferAlias,
      bankTransferCbu: draftConfig.bankTransferCbu,
      bankTransferHolder: draftConfig.bankTransferHolder,
      mpConnected: Boolean(draftConfig.mpConnected),
      mpNickname: draftConfig.mpNickname || '',
      mpSellerId: draftConfig.mpSellerId || '',
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });

    onResetSiteConfig();
    if (onRefreshMpStatus) {
      await onRefreshMpStatus();
    }
  };

  const handleConfirmWipeEntireStore = async () => {
    if (!user || !isSuperAdmin) return;
    setWipingStore(true);
    setInviteFeedback('');
    try {
      await clearEntireStoreDatabase();
      setConfirmWipeStore(false);
      setInviteFeedback(
        'Base de datos reiniciada. Productos, pedidos, capacitaciones y visitas quedaron en 0 (clientes y datos de cobro preservados).'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'site_config/main');
    } finally {
      setWipingStore(false);
    }
  };

  // Superadmin Team & Invites Actions
  const handleCreateAdminInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isSuperAdmin) return;
    const cleanEmail = inviteEmail.trim().toLowerCase().slice(0, 150);
    const cleanName = inviteName.trim().slice(0, 100);

    if (!cleanEmail.includes('@') || !cleanName) return;

    setCreatingInvite(true);
    setInviteFeedback('');
    try {
      const shouldWipePrevData = clearDataOnInvite;
      if (shouldWipePrevData) {
        await clearEntireStoreDatabase();
      }

      const existingInvite = adminInvites.find(
        (inv) => inv.email.toLowerCase() === cleanEmail
      );

      if (existingInvite) {
        await updateDoc(doc(db, 'admin_invites', existingInvite.id), {
          name: cleanName,
          role: inviteRole,
          active: true,
          updatedAt: serverTimestamp(),
        });
        setInviteFeedback(
          shouldWipePrevData
            ? `Invitación actualizada para ${cleanEmail} y base de datos vaciada (cuenta lista para comenzar 100% vacía).`
            : `Invitación actualizada para ${cleanEmail}.`
        );
      } else {
        const ref = doc(collection(db, 'admin_invites'));
        await setDoc(ref, {
          email: cleanEmail,
          name: cleanName,
          role: inviteRole,
          active: true,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setInviteFeedback(
          shouldWipePrevData
            ? `Cuenta autorizada para ${cleanEmail} con base de datos vaciada (comienza 100% vacía).`
            : `Cuenta autorizada para ${cleanEmail}.`
        );
      }

      setInviteEmail('');
      setInviteName('');
      setInviteRole('admin');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'admin_invites');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleToggleAdminRecord = async (admin: AdminUserRecord) => {
    if (!isSuperAdmin) return;
    try {
      const batch = writeBatch(db);
      const nextActive = !admin.active;
      batch.update(doc(db, 'admins', admin.id), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      if (admin.inviteId) {
        const matchingInvite = adminInvites.find(
          (i) => i.id === admin.inviteId
        );
        if (matchingInvite) {
          batch.update(doc(db, 'admin_invites', admin.inviteId), {
            active: nextActive,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `admins/${admin.id}`);
    }
  };

  const handleChangeAdminRole = async (
    admin: AdminUserRecord,
    nextRole: AdminRole
  ) => {
    if (!isSuperAdmin) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'admins', admin.id), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      if (admin.inviteId) {
        const matchingInvite = adminInvites.find(
          (i) => i.id === admin.inviteId
        );
        if (matchingInvite) {
          batch.update(doc(db, 'admin_invites', admin.inviteId), {
            role: nextRole,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `admins/${admin.id}`);
    }
  };

  const handleRevokeAdminRecord = async (admin: AdminUserRecord) => {
    if (!isSuperAdmin) return;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'admins', admin.id));
      if (admin.inviteId) {
        const matchingInvite = adminInvites.find(
          (i) => i.id === admin.inviteId
        );
        if (matchingInvite) {
          batch.delete(doc(db, 'admin_invites', admin.inviteId));
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admins/${admin.id}`);
    }
  };

  const handleDeletePendingInvite = async (inviteId: string) => {
    if (!isSuperAdmin) return;
    try {
      await deleteDoc(doc(db, 'admin_invites', inviteId));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `admin_invites/${inviteId}`
      );
    }
  };

  if (!authReady || !roleReady) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-8 animate-pulse space-y-4">
          <div className="h-7 w-56 bg-[var(--sk-border)] rounded" />
          <div className="h-32 w-full bg-[var(--sk-canvas)] rounded-xl" />
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--sk-canvas)] text-[var(--sk-primary)] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[var(--sk-text)] mb-2">
            Acceso Administrador
          </h1>
          <p className="text-sm text-[var(--sk-muted)] leading-relaxed mb-6">
            Ingresá con tu cuenta de Google autorizada (Superadmin o Admin) para editar textos, colores, fotos, categorías, inventarios y pedidos.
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

  if (!isAdminAuthorized) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF1F4] text-[#9E2A4D] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[var(--sk-text)] mb-2">
            Permisos insuficientes
          </h1>
          <p className="text-sm text-[var(--sk-muted)] leading-relaxed mb-6">
            La cuenta <strong className="text-[var(--sk-text)]">{user.email}</strong> no tiene rol de administrador activo. Pedile a la Superadmin que autorice este correo desde Equipo &amp; Admins.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToStore}
              className="px-5 py-2.5 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Volver a la tienda
            </button>
            <button
              type="button"
              onClick={() => signOutUser()}
              className="px-5 py-2.5 min-h-[44px] bg-[var(--sk-surface)] border border-[var(--sk-border)] hover:bg-[var(--sk-canvas)] text-sm font-medium text-[var(--sk-text)] rounded-xl transition-colors cursor-pointer"
            >
              Cambiar cuenta
            </button>
          </div>
        </div>
      </section>
    );
  }

  const pendingInvites = adminInvites.filter(
    (inv) => !admins.some((adm) => adm.inviteId === inv.id)
  );

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8 md:py-12">
      {/* Admin Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6 pb-6 border-b border-[var(--sk-border)]">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--sk-primary)] mb-1">
            {isSuperAdmin ? 'Cuenta Superadmin' : 'Cuenta Admin'} · {user.email}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--sk-text)]">
            Taller {draftConfig.brandName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              editMode ? onToggleEditMode() : onEnterLiveEditMode('texts')
            }
            className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              editMode
                ? 'bg-[var(--sk-mint)] border-[var(--sk-mint)] text-white'
                : 'bg-[var(--sk-canvas)] border-[var(--sk-primary)] text-[var(--sk-primary)] hover:opacity-90'
            }`}
          >
            {editMode ? (
              <>
                <Eye className="w-4 h-4" />
                <span>Volver a Modo Listo</span>
              </>
            ) : (
              <>
                <Pencil className="w-4 h-4" />
                <span>Editar tienda en vivo</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenNewProduct}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo producto</span>
          </button>

          <button
            type="button"
            onClick={() => signOutUser()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] hover:bg-[var(--sk-canvas)] text-xs font-medium text-[var(--sk-muted)] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Salir</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[var(--sk-muted)] mb-1">
            Ingresos por pedidos
          </p>
          <p className="text-xl sm:text-2xl font-mono tabular-nums font-semibold text-[var(--sk-text)]">
            {formatCurrency(analytics.totalOrderRevenue)}
          </p>
          <p className="text-xs text-[var(--sk-muted)] mt-1 tabular-nums">
            {analytics.validOrdersCount} órdenes confirmadas
          </p>
        </div>

        <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[var(--sk-muted)] mb-1">
            Pedidos en curso
          </p>
          <p className="text-xl sm:text-2xl font-mono tabular-nums font-semibold text-[var(--sk-primary)]">
            {analytics.activeOrdersCount}
          </p>
          <p className="text-xs text-[var(--sk-muted)] mt-1">
            Pendientes o en taller
          </p>
        </div>

        <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[var(--sk-muted)] mb-1">
            Clientes registrados
          </p>
          <p className="text-xl sm:text-2xl font-mono tabular-nums font-semibold text-[var(--sk-text)]">
            {customers.length}
          </p>
          <p className="text-xs text-[var(--sk-muted)] mt-1 tabular-nums">
            Ticket prom. {formatCurrency(analytics.avgTicket)}
          </p>
        </div>

        <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[var(--sk-muted)] mb-1">Alerta de stock</p>
          <p
            className={`text-xl sm:text-2xl font-mono tabular-nums font-semibold ${
              analytics.lowStockProducts.length > 0
                ? 'text-[#9A5B13]'
                : 'text-[var(--sk-mint)]'
            }`}
          >
            {analytics.lowStockProducts.length}
          </p>
          <p className="text-xs text-[var(--sk-muted)] mt-1">
            Productos con ≤ 3 unidades
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6">
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'analytics'
              ? 'bg-[var(--sk-primary)] text-white'
              : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)]'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Estadísticas</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('site')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'site'
              ? 'bg-[var(--sk-primary)] text-white'
              : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)]'
          }`}
        >
          <Palette className="w-4 h-4" />
          <span>Diseño y Sitio</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'products'
              ? 'bg-[var(--sk-primary)] text-white'
              : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)]'
          }`}
        >
          <Box className="w-4 h-4" />
          <span>Inventario ({products.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'orders'
              ? 'bg-[var(--sk-primary)] text-white'
              : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)]'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          <span>Pedidos ({orders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('workshops')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'workshops'
              ? 'bg-[var(--sk-primary)] text-white'
              : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)]'
          }`}
        >
          <PlayCircle className="w-4 h-4" />
          <span>Capacitaciones</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('customers')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'customers'
              ? 'bg-[var(--sk-primary)] text-white'
              : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Clientes ({customers.length})</span>
        </button>

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('team')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'team'
                ? 'bg-[var(--sk-primary)] text-white'
                : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Equipo y Admins</span>
          </button>
        )}
      </div>

      {/* TAB 1: ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {isSuperAdmin && (
            <>
              {/* Superadmin Visitor Funnel */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="text-xs text-[var(--sk-muted)]">
                      Personas que visitaron la página
                    </p>
                    <Eye className="w-4 h-4 text-[var(--sk-primary)]" />
                  </div>
                  <p className="text-2xl font-mono tabular-nums font-semibold text-[var(--sk-text)]">
                    {analytics.uniqueVisitorsCount}
                  </p>
                  <p className="text-xs text-[var(--sk-muted)] mt-1 tabular-nums">
                    {analytics.totalPageViewsCount} aperturas registradas de tienda
                  </p>
                </div>

                <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="text-xs text-[var(--sk-muted)]">
                      Agregaron productos a la bolsa
                    </p>
                    <ShoppingBag className="w-4 h-4 text-[#7852B2]" />
                  </div>
                  <p className="text-2xl font-mono tabular-nums font-semibold text-[var(--sk-primary)]">
                    {analytics.uniqueCartSessionsCount}
                  </p>
                  <p className="text-xs text-[var(--sk-muted)] mt-1 tabular-nums">
                    {analytics.addToCartRatePct}% de visitantes ·{' '}
                    {analytics.totalCartActionsCount} acciones al carrito
                  </p>
                </div>

                <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="text-xs text-[var(--sk-muted)]">
                      Concretaron compras
                    </p>
                    <TrendingUp className="w-4 h-4 text-[var(--sk-mint)]" />
                  </div>
                  <p className="text-2xl font-mono tabular-nums font-semibold text-[var(--sk-mint)]">
                    {analytics.validOrdersCount}
                  </p>
                  <p className="text-xs text-[var(--sk-muted)] mt-1 tabular-nums">
                    Conversión {analytics.purchaseRatePct}% ·{' '}
                    {analytics.guestOrdersCount} sin registro
                  </p>
                </div>
              </div>

              {/* Superadmin 24h Views & Operations Chart */}
              <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--sk-text)]">
                      Horarios con más vistas y operaciones (24 hs)
                    </h2>
                    <p className="text-xs text-[var(--sk-muted)] mt-0.5 tabular-nums">
                      {analytics.peakViewsBucket
                        ? `Pico de vistas: ${analytics.peakViewsBucket.label} (${analytics.peakViewsBucket.views})`
                        : 'Sin vistas registradas aún'}{' '}
                      ·{' '}
                      {analytics.peakOpsBucket
                        ? `Pico de operaciones: ${analytics.peakOpsBucket.label} (${analytics.peakOpsBucket.operations})`
                        : 'Sin operaciones registradas aún'}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-[var(--sk-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#7852B2]" />
                      <span>Vistas</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#2E7D6B]" />
                      <span>Operaciones (bolsa + compras)</span>
                    </span>
                  </div>
                </div>

                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox="0 0 720 170"
                    className="w-full min-w-[540px] h-44"
                    role="img"
                    aria-label="Distribución horaria de vistas y operaciones"
                  >
                    <line
                      x1="0"
                      y1="140"
                      x2="720"
                      y2="140"
                      stroke="var(--sk-border)"
                      strokeWidth="1"
                    />
                    {analytics.hourlyBuckets.map((b, idx) => {
                      const slotX = idx * 30;
                      const viewHeight =
                        b.views > 0
                          ? Math.max(
                              4,
                              Math.round(
                                (b.views / analytics.maxHourlyActivity) * 124
                              )
                            )
                          : 2;
                      const opsHeight =
                        b.operations > 0
                          ? Math.max(
                              4,
                              Math.round(
                                (b.operations / analytics.maxHourlyActivity) *
                                  124
                              )
                            )
                          : 2;
                      return (
                        <g key={b.hour}>
                          <rect
                            x={slotX + 4}
                            y={140 - viewHeight}
                            width="10"
                            height={viewHeight}
                            rx="2"
                            fill="#7852B2"
                            opacity={b.views > 0 ? 0.9 : 0.16}
                          >
                            <title>
                              {b.label}: {b.views} vistas
                            </title>
                          </rect>
                          <rect
                            x={slotX + 16}
                            y={140 - opsHeight}
                            width="10"
                            height={opsHeight}
                            rx="2"
                            fill="#2E7D6B"
                            opacity={b.operations > 0 ? 0.92 : 0.16}
                          >
                            <title>
                              {b.label}: {b.operations} operaciones ({b.orders}{' '}
                              compras)
                            </title>
                          </rect>
                          {idx % 2 === 0 && (
                            <text
                              x={slotX + 15}
                              y="158"
                              textAnchor="middle"
                              fontSize="10"
                              fill="var(--sk-muted)"
                              fontFamily="monospace"
                            >
                              {String(b.hour).padStart(2, '0')}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Superadmin Top Viewed vs Top Purchased */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--sk-text)]">
                        Lo que más se ve
                      </h2>
                      <p className="text-xs text-[var(--sk-muted)]">
                        Productos con más aperturas de detalle en la tienda
                      </p>
                    </div>
                    <Eye className="w-4 h-4 text-[var(--sk-primary)]" />
                  </div>

                  {analytics.topViewedProducts.length === 0 ? (
                    <p className="text-xs text-[var(--sk-muted)] py-6 text-center">
                      Todavía no hay vistas de productos registradas por visitantes.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--sk-border)]">
                      {analytics.topViewedProducts.map((item, idx) => (
                        <div
                          key={item.key}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-5 text-xs font-mono tabular-nums text-[var(--sk-muted)] shrink-0">
                              #{idx + 1}
                            </span>
                            {item.imageUrl ? (
                              <div className="w-10 h-10 rounded-lg overflow-hidden border border-[var(--sk-border)] shrink-0">
                                <SafeImage
                                  src={item.imageUrl}
                                  alt={item.name}
                                  fallbackTitle={item.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            ) : null}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[var(--sk-text)] truncate">
                                {item.name}
                              </p>
                              <p className="text-xs text-[var(--sk-muted)] truncate">
                                {item.category || 'Catálogo'}
                                {item.price > 0
                                  ? ` · ${formatCurrency(item.price)}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-mono tabular-nums font-semibold text-[var(--sk-primary)] shrink-0">
                            {item.views} {item.views === 1 ? 'vista' : 'vistas'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--sk-text)]">
                        Lo que más se compra
                      </h2>
                      <p className="text-xs text-[var(--sk-muted)]">
                        Unidades vendidas y facturación por diseño
                      </p>
                    </div>
                    <ShoppingBag className="w-4 h-4 text-[var(--sk-mint)]" />
                  </div>

                  {analytics.topPurchasedProducts.length === 0 ? (
                    <p className="text-xs text-[var(--sk-muted)] py-6 text-center">
                      Todavía no hay compras concretadas en la tienda.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--sk-border)]">
                      {analytics.topPurchasedProducts.map((item, idx) => (
                        <div
                          key={item.key}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-5 text-xs font-mono tabular-nums text-[var(--sk-muted)] shrink-0">
                              #{idx + 1}
                            </span>
                            {item.imageUrl ? (
                              <div className="w-10 h-10 rounded-lg overflow-hidden border border-[var(--sk-border)] shrink-0">
                                <SafeImage
                                  src={item.imageUrl}
                                  alt={item.name}
                                  fallbackTitle={item.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            ) : null}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[var(--sk-text)] truncate">
                                {item.name}
                              </p>
                              <p className="text-xs text-[var(--sk-muted)] tabular-nums">
                                {item.units}{' '}
                                {item.units === 1 ? 'unidad' : 'unidades'}
                                {item.category ? ` · ${item.category}` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-mono tabular-nums font-semibold text-[var(--sk-mint)] shrink-0">
                            {formatCurrency(item.revenue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Superadmin Joining Customers Feed (Read-Only) */}
              <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--sk-text)]">
                      Clientes que se suman ({customers.length})
                    </h2>
                    <p className="text-xs text-[var(--sk-muted)]">
                      Últimos clientes registrados por orden de ingreso · Compras sin registro: {analytics.guestOrdersCount}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-xs text-[var(--sk-muted)]">
                    <UserCheck className="w-4 h-4 text-[var(--sk-primary)]" />
                    <span>Vista de seguimiento (sin borrado)</span>
                  </div>
                </div>

                {analytics.recentCustomers.length === 0 ? (
                  <p className="text-xs text-[var(--sk-muted)] py-6 text-center">
                    Los nuevos clientes irán apareciendo aquí a medida que se sumen con su primera compra.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--sk-border)]">
                    {analytics.recentCustomers.map((cust) => {
                      const joinedAt = toJsDate(cust.createdAt);
                      return (
                        <div
                          key={cust.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--sk-text)] truncate">
                              {cust.name}
                            </p>
                            <p className="text-xs text-[var(--sk-muted)] truncate">
                              {cust.email}
                              {cust.city ? ` · ${cust.city}` : ''}
                              {joinedAt
                                ? ` · Se sumó el ${joinedAt.toLocaleDateString('es-AR')}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 text-xs tabular-nums">
                            <span className="text-[var(--sk-muted)]">
                              {cust.ordersCount}{' '}
                              {cust.ordersCount === 1 ? 'compra' : 'compras'}
                            </span>
                            <span className="font-mono font-semibold text-[var(--sk-primary)]">
                              {formatCurrency(cust.totalSpent)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-[var(--sk-text)]">
                    Rendimiento por categoría
                  </h2>
                  <p className="text-xs text-[var(--sk-muted)]">
                    Volumen estimado según unidades vendidas en catálogo
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {analytics.categoryTotals.map((row) => {
                  const widthPct = Math.max(
                    4,
                    Math.round((row.revenue / analytics.maxCatRevenue) * 100)
                  );
                  return (
                    <div key={row.category}>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[var(--sk-text)]">
                          {row.category}{' '}
                          <span className="text-[var(--sk-muted)] font-normal tabular-nums">
                            · {row.units} u.
                          </span>
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--sk-text)]">
                          {formatCurrency(row.revenue)}
                        </span>
                      </div>
                      <svg
                        className="w-full h-3 rounded-full overflow-hidden bg-[var(--sk-canvas)]"
                        role="img"
                        aria-label={`${row.category}: ${formatCurrency(row.revenue)}`}
                      >
                        <rect
                          x="0"
                          y="0"
                          width={`${widthPct}%`}
                          height="12"
                          rx="6"
                          fill="var(--sk-primary)"
                        />
                      </svg>
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 pt-5 border-t border-[var(--sk-border)] grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
                <div>
                  <p className="text-xs text-[var(--sk-muted)]">Mercado Pago</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-[#009EE3]">
                    {analytics.paymentBreakdown.mercadopago}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--sk-muted)]">Tarjeta</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-[var(--sk-text)]">
                    {analytics.paymentBreakdown.card}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--sk-muted)]">Transferencia</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-[var(--sk-text)]">
                    {analytics.paymentBreakdown.transfer}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--sk-muted)]">Contra entrega</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-[var(--sk-text)]">
                    {analytics.paymentBreakdown.cod}
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6">
              <h2 className="text-base font-semibold text-[var(--sk-text)] mb-4">
                Piezas más elegidas
              </h2>
              {analytics.topProducts.length === 0 ? (
                <p className="text-xs text-[var(--sk-muted)] py-6 text-center">
                  Todavía no hay productos cargados en el catálogo.
                </p>
              ) : (
                <div className="divide-y divide-[var(--sk-border)]">
                  {analytics.topProducts.map((prod) => (
                    <div
                      key={prod.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--sk-text)] truncate">
                          {prod.name}
                        </p>
                        <p className="text-xs text-[var(--sk-muted)] tabular-nums">
                          {prod.salesCount} vendidas · Stock: {prod.stock}
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-semibold text-[var(--sk-primary)] shrink-0">
                        {formatCurrency(prod.price)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FULL SITE, SHIPPING, WHATSAPP & MERCADO PAGO OAUTH */}
      {activeTab === 'site' && (
        <div className="space-y-6">
          {/* Quick Shipping, Payments & WhatsApp Summary Card (Mercado Pago OAuth now lives inside "Envío, Pagos y WhatsApp"; Redirect URI hidden) */}
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[var(--sk-primary)]">
                <Truck className="w-4 h-4" />
                <h2 className="text-sm font-semibold text-[var(--sk-text)]">
                  Envío, Pagos y WhatsApp directo
                </h2>
              </div>
              <p className="text-xs text-[var(--sk-muted)] leading-relaxed">
                Envío actual:{' '}
                <strong className="font-mono text-[var(--sk-text)]">
                  {draftConfig.shippingCost === 0
                    ? 'Gratis'
                    : formatCurrency(draftConfig.shippingCost)}
                </strong>
                {draftConfig.freeShippingThreshold > 0 &&
                draftConfig.shippingCost > 0
                  ? ` (gratis desde ${formatCurrency(
                      draftConfig.freeShippingThreshold
                    )})`
                  : ''}{' '}
                · Mercado Pago OAuth:{' '}
                <strong className="text-[var(--sk-text)]">
                  {mpStatus?.connected
                    ? `Conectado (${mpStatus.nickname || 'Mercado Pago'})`
                    : 'Sin vincular'}
                </strong>{' '}
                · Alias:{' '}
                <strong className="font-mono text-[var(--sk-text)]">
                  {draftConfig.bankTransferAlias || 'Sin definir'}
                </strong>{' '}
                · WhatsApp:{' '}
                <strong className="font-mono text-[var(--sk-text)]">
                  {draftConfig.texts.whatsappNumber || 'Sin número cargado'}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSiteEditorTab('shipping')}
              className="self-start md:self-auto px-4 py-2.5 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-primary)] text-xs font-semibold text-[var(--sk-primary)] rounded-xl cursor-pointer whitespace-nowrap shrink-0"
            >
              Abrir Envío, Pagos y WhatsApp directo
            </button>
          </div>

          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--sk-border)]">
              <div>
                <h2 className="text-lg font-semibold text-[var(--sk-text)]">
                  Editor completo de la tienda
                </h2>
                <p className="text-xs text-[var(--sk-muted)]">
                  Modificá textos, envío, WhatsApp, colores, tipografía, tamaños de fotos y categorías en tiempo real.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onEnterLiveEditMode(siteEditorTab)}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-primary)] text-xs font-semibold text-[var(--sk-primary)] rounded-xl cursor-pointer whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Ver y editar sobre la tienda</span>
              </button>
            </div>

            <SiteConfigEditorContent
              draftConfig={draftConfig}
              onChangeDraft={onChangeDraft}
              activeTab={siteEditorTab}
              onTabChange={setSiteEditorTab}
              onSave={onSaveSiteConfig}
              onResetDefaults={onResetSiteConfig}
              saving={savingSiteConfig}
              isDirty={isSiteDirty}
              saveFeedback={siteSaveFeedback}
              userRole={userRole}
              mpStatus={mpStatus}
              mpLoading={mpLoading}
              mpFeedback={mpFeedback}
              onConnectMercadoPago={onConnectMercadoPago}
              onDisconnectMercadoPago={onDisconnectMercadoPago}
            />
          </div>
        </div>
      )}

      {/* TAB 3: INVENTORY & PRODUCTS */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative sm:w-72">
              <Search className="w-4 h-4 text-[var(--sk-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Buscar en inventario..."
                className="w-full pl-10 pr-3.5 py-2 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
              />
            </div>

            {products.length > 0 && (
              confirmClearProducts ? (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    disabled={clearingProducts}
                    onClick={handleClearAllProducts}
                    className="px-3.5 py-2 min-h-[40px] bg-[#9E2A4D] text-white text-xs font-medium rounded-xl cursor-pointer"
                  >
                    {clearingProducts
                      ? 'Vaciando...'
                      : `Confirmar vaciar (${products.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearProducts(false)}
                    className="px-3 py-2 min-h-[40px] text-xs text-[var(--sk-muted)] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearProducts(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-[var(--sk-surface)] border border-[var(--sk-border)] text-xs font-medium text-[#9E2A4D] hover:bg-[#FDF1F4] rounded-xl cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Vaciar inventario</span>
                </button>
              )
            )}
          </div>

          {products.length === 0 ? (
            <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-10 text-center space-y-4">
              <p className="font-display text-2xl font-semibold text-[var(--sk-text)]">
                Base de datos de productos vacía
              </p>
              <p className="text-xs text-[var(--sk-muted)] max-w-md mx-auto">
                No hay artículos ni datos de muestra cargados. Tocá &ldquo;Nuevo producto&rdquo; para publicar tu primer diseño con foto desde tu dispositivo.
              </p>
              <button
                type="button"
                onClick={onOpenNewProduct}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-xs sm:text-sm font-medium rounded-xl cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo producto</span>
              </button>
            </div>
          ) : (
          <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl overflow-hidden">
            <div className="divide-y divide-[var(--sk-border)]">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-[var(--sk-canvas)] border border-[var(--sk-border)] shrink-0">
                      <SafeImage
                        src={product.imageUrl}
                        alt={product.name}
                        fallbackTitle={product.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--sk-text)] truncate">
                        {product.name}
                      </p>
                      <p className="text-xs text-[var(--sk-muted)] mt-0.5 tabular-nums">
                        {product.category} ·{' '}
                        <span className="font-mono font-medium text-[var(--sk-text)]">
                          {formatCurrency(product.price)}
                        </span>{' '}
                        · {product.active ? 'Visible en tienda' : 'Pausado'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 justify-between md:justify-end">
                    <div className="inline-flex items-center border border-[var(--sk-border)] rounded-xl bg-[var(--sk-canvas)]">
                      <button
                        type="button"
                        onClick={() => handleQuickStockDelta(product, -1)}
                        disabled={product.stock <= 0}
                        aria-label={`Reducir stock de ${product.name}`}
                        className="w-10 h-10 flex items-center justify-center text-[var(--sk-text)] hover:bg-[var(--sk-surface)] disabled:opacity-40 rounded-l-xl cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-mono tabular-nums font-semibold text-[var(--sk-text)]">
                        Stock: {product.stock}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuickStockDelta(product, 1)}
                        aria-label={`Aumentar stock de ${product.name}`}
                        className="w-10 h-10 flex items-center justify-center text-[var(--sk-text)] hover:bg-[var(--sk-surface)] rounded-r-xl cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleProductActive(product)}
                      className={`px-3 py-2 min-h-[40px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        product.active
                          ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
                          : 'bg-[var(--sk-canvas)] border-[var(--sk-border)] text-[var(--sk-muted)]'
                      }`}
                    >
                      {product.active ? 'Activo' : 'Pausado'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEditProduct(product)}
                      aria-label={`Editar ${product.name}`}
                      className="w-10 h-10 flex items-center justify-center rounded-xl border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[var(--sk-text)] hover:bg-[var(--sk-canvas)] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>

                    {confirmDeleteId === product.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(product.id)}
                          className="px-2.5 py-2 min-h-[40px] bg-[#9E2A4D] text-white text-xs font-medium rounded-xl cursor-pointer"
                        >
                          Eliminar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-2 min-h-[40px] text-xs text-[var(--sk-muted)] cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(product.id)}
                        aria-label={`Eliminar ${product.name}`}
                        className="w-10 h-10 flex items-center justify-center rounded-xl border border-[var(--sk-border)] text-[var(--sk-muted)] hover:text-[#9E2A4D] hover:bg-[#FDF1F4] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          )}
        </div>
      )}

      {/* TAB 4: ORDERS MANAGEMENT */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {orderActionFeedback && (
            <div
              role="status"
              className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
                orderActionFeedback.type === 'success'
                  ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
                  : 'bg-[#FDF1F4] border-[#EBC7D3] text-[#9E2A4D]'
              }`}
            >
              <span>{orderActionFeedback.message}</span>
              <button
                type="button"
                onClick={() => setOrderActionFeedback(null)}
                aria-label="Cerrar aviso"
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setOrderStatusFilter('all')}
                className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  orderStatusFilter === 'all'
                    ? 'bg-[var(--sk-primary)] text-white'
                    : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)]'
                }`}
              >
                Todos
              </button>
              {ORDER_STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setOrderStatusFilter(opt.value)}
                  className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    orderStatusFilter === opt.value
                      ? 'bg-[var(--sk-primary)] text-white'
                      : 'bg-[var(--sk-surface)] border border-[var(--sk-border)] text-[var(--sk-muted)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-[var(--sk-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Buscar # pedido o cliente..."
                  className="w-full pl-10 pr-3.5 py-2 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                />
              </div>

              {orders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmClearAllOrders(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] text-xs font-medium text-[#9E2A4D] hover:bg-[#FDF1F4] rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar historial</span>
                </button>
              )}
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-10 text-center">
              <p className="text-sm text-[var(--sk-muted)]">
                No hay pedidos registrados con este filtro todavía.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const isExpanded = expandedOrderId === order.id;
                const isTransferPending =
                  order.paymentMethod === 'transfer' &&
                  order.paymentStatus === 'pending' &&
                  order.status !== 'cancelado';
                const isRefundProofPending =
                  order.refundVerificationStatus === 'pending_verification';
                const canReviewRefund =
                  order.paymentMethod !== 'mercadopago' &&
                  order.paymentMethod !== 'cod' &&
                  order.paymentStatus !== 'refunded' &&
                  (order.status === 'cancelado' ||
                    isRefundProofPending ||
                    order.refundVerificationStatus === 'rejected');

                return (
                  <div
                    key={order.id}
                    className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-4 sm:p-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOrderId(isExpanded ? null : order.id)
                        }
                        className="text-left cursor-pointer min-w-0"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-mono text-sm font-semibold text-[var(--sk-text)]">
                            #{order.orderNumber} · {order.customerName}
                          </p>
                          {order.isGuest && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#F4EFFB] border border-[#E7DCF5] text-[10px] font-semibold text-[#7852B2]">
                              Sin registro
                            </span>
                          )}
                          {isTransferPending && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#FFF6E5] border border-[#F3D8A4] text-[10px] font-semibold text-[#9A5B13]">
                              Transferencia por confirmar
                            </span>
                          )}
                          {isRefundProofPending && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#FFF6E5] border border-[#F3D8A4] text-[10px] font-semibold text-[#9A5B13]">
                              Devolución por verificar comprobante
                            </span>
                          )}
                          {order.refundVerificationStatus === 'rejected' && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#FDF1F4] border border-[#EBC7D3] text-[10px] font-semibold text-[#9E2A4D]">
                              Comprobante rechazado
                            </span>
                          )}
                          {order.paymentStatus === 'refunded' && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#EBF7F0] border border-[#C6E6D4] text-[10px] font-semibold text-[#2E7D6B]">
                              Dinero devuelto
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--sk-muted)] mt-0.5 truncate">
                          {order.shippingCity || 'Retiro / envío a coordinar'} ·{' '}
                          {order.items.length}{' '}
                          {order.items.length === 1 ? 'ítem' : 'ítems'} ·{' '}
                          <span className="font-mono tabular-nums font-medium text-[var(--sk-text)]">
                            {formatCurrency(order.total)}
                          </span>
                        </p>
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={order.status}
                          onChange={(e) =>
                            handleOrderStatusChange(
                              order,
                              e.target.value as OrderStatus
                            )
                          }
                          aria-label={`Estado del pedido ${order.orderNumber}`}
                          className="px-3 py-2 min-h-[40px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs font-medium text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)] cursor-pointer"
                        >
                          {ORDER_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedOrderId(isExpanded ? null : order.id)
                          }
                          className="px-3 py-2 min-h-[40px] text-xs font-medium text-[var(--sk-primary)] hover:bg-[var(--sk-canvas)] rounded-xl cursor-pointer"
                        >
                          {isExpanded ? 'Ocultar' : 'Detalle'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-4 pt-4 border-t border-[var(--sk-border)] space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[var(--sk-muted)]">
                          <div>
                            <p className="font-semibold text-[var(--sk-text)] mb-0.5">
                              Contacto y envío
                            </p>
                            <p>{order.customerEmail}</p>
                            <p>{order.customerPhone}</p>
                            <p>
                              {order.shippingAddress || order.shippingCity
                                ? [order.shippingAddress, order.shippingCity]
                                    .filter(Boolean)
                                    .join(', ')
                                : 'Retiro o entrega a coordinar por contacto'}
                            </p>
                          </div>
                          <div>
                            <p className="font-semibold text-[var(--sk-text)] mb-0.5">
                              Pago y comprobante
                            </p>
                            <p>
                              Método:{' '}
                              {order.paymentMethod === 'mercadopago'
                                ? 'Mercado Pago'
                                : order.paymentMethod === 'card'
                                  ? `Tarjeta •••• ${order.paymentLast4}`
                                  : order.paymentMethod === 'transfer'
                                    ? 'Transferencia bancaria'
                                    : 'Contra entrega'}
                            </p>
                            <p>Ref: {order.paymentReference}</p>
                            <p>
                              Estado pago:{' '}
                              <strong className="text-[var(--sk-text)]">
                                {order.paymentStatus === 'paid'
                                  ? 'Acreditado'
                                  : order.paymentStatus === 'refunded'
                                    ? `Reembolsado${order.refundId ? ` (#${order.refundId})` : ''}`
                                    : 'Pendiente'}
                              </strong>
                            </p>
                          </div>
                        </div>

                        {order.paymentMethod === 'transfer' &&
                          order.transferReceiptUrl && (
                            <div className="p-3 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <img
                                  src={order.transferReceiptUrl}
                                  alt={`Comprobante de transferencia ${order.orderNumber}`}
                                  className="w-12 h-12 rounded-lg object-cover border border-[var(--sk-border)]"
                                />
                                <div>
                                  <p className="font-semibold text-[var(--sk-text)]">
                                    Comprobante de pago recibido
                                  </p>
                                  <p className="text-[11px] text-[var(--sk-muted)]">
                                    Verificá la acreditación antes de habilitar el envío o aprobar devolución.
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setTransferPreviewUrl(
                                    order.transferReceiptUrl!
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-xs font-medium text-[var(--sk-text)] cursor-pointer"
                              >
                                <FileImage className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
                                <span>Ampliar comprobante</span>
                              </button>
                            </div>
                          )}

                        {(order.refundVerificationStatus &&
                          order.refundVerificationStatus !== 'none') ||
                        order.refundProofUrl ? (
                          <div
                            className={`p-3 rounded-xl border space-y-2 ${
                              order.refundVerificationStatus === 'approved'
                                ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
                                : order.refundVerificationStatus === 'rejected'
                                  ? 'bg-[#FDF1F4] border-[#EBC7D3] text-[#9E2A4D]'
                                  : 'bg-[#FFF6E5] border-[#F3D8A4] text-[#9A5B13]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 font-semibold">
                                {order.refundVerificationStatus === 'approved' ? (
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                ) : (
                                  <Clock className="w-4 h-4 shrink-0" />
                                )}
                                <span>
                                  {order.refundVerificationStatus === 'approved'
                                    ? `Devolución verificada y aprobada${order.refundId ? ` (#${order.refundId})` : ''}`
                                    : order.refundVerificationStatus === 'rejected'
                                      ? 'Comprobante de devolución rechazado'
                                      : 'Solicitud de devolución pendiente de verificación'}
                                </span>
                              </div>
                              {order.refundProofUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTransferPreviewUrl(order.refundProofUrl!)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/80 rounded-lg text-[11px] font-semibold cursor-pointer"
                                >
                                  <FileImage className="w-3 h-3" />
                                  <span>Ver comprobante cliente</span>
                                </button>
                              )}
                            </div>
                            {order.refundBankInfo && (
                              <p className="text-[11px]">
                                Alias / CBU de reintegro:{' '}
                                <strong className="font-mono">
                                  {order.refundBankInfo}
                                </strong>
                              </p>
                            )}
                            {order.refundAdminNote && (
                              <p className="text-[11px]">
                                Nota: {order.refundAdminNote}
                              </p>
                            )}
                            {order.adminRefundReceiptUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setTransferPreviewUrl(
                                    order.adminRefundReceiptUrl!
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold underline cursor-pointer"
                              >
                                <FileImage className="w-3 h-3" />
                                <span>Ver comprobante de reintegro enviado</span>
                              </button>
                            )}
                          </div>
                        ) : null}

                        <div className="bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl p-3 space-y-2">
                          <p className="font-semibold text-[var(--sk-text)]">
                            Especificaciones de taller
                          </p>
                          {order.items.map((item, i) => (
                            <div
                              key={i}
                              className="flex justify-between gap-2 text-[var(--sk-text)]"
                            >
                              <div>
                                <p className="font-medium">
                                  {item.quantity}x {item.productName} (
                                  {item.selectedColor})
                                </p>
                                {(item.customText || item.customNote) && (
                                  <p className="text-[var(--sk-primary)]">
                                    {item.customText
                                      ? `Bordado: "${item.customText}" `
                                      : ''}
                                    {item.customNote
                                      ? `· Nota: ${item.customNote}`
                                      : ''}
                                  </p>
                                )}
                              </div>
                              <span className="font-mono tabular-nums">
                                {formatCurrency(item.unitPrice * item.quantity)}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {isTransferPending && (
                              <button
                                type="button"
                                onClick={() => setConfirmTransferOrder(order)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[#2E7D6B] hover:opacity-90 text-white rounded-xl text-xs font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Confirmar pago y habilitar envío</span>
                              </button>
                            )}

                            {canReviewRefund && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenVerifyRefundModal(order)
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[#7852B2] hover:opacity-90 text-white rounded-xl text-xs font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {isRefundProofPending
                                    ? 'Verificar comprobante y devolver dinero'
                                    : 'Registrar devolución con comprobante'}
                                </span>
                              </button>
                            )}

                            {order.paymentMethod === 'mercadopago' &&
                              (order.paymentStatus === 'paid' ||
                                order.paymentStatus === 'refunded' ||
                                Boolean(order.mpPaymentId)) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenMpReceipt(order)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[#E8F4FD] border border-[#CBE6F7] text-[#007BB5] rounded-xl text-xs font-semibold cursor-pointer"
                                >
                                  <Receipt className="w-3.5 h-3.5" />
                                  <span>Ver comprobante Mercado Pago</span>
                                </button>
                              )}

                            {order.status !== 'cancelado' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMarkManualRefundVerifiedOnCancel(false);
                                  setCancelRefundRef('');
                                  setCancelRefundNote('');
                                  setConfirmCancelOrder(order);
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[#FDF1F4] border border-[#EBC7D3] text-[#9E2A4D] rounded-xl text-xs font-semibold cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>
                                  {order.paymentMethod === 'mercadopago'
                                    ? 'Cancelar y devolver automático MP'
                                    : order.paymentMethod !== 'cod'
                                      ? 'Cancelar y gestionar devolución'
                                      : 'Cancelar pedido'}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOrder(order)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] text-[#9E2A4D] hover:bg-[#FDF1F4] rounded-xl text-xs font-medium cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar pedido</span>
                            </button>
                          </div>

                          <a
                            href={buildWhatsAppUrl(
                              order.customerPhone ||
                                draftConfig.texts.whatsappNumber,
                              `Hola ${order.customerName}! Te escribimos de ${draftConfig.brandName} sobre tu pedido #${order.orderNumber}.`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] hover:opacity-90 rounded-xl text-xs font-medium text-[var(--sk-text)]"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[var(--sk-primary)]" />
                            <span>Escribir por WhatsApp</span>
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: CUSTOMERS CRM */}
      {activeTab === 'customers' && (
        <div className="space-y-4">
          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-[var(--sk-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Buscar cliente por nombre o ciudad..."
              className="w-full pl-10 pr-3.5 py-2 min-h-[42px] bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
            />
          </div>

          {filteredCustomers.length === 0 ? (
            <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-10 text-center">
              <p className="text-sm text-[var(--sk-muted)]">
                Los perfiles de clientes aparecerán automáticamente al confirmarse los pedidos.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCustomers.map((cust) => {
                const isEditingNote = editingNoteUid === cust.id;
                const custOrdersCount = orders.filter(
                  (o) => o.userId === cust.uid
                ).length;

                return (
                  <div
                    key={cust.id}
                    className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-[var(--sk-text)] truncate">
                          {cust.name}
                        </p>
                        <p className="text-xs text-[var(--sk-muted)] truncate">
                          {cust.email} · {cust.phone}
                        </p>
                        <p className="text-xs text-[var(--sk-muted)] mt-0.5 truncate">
                          {cust.address}, {cust.city}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-mono tabular-nums font-semibold text-[var(--sk-primary)]">
                          {formatCurrency(cust.totalSpent)}
                        </p>
                        <p className="text-xs text-[var(--sk-muted)] tabular-nums">
                          {cust.ordersCount}{' '}
                          {cust.ordersCount === 1 ? 'pedido' : 'pedidos'}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[var(--sk-border)] space-y-3">
                      {isEditingNote ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            maxLength={500}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Preferencias de telas, colores favoritos o notas..."
                            className="w-full px-3 py-2 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-xs text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                          />
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingNoteUid(null)}
                              className="px-3 py-1.5 text-xs text-[var(--sk-muted)] cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={savingNote}
                              onClick={() => handleSaveCustomerNote(cust.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[var(--sk-primary)] text-white text-xs font-medium rounded-lg cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Guardar nota</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-xs text-[var(--sk-muted)] italic">
                            {cust.notes || 'Sin notas CRM registradas.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteUid(cust.id);
                              setNoteDraft(cust.notes || '');
                            }}
                            className="text-xs font-medium text-[var(--sk-primary)] hover:underline shrink-0 cursor-pointer"
                          >
                            Editar nota
                          </button>
                        </div>
                      )}

                      {!isSuperAdmin ? (
                        <div className="pt-2 border-t border-[var(--sk-border)] flex flex-wrap items-center justify-end gap-2">
                          {custOrdersCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmCustomerDelete({
                                  customer: cust,
                                  mode: 'orders_only',
                                })
                              }
                              className="px-2.5 py-1.5 text-[11px] font-medium text-[#9A5B13] bg-[#FFF6E5] border border-[#F3D8A4] rounded-lg cursor-pointer"
                            >
                              Eliminar historial ({custOrdersCount})
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmCustomerDelete({
                                customer: cust,
                                mode: 'customer_and_orders',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#9E2A4D] bg-[#FDF1F4] border border-[#EBC7D3] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Eliminar cliente e historial</span>
                          </button>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-[var(--sk-border)] flex items-center justify-end gap-1.5 text-[11px] text-[var(--sk-muted)]">
                          <Lock className="w-3 h-3" />
                          <span>
                            Solo Admin puede eliminar clientes o historiales
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: CAPACITACIONES Y MEMBRESÍA */}
      {activeTab === 'workshops' && user && (
        <AdminWorkshopsTab
          user={user}
          draftConfig={draftConfig}
          onChangeDraft={onChangeDraft}
          onSaveSiteConfig={onSaveSiteConfig}
          savingSiteConfig={savingSiteConfig}
        />
      )}

      {/* TAB 6: SUPERADMIN TEAM & ADMIN CREATION */}
      {activeTab === 'team' && isSuperAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Create Admin Invite Form */}
          <div className="lg:col-span-5 bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--sk-text)]">
                Crear cuenta Admin o Superadmin
              </h2>
              <p className="text-xs text-[var(--sk-muted)] mt-1 leading-relaxed">
                Autorizá el correo de Google de una colaboradora. Al iniciar sesión en la tienda desde Panel Admin, recibirá acceso inmediato según su rol.
              </p>
            </div>

            <form onSubmit={handleCreateAdminInvite} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Nombre de la persona
                </label>
                <input
                  type="text"
                  required
                  minLength={1}
                  maxLength={100}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Ej: Valentina · Taller"
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Correo de Google autorizado
                </label>
                <input
                  type="email"
                  required
                  maxLength={150}
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colaboradora@gmail.com"
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sk-text)] mb-1">
                  Rol asignado
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as AdminRole)}
                  className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl text-sm text-[var(--sk-text)] focus:outline-none focus:border-[var(--sk-primary)]"
                >
                  <option value="admin">
                    Admin (Edita textos, fotos, colores, productos y pedidos)
                  </option>
                  <option value="superadmin">
                    Superadmin (Control total + crear/revocar admins)
                  </option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearDataOnInvite}
                  onChange={(e) => setClearDataOnInvite(e.target.checked)}
                  className="mt-0.5 rounded accent-[var(--sk-primary)]"
                />
                <span className="text-xs text-[var(--sk-text)] leading-relaxed">
                  <strong>Comenzar cuenta 100% vacía:</strong> vaciar productos, pedidos, capacitaciones y métricas previas al autorizar este admin (clientes y datos de cobro se mantienen protegidos).
                </span>
              </label>

              {inviteFeedback && (
                <p className="text-xs font-medium text-[var(--sk-mint)]">
                  {inviteFeedback}
                </p>
              )}

              <button
                type="submit"
                disabled={creatingInvite}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-[var(--sk-primary)] hover:bg-[var(--sk-primary-hover)] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {creatingInvite ? 'Autorizando...' : 'Crear / autorizar Admin'}
                </span>
              </button>
            </form>

            <div className="pt-4 border-t border-[var(--sk-border)] space-y-2">
              <p className="text-xs font-semibold text-[var(--sk-text)]">
                Reiniciar tienda y base de datos
              </p>
              <p className="text-[11px] text-[var(--sk-muted)] leading-relaxed">
                Si quedaron datos de otra cuenta (productos: {products.length}, pedidos: {orders.length}, clientes: {customers.length}), podés vaciar todo ahora para dejar el proyecto completamente en cero.
              </p>
              <button
                type="button"
                onClick={() => setConfirmWipeStore(true)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] bg-[#FDF1F4] border border-[#EBC7D3] hover:opacity-90 text-[#9E2A4D] text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Vaciar toda la base de datos (comenzar 100% vacío)</span>
              </button>
            </div>
          </div>

          {/* Active Admins & Pending Invites */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--sk-text)]">
                  Cuentas activas ({admins.length + 1})
                </h2>
              </div>

              <div className="divide-y divide-[var(--sk-border)]">
                {/* Bootstrapped Owner */}
                <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--sk-text)]">
                      Superadmin Principal (Propietaria)
                    </p>
                    <p className="text-xs text-[var(--sk-muted)]">
                      turok2soe@gmail.com · Acceso permanente
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[var(--sk-primary)]">
                    Superadmin
                  </span>
                </div>

                {admins.map((adm) => (
                  <div
                    key={adm.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--sk-text)] truncate">
                        {adm.name}
                      </p>
                      <p className="text-xs text-[var(--sk-muted)] truncate">
                        {adm.email} · {adm.active ? 'Activo' : 'Pausado'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={adm.role}
                        onChange={(e) =>
                          handleChangeAdminRole(adm, e.target.value as AdminRole)
                        }
                        aria-label={`Rol de ${adm.email}`}
                        className="px-2.5 py-1.5 min-h-[36px] bg-[var(--sk-canvas)] border border-[var(--sk-border)] rounded-lg text-xs font-medium text-[var(--sk-text)]"
                      >
                        <option value="admin">Admin</option>
                        <option value="superadmin">Superadmin</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleToggleAdminRecord(adm)}
                        className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium border cursor-pointer ${
                          adm.active
                            ? 'bg-[#EBF7F0] border-[#C6E6D4] text-[#2E7D6B]'
                            : 'bg-[var(--sk-canvas)] border-[var(--sk-border)] text-[var(--sk-muted)]'
                        }`}
                      >
                        {adm.active ? 'Activo' : 'Pausado'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRevokeAdminRecord(adm)}
                        aria-label={`Revocar ${adm.email}`}
                        className="w-9 h-9 flex items-center justify-center rounded-lg border border-[var(--sk-border)] text-[#9E2A4D] hover:bg-[#FDF1F4] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {pendingInvites.length > 0 && (
              <div className="bg-[var(--sk-surface)] border border-[var(--sk-border)] rounded-2xl p-5 sm:p-6 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--sk-text)]">
                  Invitaciones pendientes de primer ingreso ({pendingInvites.length})
                </h3>
                <div className="divide-y divide-[var(--sk-border)]">
                  {pendingInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--sk-text)] truncate">
                          {inv.name} ({inv.role})
                        </p>
                        <p className="text-xs text-[var(--sk-muted)] truncate">
                          {inv.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePendingInvite(inv.id)}
                        className="px-3 py-1.5 text-xs font-medium text-[#9E2A4D] hover:bg-[#FDF1F4] rounded-lg cursor-pointer"
                      >
                        Revocar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Admin Confirm Order Cancellation & Auto/Verified Refund */}
      {confirmCancelOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar cancelación y devolución"
          onClick={() => !processingOrderCancel && setConfirmCancelOrder(null)}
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
                      Se cancelará el pedido de{' '}
                      <strong className="text-[#1E1B24]">
                        {confirmCancelOrder.customerName}
                      </strong>
                      , se verificará Mercado Pago OAuth para emitir la{' '}
                      <strong className="text-[#1E1B24]">
                        devolución automática de{' '}
                        {formatCurrency(confirmCancelOrder.total)}
                      </strong>{' '}
                      si fue abonado y se restaurará el stock en catálogo.
                    </>
                  ) : (
                    <>
                      Se cancelará el pedido de{' '}
                      <strong className="text-[#1E1B24]">
                        {confirmCancelOrder.customerName}
                      </strong>{' '}
                      y se devolverán las unidades al inventario.
                    </>
                  )}
                </p>
              </div>
            </div>

            {confirmCancelOrder.paymentMethod !== 'mercadopago' &&
              confirmCancelOrder.paymentMethod !== 'cod' &&
              confirmCancelOrder.paymentStatus !== 'refunded' && (
                <div className="p-3.5 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl space-y-2.5 text-xs">
                  {confirmCancelOrder.refundProofUrl ||
                  confirmCancelOrder.transferReceiptUrl ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1E1B24]">
                          Comprobante del cliente disponible
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setTransferPreviewUrl(
                              (confirmCancelOrder.refundProofUrl ||
                                confirmCancelOrder.transferReceiptUrl)!
                            )
                          }
                          className="text-[11px] font-semibold text-[#7852B2] underline cursor-pointer"
                        >
                          Ver comprobante
                        </button>
                      </div>
                      <label className="flex items-start gap-2 cursor-pointer text-[#1E1B24]">
                        <input
                          type="checkbox"
                          checked={markManualRefundVerifiedOnCancel}
                          onChange={(e) =>
                            setMarkManualRefundVerifiedOnCancel(
                              e.target.checked
                            )
                          }
                          className="mt-0.5 accent-[#2E7D6B]"
                        />
                        <span>
                          Ya verifiqué el comprobante del cliente y confirmo la devolución del dinero ahora.
                        </span>
                      </label>
                      {markManualRefundVerifiedOnCancel && (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            maxLength={64}
                            value={cancelRefundRef}
                            onChange={(e) => setCancelRefundRef(e.target.value)}
                            placeholder="Nro. de referencia de devolución (opcional)"
                            className="w-full px-3 py-2 bg-white border border-[#E7DCF5] rounded-lg text-xs text-[#1E1B24]"
                          />
                          <input
                            type="text"
                            maxLength={250}
                            value={cancelRefundNote}
                            onChange={(e) =>
                              setCancelRefundNote(e.target.value)
                            }
                            placeholder="Nota para el cliente (opcional)"
                            className="w-full px-3 py-2 bg-white border border-[#E7DCF5] rounded-lg text-xs text-[#1E1B24]"
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-[11px] text-[#5A506B]">
                      El cliente todavía no adjuntó comprobante de pago para reintegro. Podrá subirlo desde &ldquo;Consultar pedido&rdquo; luego de cancelar para que lo verifiques antes de devolver el dinero.
                    </p>
                  )}
                </div>
              )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={processingOrderCancel}
                onClick={() => setConfirmCancelOrder(null)}
                className="px-4 py-2.5 min-h-[40px] bg-white border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-xl cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={processingOrderCancel}
                onClick={handleConfirmAdminCancelOrder}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[#9E2A4D] hover:bg-[#821E3D] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {processingOrderCancel
                    ? 'Procesando devolución...'
                    : confirmCancelOrder.paymentMethod === 'mercadopago' ||
                        markManualRefundVerifiedOnCancel
                      ? 'Confirmar y devolver dinero'
                      : 'Confirmar cancelación'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Confirm Bank Transfer Payment */}
      {confirmTransferOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar pago por transferencia"
          onClick={() => !confirmingTransfer && setConfirmTransferOrder(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E7DCF5] rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
              ¿Confirmar pago recibido?
            </h2>
            <p className="text-xs text-[#5A506B] leading-relaxed">
              Al confirmar la transferencia de{' '}
              <strong className="text-[#1E1B24]">
                {confirmTransferOrder.customerName}
              </strong>{' '}
              por{' '}
              <strong className="font-mono text-[#1E1B24]">
                {formatCurrency(confirmTransferOrder.total)}
              </strong>{' '}
              (Ref. {confirmTransferOrder.paymentReference}), el pedido{' '}
              <strong className="font-mono">
                #{confirmTransferOrder.orderNumber}
              </strong>{' '}
              pasará a pago acreditado y estado &ldquo;En confección&rdquo; listo para despachar.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={confirmingTransfer}
                onClick={() => setConfirmTransferOrder(null)}
                className="px-4 py-2.5 min-h-[40px] bg-white border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={confirmingTransfer}
                onClick={handleConfirmTransferPayment}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[#2E7D6B] hover:opacity-90 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {confirmingTransfer ? 'Confirmando...' : 'Sí, pago recibido'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Delete Single Order or Clear All Orders History */}
      {(confirmDeleteOrder || confirmClearAllOrders) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar eliminación de historial"
          onClick={() => {
            if (!deletingOrders) {
              setConfirmDeleteOrder(null);
              setConfirmClearAllOrders(false);
            }
          }}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E7DCF5] rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
              {confirmClearAllOrders
                ? `¿Vaciar todo el historial (${orders.length})?`
                : `¿Eliminar pedido #${confirmDeleteOrder?.orderNumber}?`}
            </h2>
            <p className="text-xs text-[#5A506B] leading-relaxed">
              {confirmClearAllOrders
                ? 'Esta acción eliminará permanentemente todos los pedidos registrados en el historial de compras. No se puede deshacer.'
                : 'Se eliminará permanentemente este pedido del historial de compras.'}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingOrders}
                onClick={() => {
                  setConfirmDeleteOrder(null);
                  setConfirmClearAllOrders(false);
                }}
                className="px-4 py-2.5 min-h-[40px] bg-white border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingOrders}
                onClick={
                  confirmClearAllOrders
                    ? handleClearAllOrdersHistory
                    : handleDeleteSingleOrder
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[#9E2A4D] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {deletingOrders ? 'Eliminando...' : 'Confirmar eliminación'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Delete Customer and/or Purchase History */}
      {confirmCustomerDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar eliminación de cliente e historial"
          onClick={() => !deletingCustomer && setConfirmCustomerDelete(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E7DCF5] rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
              {confirmCustomerDelete.mode === 'customer_and_orders'
                ? `¿Eliminar cliente ${confirmCustomerDelete.customer.name}?`
                : `¿Eliminar historial de ${confirmCustomerDelete.customer.name}?`}
            </h2>
            <p className="text-xs text-[#5A506B] leading-relaxed">
              {confirmCustomerDelete.mode === 'customer_and_orders'
                ? 'Se eliminará el perfil del cliente junto con todo su historial de compras asociado. Esta acción no se puede deshacer.'
                : 'Se eliminarán todos los pedidos históricos de este cliente y su contador volverá a 0, conservando sus datos de contacto.'}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingCustomer}
                onClick={() => setConfirmCustomerDelete(null)}
                className="px-4 py-2.5 min-h-[40px] bg-white border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingCustomer}
                onClick={handleConfirmCustomerDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[#9E2A4D] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {deletingCustomer ? 'Eliminando...' : 'Confirmar eliminación'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Mercado Pago Linked Receipt Viewer */}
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
                  <span className="text-[#5A506B]">Medio de pago</span>
                  <span className="font-medium text-[#1E1B24] uppercase">
                    {mpReceiptModal.detail?.paymentMethodType ||
                      mpReceiptModal.order.mpPaymentMethodType}
                    {mpReceiptModal.detail?.last4
                      ? ` •••• ${mpReceiptModal.detail.last4}`
                      : ''}
                  </span>
                </div>
              )}
              {mpReceiptModal.detail?.payerEmail && (
                <div className="flex justify-between">
                  <span className="text-[#5A506B]">Pagador en MP</span>
                  <span className="text-[#1E1B24]">
                    {mpReceiptModal.detail.payerEmail}
                  </span>
                </div>
              )}
              {mpReceiptModal.detail?.dateApproved && (
                <div className="flex justify-between">
                  <span className="text-[#5A506B]">Acreditado el</span>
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

      {/* MODAL: Bank Transfer Receipt Image Lightbox */}
      {transferPreviewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Comprobante de transferencia"
          onClick={() => setTransferPreviewUrl(null)}
        >
          <div
            className="max-w-lg w-full bg-white rounded-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#1E1B24]">
                Comprobante de transferencia
              </p>
              <button
                type="button"
                onClick={() => setTransferPreviewUrl(null)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-[#5A506B] hover:bg-[#F4EFFB] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={transferPreviewUrl}
              alt="Comprobante de transferencia"
              className="w-full max-h-[70vh] object-contain rounded-xl border border-[#E7DCF5]"
            />
          </div>
        </div>
      )}

      {/* MODAL: Verify Customer Receipt & Approve/Reject Manual Refund */}
      {verifyRefundModalOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Verificar comprobante y aprobar devolución"
          onClick={() =>
            !processingRefundVerify && setVerifyRefundModalOrder(null)
          }
        >
          <div
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white border border-[#E7DCF5] rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
                Verificar devolución #{verifyRefundModalOrder.orderNumber}
              </h2>
              <button
                type="button"
                disabled={processingRefundVerify}
                onClick={() => setVerifyRefundModalOrder(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-[#5A506B] hover:bg-[#F4EFFB] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs space-y-1.5">
              <p>
                Cliente:{' '}
                <strong className="text-[#1E1B24]">
                  {verifyRefundModalOrder.customerName}
                </strong>{' '}
                ({verifyRefundModalOrder.customerEmail})
              </p>
              <p>
                Importe a reintegrar:{' '}
                <strong className="font-mono text-[#1E1B24]">
                  {formatCurrency(verifyRefundModalOrder.total)}
                </strong>
              </p>
              {verifyRefundModalOrder.refundBankInfo && (
                <p>
                  Alias / CBU del cliente:{' '}
                  <strong className="font-mono text-[#7852B2]">
                    {verifyRefundModalOrder.refundBankInfo}
                  </strong>
                </p>
              )}
            </div>

            {verifyRefundModalOrder.refundProofUrl ||
            verifyRefundModalOrder.transferReceiptUrl ? (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#1E1B24]">
                  Comprobante enviado por el cliente:
                </p>
                <img
                  src={
                    verifyRefundModalOrder.refundProofUrl ||
                    verifyRefundModalOrder.transferReceiptUrl
                  }
                  alt="Comprobante del cliente"
                  className="w-full max-h-56 object-contain bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl"
                />
              </div>
            ) : (
              <div className="p-3 bg-[#FFF6E5] border border-[#F3D8A4] rounded-xl text-xs text-[#9A5B13]">
                El cliente aún no subió un comprobante de pago en esta operación. Verificá manualmente antes de aprobar la devolución.
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#1E1B24] mb-1">
                  Número de comprobante / referencia de reintegro (opcional)
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={verifyRefundRef}
                  onChange={(e) => setVerifyRefundRef(e.target.value)}
                  placeholder="Ej: TRANSF-DEV-9021"
                  className="w-full px-3.5 py-2.5 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs text-[#1E1B24]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#1E1B24] mb-1">
                  Nota para el cliente (obligatoria si rechazás)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={verifyRefundNote}
                  onChange={(e) => setVerifyRefundNote(e.target.value)}
                  placeholder="Ej: Transferencia acreditada y devuelta al alias informado."
                  className="w-full px-3.5 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs text-[#1E1B24]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs font-medium text-[#1E1B24] cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#7852B2]" />
                  <span>
                    {uploadingRefundReceipt
                      ? 'Subiendo...'
                      : verifyAdminReceiptUrl
                        ? 'Cambiar comprobante de reintegro'
                        : 'Adjuntar comprobante de reintegro (opcional)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadAdminRefundReceipt}
                    disabled={uploadingRefundReceipt}
                    className="sr-only"
                  />
                </label>
                {verifyAdminReceiptUrl && (
                  <span className="text-[11px] font-medium text-[#2E7D6B]">
                    Comprobante adjunto
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#EAE1F4]">
              <button
                type="button"
                disabled={processingRefundVerify}
                onClick={() => handleSubmitVerifyRefundDecision('rejected')}
                className="px-4 py-2.5 min-h-[40px] bg-[#FDF1F4] border border-[#EBC7D3] text-[#9E2A4D] text-xs font-semibold rounded-xl cursor-pointer"
              >
                Rechazar comprobante
              </button>
              <button
                type="button"
                disabled={processingRefundVerify}
                onClick={() => handleSubmitVerifyRefundDecision('approved')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[#2E7D6B] hover:opacity-90 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {processingRefundVerify
                    ? 'Guardando...'
                    : 'Aprobar y devolver dinero'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Superadmin Confirm Full Database Wipe */}
      {confirmWipeStore && isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar vaciado completo de la base de datos"
          onClick={() => !wipingStore && setConfirmWipeStore(false)}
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
                  ¿Vaciar toda la base de datos?
                </h2>
                <p className="text-xs text-[#5A506B] mt-1 leading-relaxed">
                  Esta acción eliminará permanentemente todos los productos, pedidos, códigos de seguimiento, capacitaciones, membresías, métricas de visitas y restaurará los textos y colores predeterminados. Las cuentas de equipo, clientes y configuraciones de cobro de los administradores se mantendrán intactas.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={wipingStore}
                onClick={() => setConfirmWipeStore(false)}
                className="px-4 py-2.5 min-h-[40px] bg-white border border-[#E7DCF5] text-xs font-medium text-[#5A506B] rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={wipingStore}
                onClick={handleConfirmWipeEntireStore}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[#9E2A4D] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {wipingStore ? 'Vaciando todo...' : 'Sí, comenzar 100% vacío'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
