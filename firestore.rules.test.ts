/**
 * Firestore Security Rules Test Suite — Skarlata DyA
 * Verifies the "Dirty Dozen" adversarial payloads against the Eight Pillars ruleset.
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`).
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: 'products' | 'orders' | 'customers' | 'admins';
  operation: 'create' | 'update' | 'get' | 'list';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
  reason: string;
}

export const dirtyDozenCases: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on Product Create',
    collection: 'products',
    operation: 'create',
    auth: { uid: 'admin1', email: 'turok2soe@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: {
      name: 'Bolso Lavanda',
      category: 'Bolsos',
      description: 'Bolso artesanal acolchado.',
      price: 25000,
      stock: 5,
      imageUrl: '/src/assets/images/product_tote_lilac.jpg',
      colors: ['Lavanda'],
      customizable: true,
      featured: true,
      active: true,
      salesCount: 0,
      isFeaturedFreebie: true,
    },
    reason: 'hasOnly() rejects undeclared shadow key isFeaturedFreebie',
  },
  {
    id: 2,
    name: 'Unverified Email Spoofing Admin',
    collection: 'products',
    operation: 'create',
    auth: { uid: 'spoof1', email: 'turok2soe@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Fake Admin Product' },
    reason: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Price Manipulation by Customer',
    collection: 'products',
    operation: 'update',
    auth: { uid: 'cust1', email: 'client@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { price: 1 },
    reason: 'Non-admin update restricted to affectedKeys().hasOnly(["stock", "salesCount", "updatedAt"])',
  },
  {
    id: 4,
    name: 'Negative Stock Exhaustion',
    collection: 'products',
    operation: 'update',
    auth: { uid: 'cust1', email: 'client@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { stock: -5 },
    reason: 'isValidProduct enforces data.stock >= 0',
  },
  {
    id: 5,
    name: 'Order Identity Spoofing',
    collection: 'orders',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { userId: 'userB', status: 'pendiente' },
    reason: 'incoming().userId == request.auth.uid blocks impersonation',
  },
  {
    id: 6,
    name: 'Blanket Order List Scraping',
    collection: 'orders',
    operation: 'list',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    reason: 'allow list requires resource.data.userId == request.auth.uid',
  },
  {
    id: 7,
    name: 'PII Cross-User Read on Customers',
    collection: 'customers',
    operation: 'get',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    reason: 'customerId == request.auth.uid || isAdmin() blocks reading userB PII',
  },
  {
    id: 8,
    name: 'Order Status Bypass on Create',
    collection: 'orders',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { userId: 'userA', status: 'entregado' },
    reason: 'allow create enforces incoming().status == "pendiente"',
  },
  {
    id: 9,
    name: 'Terminal Order Mutation by Customer',
    collection: 'orders',
    operation: 'update',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { status: 'cancelado' },
    reason: 'Customer can only cancel when existing().status == "pendiente"',
  },
  {
    id: 10,
    name: 'Path Poisoning with Invalid Document ID',
    collection: 'orders',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId() blocks IDs > 128 chars or containing disallowed characters',
  },
  {
    id: 11,
    name: 'Self-Assigned Admin Escalation',
    collection: 'admins',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'userA', email: 'a@example.com', role: 'admin' },
    reason: 'Only isBootstrappedAdmin() can write to /admins',
  },
  {
    id: 12,
    name: 'Client Timestamp Forgery',
    collection: 'orders',
    operation: 'create',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    reason: 'Temporal integrity requires incoming().createdAt == request.time',
  },
];
