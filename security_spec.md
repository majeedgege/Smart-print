# Security Specification & Payload-First TDD — Al Majeed Smart Print

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every shop-owned record (`orders`, `payments`, `printers`, `print_jobs`, `expenses`, `invoices`, `subscriptions`, `staff`, `shop_pricing`) must carry a valid `shopId` and `shopOwnerUid` matching the parent `/shops/{shopId}` document. Shop A can never read, list, or mutate Shop B's records.
2. **Shop Approval Gate**: Newly registered shops must start with `status: "Pending Approval"` and `shopCode: "PENDING"`. Only Super Admin can set `status: "Approved"`, assign an `ASP-XXXXXX` code, and publish to `/shops_public/{shopId}`.
3. **Zero-PII Public Tracking**: Unauthenticated customers can place orders ONLY for approved shops (`exists(/shops_public/{shopId})`), cannot read/list `/orders`, and can only `get` `/order_tracking/{trackingKey}` containing zero PII (`orderNumber`, `shopName`, `orderStatus`, `paymentStatus`, `totalAmount`).
4. **Role & Privilege Escalation Prevention**: Users cannot assign themselves `role: "super_admin"` or mutate `role`/`shopId` on `/users/{userId}` unless they are verified Super Admin (`majeedgege@gmail.com` with `email_verified == true` or listed in `/admins/{uid}`).
5. **Immutable Audit & Temporal Integrity**: `createdAt` must equal `request.time` on creation and never change on update; `updatedAt` must equal `request.time` on update. `audit_logs` are append-only (`update: if false`, `delete: if false`).
6. **Terminal State Locking**: Orders reaching `Completed`, `Rejected`, or `Cancelled` cannot be modified by non-admins.
7. **Staff Permission Partitioning**: Staff can only list/read orders for their assigned `shopId` (via `request.auth.uid in resource.data.staffUids`) and cannot mutate shop ownership, pricing, or subscription plans.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Role Self-Escalation**: Creating `/users/{uid}` with `role: "super_admin"` from a non-admin email -> MUST return `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Updating `/orders/{orderId}` with extra ghost field `isFreeOverride: true` -> MUST return `PERMISSION_DENIED`.
3. **Self-Approving Shop**: Shop Owner updating `/shops/{shopId}` with `status: "Approved"` or `shopCode: "ASP-000001"` -> MUST return `PERMISSION_DENIED`.
4. **Cross-Tenant Order Read**: Shop Owner B attempting `get` or `list` on Shop A's `/orders` -> MUST return `PERMISSION_DENIED`.
5. **Unauthenticated Order Scraping**: Anonymous user attempting `list` on `/orders` or `/order_tracking` -> MUST return `PERMISSION_DENIED`.
6. **Email Spoof Without Verification**: User with `email_verified: false` attempting admin or owner write -> MUST return `PERMISSION_DENIED`.
7. **ID Poisoning**: Creating document with 500-char or `../` invalid ID -> MUST return `PERMISSION_DENIED`.
8. **Timestamp Forgery**: Creating `/orders/{orderId}` with backdated `createdAt` (`!= request.time`) -> MUST return `PERMISSION_DENIED`.
9. **Orphaned Order Creation**: Creating an order pointing to a non-existent or unapproved `shopId` -> MUST return `PERMISSION_DENIED`.
10. **Terminal Order Tampering**: Non-admin attempting to reopen an order already marked `Completed` -> MUST return `PERMISSION_DENIED`.
11. **PII Leak on Users**: Authenticated user A reading `/users/{userB}` -> MUST return `PERMISSION_DENIED`.
12. **Audit Log Deletion**: Any user attempting to `update` or `delete` `/audit_logs/{logId}` -> MUST return `PERMISSION_DENIED`.
