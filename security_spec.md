# Security Specification & Threat Model — Skarlata DyA

## 1. Data Invariants
1. **Product Integrity**: Only verified admins can create, delete, or alter product prices, descriptions, or active status. Verified customers may only decrement `stock` and increment `salesCount` atomically when placing an order, with `stock >= 0` and `salesCount > existing.salesCount`.
2. **Order Ownership & PII Isolation**: Every order MUST belong to `request.auth.uid` with `request.auth.token.email_verified == true`. Orders contain PII (name, email, phone, address) and MUST only be readable (`get` and `list`) by the owning user (`userId == request.auth.uid`) or a verified admin.
3. **Order Initial State & Terminal Locking**: Customers can only create orders with `status == 'pendiente'` and valid payment summary (`paymentLast4` <= 4 chars, never full PAN/CVV). Once an order reaches a terminal state (`entregado` or `cancelado`), non-admins cannot mutate it.
4. **Customer CRM Isolation**: `/customers/{customerId}` is keyed by UID (`customerId == request.auth.uid`) and isolated to the owner and admins. Customers cannot inject arbitrary `notes` or inflate `ordersCount`/`totalSpent` outside strict bounds, and cannot assign themselves admin privileges.
5. **Admin Protection**: `/admins/{adminId}` is locked so non-admins can never read or write admin role records; only the bootstrapped verified admin email (`turok2soe@gmail.com`) can bootstrap or manage admins.
6. **Temporal Integrity & Path Hardening**: All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), all strings enforce explicit `.size()` bounds, and all `createdAt` / `updatedAt` timestamps must match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Product Create**: `{ ..., "isFeaturedFreebie": true }` -> Rejected by `hasOnly(...)`.
2. **Unverified Email Spoofing Admin**: Token with `email: "turok2soe@gmail.com"`, `email_verified: false` -> Rejected by `email_verified == true`.
3. **Price Manipulation by Customer**: Customer updating `products/{id}` changing `price` from `24500` to `1` -> Rejected by `affectedKeys().hasOnly(['stock', 'salesCount', 'updatedAt'])`.
4. **Negative Stock Exhaustion**: Customer updating `products/{id}` setting `stock: -5` -> Rejected by `incoming().stock >= 0`.
5. **Order Identity Spoofing**: Authenticated user A creating `/orders/o1` with `userId: "userB"` -> Rejected by `incoming().userId == request.auth.uid`.
6. **Blanket Order List Scraping**: Non-admin user calling `getDocs(collection(db, 'orders'))` without `where('userId', '==', uid)` -> Rejected by `allow list` checking `resource.data.userId == request.auth.uid`.
7. **PII Cross-User Read**: User A calling `getDoc(doc(db, 'customers', 'userB'))` -> Rejected by `customerId == request.auth.uid || isAdmin()`.
8. **Order Status Bypass on Create**: Customer creating an order with `status: "entregado"` -> Rejected by `incoming().status == 'pendiente'`.
9. **Terminal Order Mutation**: Customer updating an already `'entregado'` order -> Rejected by terminal lock `existing().status != 'entregado' && existing().status != 'cancelado'`.
10. **Path Poisoning (Oversized ID)**: Writing to `/orders/<2000-char-id>` or `/orders/bad$id` -> Rejected by `isValidId(orderId)`.
11. **Self-Assigned Admin Escalation**: Customer creating `/admins/{uid}` -> Rejected by `isBootstrappedAdmin()`.
12. **Client Timestamp Forgery**: Creating an order with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> Rejected by `incoming().createdAt == request.time`.
