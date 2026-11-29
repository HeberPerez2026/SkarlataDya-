/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Instagram, Facebook, MessageCircle } from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './firebase';
import { STARTER_PRODUCTS, SOCIAL_LINKS } from './data/starterCatalog';
import { AppView, CartItem, Product } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { CatalogSection } from './components/CatalogSection';
import { SocialCommunitySection } from './components/SocialCommunitySection';
import { ProductModal } from './components/ProductModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { OrdersView } from './components/OrdersView';
import { AdminDashboard } from './components/AdminDashboard';

const CART_STORAGE_KEY = 'skarlata_dya_cart_v1';

function StorefrontApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('store');
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  // Persist cart locally
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  // Verify Firestore connection and auth listener on startup
  useEffect(() => {
    testConnection();
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubAuth();
  }, []);

  // Real-time storefront catalog subscription (active products only)
  useEffect(() => {
    const q = query(collection(db, 'products'), where('active', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          // Graceful initial storefront display before admin first seeds Firestore
          setProducts(
            STARTER_PRODUCTS.map((p) => ({
              ...p,
              isStarterOnly: true,
            }))
          );
        } else {
          setProducts(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Product, 'id'>),
              isStarterOnly: false,
            }))
          );
        }
        setLoadingProducts(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'products');
      }
    );

    return () => unsub();
  }, []);

  const handleNavigate = (view: AppView, sectionId?: string) => {
    setActiveView(view);
    if (view === 'store' && sectionId) {
      window.setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAddToCart = ({
    product,
    selectedColor,
    customText,
    customNote,
    quantity,
  }: {
    product: Product;
    selectedColor: string;
    customText: string;
    customNote: string;
    quantity: number;
  }) => {
    const cartKey = `${product.id}__${selectedColor}__${customText}__${customNote}`;
    setCart((prev) => {
      const existingIndex = prev.findIndex((i) => i.cartKey === cartKey);
      if (existingIndex >= 0) {
        const updated = [...prev];
        const current = updated[existingIndex];
        updated[existingIndex] = {
          ...current,
          quantity: Math.min(product.stock, current.quantity + quantity),
          maxStock: product.stock,
        };
        return updated;
      }
      return [
        ...prev,
        {
          cartKey,
          productId: product.id,
          productName: product.name,
          category: product.category,
          unitPrice: product.price,
          quantity: Math.min(product.stock, quantity),
          selectedColor,
          customText,
          customNote,
          imageUrl: product.imageUrl,
          maxStock: product.stock,
          isStarterOnly: product.isStarterOnly,
        },
      ];
    });
  };

  const handleQuickAdd = (product: Product) => {
    handleAddToCart({
      product,
      selectedColor: product.colors[0] || 'Lavanda Pastel',
      customText: '',
      customNote: '',
      quantity: 1,
    });
  };

  const handleUpdateCartQuantity = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.cartKey !== cartKey) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: Math.min(item.maxStock, nextQty),
          };
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveCartItem = (cartKey: string) => {
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8FC] text-[#241A31] pb-16 md:pb-0">
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        cartCount={totalCartCount}
        onOpenCart={() => setIsCartOpen(true)}
      />

      <main className="flex-1">
        {activeView === 'store' && (
          <>
            <HeroSection
              onExploreCatalog={() => handleNavigate('store', 'catalogo')}
              onOpenCustomGuide={() => {
                const firstCustomizable =
                  products.find((p) => p.customizable && p.stock > 0) ||
                  products[0];
                if (firstCustomizable) {
                  setSelectedProduct(firstCustomizable);
                }
              }}
            />

            <CatalogSection
              products={products}
              loading={loadingProducts}
              onSelectProduct={(prod) => setSelectedProduct(prod)}
              onQuickAdd={handleQuickAdd}
            />

            <SocialCommunitySection />
          </>
        )}

        {activeView === 'orders' && (
          <OrdersView
            user={user}
            authReady={authReady}
            onGoToCatalog={() => handleNavigate('store', 'catalogo')}
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            user={user}
            authReady={authReady}
            onGoToStore={() => handleNavigate('store')}
          />
        )}
      </main>

      {/* Clean Editorial Footer */}
      <footer className="border-t border-[#E4DBEE] bg-white py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="font-display text-xl font-semibold text-[#241A31]">
              Skarlata DyA
            </p>
            <p className="text-xs text-[#625474] mt-0.5">
              Organización creativa · Costura útil hecha a mano
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#625474]">
            <a
              href={SOCIAL_LINKS.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[#6D4C94] transition-colors"
            >
              <Instagram className="w-4 h-4" />
              <span>@skarlatadya</span>
            </a>
            <a
              href={SOCIAL_LINKS.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[#6D4C94] transition-colors"
            >
              <Facebook className="w-4 h-4" />
              <span>Skarlata Dya</span>
            </a>
            <a
              href={`${SOCIAL_LINKS.whatsappBaseUrl}?text=${encodeURIComponent(
                'Hola Skarlata DyA! Quiero hacer una consulta.'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[#6D4C94] transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={(payload) => {
          handleAddToCart(payload);
          setIsCartOpen(true);
        }}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onProceedToCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        items={cart}
        user={user}
        onOrderCompleted={() => setCart([])}
        onViewOrders={() => handleNavigate('orders')}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StorefrontApp />
    </ErrorBoundary>
  );
}
