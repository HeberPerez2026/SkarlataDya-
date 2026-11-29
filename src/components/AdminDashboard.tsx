import { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  X,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../firebase';
import {
  AdminTab,
  Customer,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
} from '../types';
import {
  FABRIC_COLOR_HEX,
  formatCurrency,
  PRESET_PRODUCT_IMAGES,
  SOCIAL_LINKS,
  STARTER_PRODUCTS,
} from '../data/starterCatalog';
import { SafeImage } from './SafeImage';

interface AdminDashboardProps {
  user: User | null;
  authReady: boolean;
  onGoToStore: () => void;
}

const CATEGORIES: ProductCategory[] = [
  'Bolsos',
  'Cartucheras',
  'Estuches',
  'Organizadores',
  'Accesorios',
];

const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'en_confeccion', label: 'En confección' },
  { value: 'enviado', label: 'Enviado' },
  { value: 'entregado', label: 'Entregado' },
  { value: 'cancelado', label: 'Cancelado' },
];

const ALL_FABRIC_TONES = Object.keys(FABRIC_COLOR_HEX);

interface ProductFormState {
  id?: string;
  name: string;
  category: ProductCategory;
  description: string;
  price: string;
  stock: string;
  imageUrl: string;
  colors: string[];
  customizable: boolean;
  featured: boolean;
  active: boolean;
  salesCount: number;
}

const EMPTY_PRODUCT_FORM: ProductFormState = {
  name: '',
  category: 'Bolsos',
  description: '',
  price: '25000',
  stock: '5',
  imageUrl: PRESET_PRODUCT_IMAGES[0].url,
  colors: ['Lavanda Pastel', 'Ciruela Ahumado'],
  customizable: true,
  featured: false,
  active: true,
  salesCount: 0,
};

