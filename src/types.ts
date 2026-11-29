export type ProductCategory =
  | 'Bolsos'
  | 'Cartucheras'
  | 'Estuches'
  | 'Organizadores'
  | 'Accesorios';

export type OrderStatus =
  | 'pendiente'
  | 'en_confeccion'
  | 'enviado'
  | 'entregado'
  | 'cancelado';

export type PaymentMethod = 'card' | 'transfer' | 'cod';
export type PaymentStatus = 'paid' | 'pending';

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  description: string;
  price: number;
  stock: number;
  imageUrl: string;
  colors: string[];
  customizable: boolean;
  featured: boolean;
  active: boolean;
  salesCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  isStarterOnly?: boolean;
}

export interface CartItem {
  cartKey: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  unitPrice: number;
  quantity: number;
  selectedColor: string;
  customText: string;
  customNote: string;
  imageUrl: string;
  maxStock: number;
  isStarterOnly?: boolean;
}

export interface OrderItem {
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  selectedColor: string;
  customText: string;
  customNote: string;
  imageUrl: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentLast4: string;
  paymentReference: string;
  status: OrderStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  ordersCount: number;
  totalSpent: number;
  notes: string;
  lastOrderAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppView = 'store' | 'orders' | 'admin';
export type AdminTab = 'analytics' | 'products' | 'orders' | 'customers';