export function AdminDashboard({
  user,
  authReady,
  onGoToStore,
}: AdminDashboardProps) {
  const [isAdminAuthorized, setIsAdminAuthorized] = useState(false);
  const [checkingRole, setCheckingRole] = useState(true);

  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Filters & UI states
  const [productSearch, setProductSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Product editor modal
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [productForm, setProductForm] = useState<ProductFormState>(EMPTY_PRODUCT_FORM);
  const [savingProduct, setSavingProduct] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // CRM Notes state
  const [editingNoteUid, setEditingNoteUid] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Role verification
  useEffect(() => {
    if (!authReady) return;
    if (!user || !user.emailVerified) {
      setIsAdminAuthorized(false);
      setCheckingRole(false);
      return;
    }

    const checkAdmin = async () => {
      setCheckingRole(true);
      if (user.email === BOOTSTRAPPED_ADMIN_EMAIL) {
        setIsAdminAuthorized(true);
        setCheckingRole(false);
        return;
      }
      try {
        const adminDoc = await getDoc(doc(db, 'admins', user.uid));
        setIsAdminAuthorized(adminDoc.exists());
      } catch {
        setIsAdminAuthorized(false);
      } finally {
        setCheckingRole(false);
      }
    };

    checkAdmin();
  }, [user, authReady]);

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

  const handleSeedStarterProducts = async () => {
    setSeeding(true);
    try {
      const batch = writeBatch(db);
      for (const item of STARTER_PRODUCTS) {
        const ref = doc(db, 'products', item.id);
        batch.set(ref, {
          name: item.name,
          category: item.category,
          description: item.description,
          price: item.price,
          stock: item.stock,
          imageUrl: item.imageUrl,
          colors: item.colors,
          customizable: item.customizable,
          featured: item.featured,
          active: item.active,
          salesCount: item.salesCount,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    } finally {
      setSeeding(false);
    }
  };

  // Auto-seed starter catalog into Firestore when admin opens dashboard with 0 products
  useEffect(() => {
    if (isAdminAuthorized && !loadingData && products.length === 0 && !seeding) {
      handleSeedStarterProducts();
    }
  }, [isAdminAuthorized, loadingData, products.length]);

  // Analytics Computations
  const analytics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelado');
    const totalOrderRevenue = validOrders.reduce((s, o) => s + o.total, 0);
    const activeOrdersCount = orders.filter(
      (o) => o.status === 'pendiente' || o.status === 'en_confeccion'
    ).length;
    const avgTicket =
      validOrders.length > 0 ? totalOrderRevenue / validOrders.length : 0;
    const lowStockProducts = products.filter((p) => p.stock <= 3 && p.active);

    // Category performance combining live orders + historical product sales
    const categoryTotals = CATEGORIES.map((cat) => {
      const catProducts = products.filter((p) => p.category === cat);
      const revenue = catProducts.reduce(
        (sum, p) => sum + p.price * (p.salesCount || 0),
        0
      );
      const units = catProducts.reduce((sum, p) => sum + (p.salesCount || 0), 0);
      return { category: cat, revenue, units };
    });

    const maxCatRevenue = Math.max(
      1,
      ...categoryTotals.map((c) => c.revenue)
    );

    const paymentBreakdown = {
      card: validOrders.filter((o) => o.paymentMethod === 'card').length,
      transfer: validOrders.filter((o) => o.paymentMethod === 'transfer').length,
      cod: validOrders.filter((o) => o.paymentMethod === 'cod').length,
    };

    const topProducts = [...products]
      .sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0))
      .slice(0, 5);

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
    };
  }, [orders, products]);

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

  const handleOpenNewProduct = () => {
    setProductForm(EMPTY_PRODUCT_FORM);
    setIsProductModalOpen(true);
  };

  const handleOpenEditProduct = (product: Product) => {
    setProductForm({
      id: product.id,
      name: product.name,
      category: product.category,
      description: product.description,
      price: String(product.price),
      stock: String(product.stock),
      imageUrl: product.imageUrl,
      colors: product.colors.length > 0 ? product.colors : ['Lavanda Pastel'],
      customizable: product.customizable,
      featured: product.featured,
      active: product.active,
      salesCount: product.salesCount || 0,
    });
    setIsProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = productForm.name.trim().slice(0, 100);
    const cleanDesc = productForm.description.trim().slice(0, 600);
    const parsedPrice = Math.max(1, Number(productForm.price) || 0);
    const parsedStock = Math.max(0, Math.floor(Number(productForm.stock) || 0));
    const cleanImage = productForm.imageUrl.trim().slice(0, 500);
    const cleanColors =
      productForm.colors.length > 0
        ? productForm.colors.slice(0, 8)
        : ['Lavanda Pastel'];

    if (cleanName.length < 2 || cleanDesc.length < 5 || !cleanImage) return;

    setSavingProduct(true);
    try {
      if (productForm.id) {
        await updateDoc(doc(db, 'products', productForm.id), {
          name: cleanName,
          category: productForm.category,
          description: cleanDesc,
          price: parsedPrice,
          stock: parsedStock,
          imageUrl: cleanImage,
          colors: cleanColors,
          customizable: productForm.customizable,
          featured: productForm.featured,
          active: productForm.active,
          updatedAt: serverTimestamp(),
        });
      } else {
        const slugId =
          cleanName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '')
            .slice(0, 40) +
          '-' +
          Date.now().toString(36);

        await setDoc(doc(db, 'products', slugId), {
          name: cleanName,
          category: productForm.category,
          description: cleanDesc,
          price: parsedPrice,
          stock: parsedStock,
          imageUrl: cleanImage,
          colors: cleanColors,
          customizable: productForm.customizable,
          featured: productForm.featured,
          active: productForm.active,
          salesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setIsProductModalOpen(false);
    } catch (err) {
      handleFirestoreError(
        err,
        productForm.id ? OperationType.UPDATE : OperationType.CREATE,
        'products'
      );
    } finally {
      setSavingProduct(false);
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
    orderId: string,
    nextStatus: OrderStatus
  ) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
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
      handleFirestoreError(err, OperationType.UPDATE, `customers/${customerId}`);
    } finally {
      setSavingNote(false);
    }
  };

  const toggleFormColor = (tone: string) => {
    setProductForm((prev) => {
      const exists = prev.colors.includes(tone);
      if (exists && prev.colors.length === 1) return prev;
      return {
        ...prev,
        colors: exists
          ? prev.colors.filter((c) => c !== tone)
          : [...prev.colors, tone].slice(0, 8),
      };
    });
  };

  if (!authReady || checkingRole) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-8 animate-pulse space-y-4">
          <div className="h-7 w-56 bg-[#EAE1F4] rounded" />
          <div className="h-32 w-full bg-[#F4EFFB] rounded-xl" />
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F4EFFB] text-[#7852B2] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#1E1B24] mb-2">
            Acceso Administrador
          </h1>
          <p className="text-sm text-[#5A506B] leading-relaxed mb-6">
            Ingresá con tu cuenta de Google autorizada para gestionar inventarios, actualizar productos en tiempo real, ver estadísticas y administrar pedidos.
          </p>
          <button
            type="button"
            onClick={() => signInWithGoogle()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] bg-[#7852B2] hover:bg-[#603D96] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Ingresar como administrador</span>
          </button>
        </div>
      </section>
    );
  }

  if (!isAdminAuthorized) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF1F4] text-[#9E2A4D] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#1E1B24] mb-2">
            Permisos insuficientes
          </h1>
          <p className="text-sm text-[#5A506B] leading-relaxed mb-6">
            La cuenta <strong className="text-[#1E1B24]">{user.email}</strong> no tiene rol de administrador. Si sos la titular del taller, iniciá sesión con la cuenta administradora configurada.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToStore}
              className="px-5 py-2.5 min-h-[44px] bg-[#7852B2] hover:bg-[#603D96] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Volver a la tienda
            </button>
            <button
              type="button"
              onClick={() => signOutUser()}
              className="px-5 py-2.5 min-h-[44px] bg-white border border-[#E7DCF5] hover:bg-[#F4EFFB] text-sm font-medium text-[#1E1B24] rounded-xl transition-colors cursor-pointer"
            >
              Cambiar cuenta
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8 md:py-12">
      {/* Admin Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-6 border-b border-[#E7DCF5]">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#7852B2] mb-1">
            Panel de Gestión en Tiempo Real · {user.email}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B24]">
            Taller Skarlata DyA
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleOpenNewProduct}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[#7852B2] hover:bg-[#603D96] text-white text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo producto</span>
          </button>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] bg-white border border-[#E7DCF5] hover:bg-[#F4EFFB] text-xs font-medium text-[#5A506B] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Salir</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5A506B] mb-1">Ingresos por pedidos</p>
          <p className="text-xl sm:text-2xl font-mono tabular-nums font-semibold text-[#1E1B24]">
            {formatCurrency(analytics.totalOrderRevenue)}
          </p>
          <p className="text-xs text-[#5A506B] mt-1 tabular-nums">
            {analytics.validOrdersCount} órdenes confirmadas
          </p>
        </div>

        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5A506B] mb-1">Pedidos en curso</p>
          <p className="text-xl sm:text-2xl font-mono tabular-nums font-semibold text-[#7852B2]">
            {analytics.activeOrdersCount}
          </p>
          <p className="text-xs text-[#5A506B] mt-1">
            Pendientes o en taller
          </p>
        </div>

        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5A506B] mb-1">Clientes registrados</p>
          <p className="text-xl sm:text-2xl font-mono tabular-nums font-semibold text-[#1E1B24]">
            {customers.length}
          </p>
          <p className="text-xs text-[#5A506B] mt-1 tabular-nums">
            Ticket prom. {formatCurrency(analytics.avgTicket)}
          </p>
        </div>

        <div className="bg-white border border-[#E7DCF5] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#5A506B] mb-1">Alerta de stock</p>
          <p
            className={`text-xl sm:text-2xl font-mono tabular-nums font-semibold ${
              analytics.lowStockProducts.length > 0
                ? 'text-[#9A5B13]'
                : 'text-[#2E7D6B]'
            }`}
          >
            {analytics.lowStockProducts.length}
          </p>
          <p className="text-xs text-[#5A506B] mt-1">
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
              ? 'bg-[#7852B2] text-white'
              : 'bg-white border border-[#E7DCF5] text-[#5A506B] hover:text-[#1E1B24]'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Estadísticas</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'products'
              ? 'bg-[#7852B2] text-white'
              : 'bg-white border border-[#E7DCF5] text-[#5A506B] hover:text-[#1E1B24]'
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
              ? 'bg-[#7852B2] text-white'
              : 'bg-white border border-[#E7DCF5] text-[#5A506B] hover:text-[#1E1B24]'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          <span>Pedidos ({orders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('customers')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'customers'
              ? 'bg-[#7852B2] text-white'
              : 'bg-white border border-[#E7DCF5] text-[#5A506B] hover:text-[#1E1B24]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Clientes ({customers.length})</span>
        </button>
      </div>

      {/* TAB 1: ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* SVG Category Revenue Bar Chart */}
          <div className="lg:col-span-7 bg-white border border-[#E7DCF5] rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-5">
              <div>
                <h2 className="text-base font-semibold text-[#1E1B24]">
                  Rendimiento por categoría
                </h2>
                <p className="text-xs text-[#5A506B]">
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
                      <span className="font-medium text-[#1E1B24]">
                        {row.category}{' '}
                        <span className="text-[#5A506B] font-normal tabular-nums">
                          · {row.units} u.
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#1E1B24]">
                        {formatCurrency(row.revenue)}
                      </span>
                    </div>
                    <svg
                      className="w-full h-3 rounded-full overflow-hidden bg-[#F4EFFB]"
                      role="img"
                      aria-label={`${row.category}: ${formatCurrency(row.revenue)}`}
                    >
                      <rect
                        x="0"
                        y="0"
                        width={`${widthPct}%`}
                        height="12"
                        rx="6"
                        fill="#7852B2"
                      />
                    </svg>
                  </div>
                );
              })}
            </div>

            {/* Payment Method Breakdown */}
            <div className="mt-6 pt-5 border-t border-[#F0EAF7] grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-xs text-[#5A506B]">Tarjeta</p>
                <p className="text-lg font-mono tabular-nums font-semibold text-[#1E1B24]">
                  {analytics.paymentBreakdown.card}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5A506B]">Transferencia</p>
                <p className="text-lg font-mono tabular-nums font-semibold text-[#1E1B24]">
                  {analytics.paymentBreakdown.transfer}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5A506B]">Contra entrega</p>
                <p className="text-lg font-mono tabular-nums font-semibold text-[#1E1B24]">
                  {analytics.paymentBreakdown.cod}
                </p>
              </div>
            </div>
          </div>

          {/* Top Products Table */}
          <div className="lg:col-span-5 bg-white border border-[#E7DCF5] rounded-2xl p-5 sm:p-6">
            <h2 className="text-base font-semibold text-[#1E1B24] mb-4">
              Piezas más elegidas
            </h2>
            <div className="divide-y divide-[#F0EAF7]">
              {analytics.topProducts.map((prod) => (
                <div
                  key={prod.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1E1B24] truncate">
                      {prod.name}
                    </p>
                    <p className="text-xs text-[#5A506B] tabular-nums">
                      {prod.salesCount} vendidas · Stock: {prod.stock}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#7852B2] shrink-0">
                    {formatCurrency(prod.price)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INVENTORY & PRODUCTS */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative sm:w-72">
              <Search className="w-4 h-4 text-[#5A506B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Buscar en inventario..."
                className="w-full pl-10 pr-3.5 py-2 min-h-[42px] bg-white border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
              />
            </div>

            {products.length === 0 && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedStarterProducts}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[42px] bg-[#F4EFFB] hover:bg-[#EAE1F4] text-[#603D96] text-xs font-medium rounded-xl transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{seeding ? 'Cargando...' : 'Cargar catálogo inicial'}</span>
              </button>
            )}
          </div>

          <div className="bg-white border border-[#E7DCF5] rounded-2xl overflow-hidden">
            <div className="divide-y divide-[#F0EAF7]">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#F4EFFB] border border-[#E7DCF5] shrink-0">
                      <SafeImage
                        src={product.imageUrl}
                        alt={product.name}
                        fallbackTitle={product.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#1E1B24] truncate">
                          {product.name}
                        </p>
                      </div>
                      <p className="text-xs text-[#5A506B] mt-0.5 tabular-nums">
                        {product.category} ·{' '}
                        <span className="font-mono font-medium text-[#1E1B24]">
                          {formatCurrency(product.price)}
                        </span>{' '}
                        · {product.active ? 'Visible en tienda' : 'Pausado'}
                      </p>
                    </div>
                  </div>

                  {/* Quick Real-Time Controls */}
                  <div className="flex flex-wrap items-center gap-2.5 justify-between md:justify-end">
                    <div className="inline-flex items-center border border-[#E7DCF5] rounded-xl bg-[#FCFAFE]">
                      <button
                        type="button"
                        onClick={() => handleQuickStockDelta(product, -1)}
                        disabled={product.stock <= 0}
                        aria-label={`Reducir stock de ${product.name}`}
                        className="w-10 h-10 flex items-center justify-center text-[#1E1B24] hover:bg-[#F4EFFB] disabled:opacity-40 rounded-l-xl cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-mono tabular-nums font-semibold text-[#1E1B24]">
                        Stock: {product.stock}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuickStockDelta(product, 1)}
                        aria-label={`Aumentar stock de ${product.name}`}
                        className="w-10 h-10 flex items-center justify-center text-[#1E1B24] hover:bg-[#F4EFFB] rounded-r-xl cursor-pointer"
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
                          : 'bg-[#FCFAFE] border-[#E7DCF5] text-[#5A506B]'
                      }`}
                    >
                      {product.active ? 'Activo' : 'Pausado'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEditProduct(product)}
                      aria-label={`Editar ${product.name}`}
                      className="w-10 h-10 flex items-center justify-center rounded-xl border border-[#E7DCF5] text-[#5A506B] hover:text-[#1E1B24] hover:bg-[#F4EFFB] cursor-pointer"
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
                          className="px-2 py-2 min-h-[40px] text-xs text-[#5A506B] cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(product.id)}
                        aria-label={`Eliminar ${product.name}`}
                        className="w-10 h-10 flex items-center justify-center rounded-xl border border-[#E7DCF5] text-[#8B7D9B] hover:text-[#9E2A4D] hover:bg-[#FDF1F4] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ORDERS MANAGEMENT */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setOrderStatusFilter('all')}
                className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  orderStatusFilter === 'all'
                    ? 'bg-[#7852B2] text-white'
                    : 'bg-white border border-[#E7DCF5] text-[#5A506B]'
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
                      ? 'bg-[#7852B2] text-white'
                      : 'bg-white border border-[#E7DCF5] text-[#5A506B]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative lg:w-64">
              <Search className="w-4 h-4 text-[#5A506B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Buscar # pedido o cliente..."
                className="w-full pl-10 pr-3.5 py-2 min-h-[42px] bg-white border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
              />
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white border border-[#E7DCF5] rounded-2xl p-10 text-center">
              <p className="text-sm text-[#5A506B]">
                No hay pedidos registrados con este filtro todavía.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const isExpanded = expandedOrderId === order.id;
                return (
                  <div
                    key={order.id}
                    className="bg-white border border-[#E7DCF5] rounded-2xl p-4 sm:p-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOrderId(isExpanded ? null : order.id)
                        }
                        className="text-left cursor-pointer min-w-0"
                      >
                        <p className="font-mono text-sm font-semibold text-[#1E1B24]">
                          #{order.orderNumber} · {order.customerName}
                        </p>
                        <p className="text-xs text-[#5A506B] mt-0.5 truncate">
                          {order.shippingCity} · {order.items.length}{' '}
                          {order.items.length === 1 ? 'ítem' : 'ítems'} ·{' '}
                          <span className="font-mono tabular-nums font-medium text-[#1E1B24]">
                            {formatCurrency(order.total)}
                          </span>
                        </p>
                      </button>

                      <div className="flex items-center gap-2.5">
                        <select
                          value={order.status}
                          onChange={(e) =>
                            handleOrderStatusChange(
                              order.id,
                              e.target.value as OrderStatus
                            )
                          }
                          aria-label={`Estado del pedido ${order.orderNumber}`}
                          className="px-3 py-2 min-h-[40px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs font-medium text-[#1E1B24] focus:outline-none focus:border-[#7852B2] cursor-pointer"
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
                          className="px-3 py-2 min-h-[40px] text-xs font-medium text-[#7852B2] hover:bg-[#F4EFFB] rounded-xl cursor-pointer"
                        >
                          {isExpanded ? 'Ocultar' : 'Detalle'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-4 pt-4 border-t border-[#F0EAF7] space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[#5A506B]">
                          <div>
                            <p className="font-semibold text-[#1E1B24] mb-0.5">
                              Contacto y envío
                            </p>
                            <p>{order.customerEmail}</p>
                            <p>{order.customerPhone}</p>
                            <p>
                              {order.shippingAddress}, {order.shippingCity}
                            </p>
                          </div>
                          <div>
                            <p className="font-semibold text-[#1E1B24] mb-0.5">
                              Pago y referencia
                            </p>
                            <p>
                              Método:{' '}
                              {order.paymentMethod === 'card'
                                ? `Tarjeta •••• ${order.paymentLast4}`
                                : order.paymentMethod === 'transfer'
                                  ? 'Transferencia'
                                  : 'Contra entrega'}
                            </p>
                            <p>Ref: {order.paymentReference}</p>
                            <p>
                              Estado pago:{' '}
                              {order.paymentStatus === 'paid'
                                ? 'Acreditado'
                                : 'Pendiente'}
                            </p>
                          </div>
                        </div>

                        <div className="bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl p-3 space-y-2">
                          <p className="font-semibold text-[#1E1B24]">
                            Especificaciones de taller
                          </p>
                          {order.items.map((item, i) => (
                            <div
                              key={i}
                              className="flex justify-between gap-2 text-[#1E1B24]"
                            >
                              <div>
                                <p className="font-medium">
                                  {item.quantity}x {item.productName} ({item.selectedColor})
                                </p>
                                {(item.customText || item.customNote) && (
                                  <p className="text-[#7852B2]">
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

                        <div className="flex justify-end">
                          <a
                            href={`${SOCIAL_LINKS.whatsappBaseUrl}?text=${encodeURIComponent(
                              `Hola ${order.customerName}! Te escribimos de Skarlata DyA sobre tu pedido #${order.orderNumber}.`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[#FCFAFE] border border-[#E7DCF5] hover:bg-[#F4EFFB] rounded-xl text-xs font-medium text-[#1E1B24]"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#7852B2]" />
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

      {/* TAB 4: CUSTOMERS CRM */}
      {activeTab === 'customers' && (
        <div className="space-y-4">
          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-[#5A506B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Buscar cliente por nombre o ciudad..."
              className="w-full pl-10 pr-3.5 py-2 min-h-[42px] bg-white border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
            />
          </div>

          {filteredCustomers.length === 0 ? (
            <div className="bg-white border border-[#E7DCF5] rounded-2xl p-10 text-center">
              <p className="text-sm text-[#5A506B]">
                Los perfiles de clientes aparecerán automáticamente al confirmarse los pedidos.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCustomers.map((cust) => {
                const isEditingNote = editingNoteUid === cust.id;
                return (
                  <div
                    key={cust.id}
                    className="bg-white border border-[#E7DCF5] rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-[#1E1B24] truncate">
                          {cust.name}
                        </p>
                        <p className="text-xs text-[#5A506B] truncate">
                          {cust.email} · {cust.phone}
                        </p>
                        <p className="text-xs text-[#5A506B] mt-0.5 truncate">
                          {cust.address}, {cust.city}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-mono tabular-nums font-semibold text-[#7852B2]">
                          {formatCurrency(cust.totalSpent)}
                        </p>
                        <p className="text-xs text-[#5A506B] tabular-nums">
                          {cust.ordersCount}{' '}
                          {cust.ordersCount === 1 ? 'pedido' : 'pedidos'}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#F0EAF7]">
                      {isEditingNote ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            maxLength={500}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Preferencias de telas, colores favoritos o notas..."
                            className="w-full px-3 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                          />
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingNoteUid(null)}
                              className="px-3 py-1.5 text-xs text-[#5A506B] cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={savingNote}
                              onClick={() => handleSaveCustomerNote(cust.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#7852B2] text-white text-xs font-medium rounded-lg cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Guardar nota</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-xs text-[#5A506B] italic">
                            {cust.notes || 'Sin notas CRM registradas.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteUid(cust.id);
                              setNoteDraft(cust.notes || '');
                            }}
                            className="text-xs font-medium text-[#7852B2] hover:underline shrink-0 cursor-pointer"
                          >
                            Editar nota
                          </button>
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

      {/* CREATE / EDIT PRODUCT MODAL */}
      {isProductModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#1E1B24]/50 backdrop-blur-sm p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={productForm.id ? 'Editar producto' : 'Nuevo producto'}
          onClick={() => setIsProductModalOpen(false)}
        >
          <div
            className="w-full md:max-w-xl max-h-[92vh] bg-white rounded-t-3xl md:rounded-2xl border border-[#E7DCF5] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E7DCF5] flex items-center justify-between bg-[#FCFAFE]">
              <h2 className="font-display text-2xl font-semibold text-[#1E1B24]">
                {productForm.id ? 'Editar producto' : 'Nuevo producto artesanal'}
              </h2>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                className="w-10 h-10 flex items-center justify-center rounded-xl text-[#5A506B] hover:bg-[#F4EFFB] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveProduct}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                  Nombre del producto
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={productForm.name}
                  onChange={(e) =>
                    setProductForm({ ...productForm, name: e.target.value })
                  }
                  placeholder="Ej: Cartuchera Lavanda Matelaseada"
                  className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    Categoría
                  </label>
                  <select
                    value={productForm.category}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        category: e.target.value as ProductCategory,
                      })
                    }
                    className="w-full px-3 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    Precio (ARS)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={productForm.price}
                    onChange={(e) =>
                      setProductForm({ ...productForm, price: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm font-mono tabular-nums text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                    Stock disponible
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={productForm.stock}
                    onChange={(e) =>
                      setProductForm({ ...productForm, stock: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 min-h-[42px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm font-mono tabular-nums text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1E1B24] mb-1">
                  Descripción y materiales
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={600}
                  value={productForm.description}
                  onChange={(e) =>
                    setProductForm({
                      ...productForm,
                      description: e.target.value,
                    })
                  }
                  className="w-full px-3.5 py-2 bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-sm text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1E1B24] mb-1.5">
                  Fotografía del producto
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-2">
                  {PRESET_PRODUCT_IMAGES.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() =>
                        setProductForm({ ...productForm, imageUrl: preset.url })
                      }
                      title={preset.label}
                      className={`aspect-square rounded-xl overflow-hidden border-2 cursor-pointer ${
                        productForm.imageUrl === preset.url
                          ? 'border-[#7852B2]'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <SafeImage
                        src={preset.url}
                        alt={preset.label}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  maxLength={500}
                  value={productForm.imageUrl}
                  onChange={(e) =>
                    setProductForm({ ...productForm, imageUrl: e.target.value })
                  }
                  placeholder="/src/assets/images/..."
                  className="w-full px-3.5 py-2 min-h-[40px] bg-[#FCFAFE] border border-[#E7DCF5] rounded-xl text-xs font-mono text-[#1E1B24] focus:outline-none focus:border-[#7852B2]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1E1B24] mb-1.5">
                  Tonos disponibles
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_FABRIC_TONES.map((tone) => {
                    const selected = productForm.colors.includes(tone);
                    return (
                      <button
                        key={tone}
                        type="button"
                        onClick={() => toggleFormColor(tone)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                          selected
                            ? 'bg-[#F4EFFB] border-[#7852B2] text-[#1E1B24]'
                            : 'bg-white border-[#E7DCF5] text-[#5A506B]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-[#D7C5EA]"
                          style={{ backgroundColor: FABRIC_COLOR_HEX[tone] }}
                        />
                        <span>{tone}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-5 pt-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1E1B24] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.customizable}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        customizable: e.target.checked,
                      })
                    }
                    className="accent-[#7852B2] w-4 h-4"
                  />
                  <span>Permite bordado personalizado</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1E1B24] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.featured}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        featured: e.target.checked,
                      })
                    }
                    className="accent-[#7852B2] w-4 h-4"
                  />
                  <span>Destacado en portada</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1E1B24] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.active}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        active: e.target.checked,
                      })
                    }
                    className="accent-[#7852B2] w-4 h-4"
                  />
                  <span>Visible en tienda</span>
                </label>
              </div>

              <div className="pt-4 border-t border-[#E7DCF5] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2.5 min-h-[44px] bg-white border border-[#E7DCF5] text-sm font-medium text-[#5A506B] rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="px-6 py-2.5 min-h-[44px] bg-[#7852B2] hover:bg-[#603D96] text-white text-sm font-medium rounded-xl cursor-pointer"
                >
                  {savingProduct ? 'Guardando...' : 'Guardar producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
