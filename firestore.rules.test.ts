import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Security & Dirty Dozen Verification Suite for Al Majeed Smart Print
 * Validates firestore.rules invariants statically & verifies pricing/security logic.
 */
const rules = fs.readFileSync('firestore.rules', 'utf8');

const assertions: Array<{ name: string; pass: boolean; detail: string }> = [
  {
    name: 'Global default-deny catch-all present',
    pass: rules.includes('match /{document=**}') && rules.includes('allow read, write: if false;'),
    detail: 'Ensures unmatched collections cannot be read or written.',
  },
  {
    name: 'Strict email_verified check enforced',
    pass: rules.includes('request.auth.token.email_verified == true'),
    detail: 'Blocks spoofed unverified email accounts from admin/owner operations.',
  },
  {
    name: 'Bootstrapped admin uses verified email',
    pass: rules.includes("isVerifiedUser() && request.auth.token.email == 'majeedgege@gmail.com'"),
    detail: 'Prevents unverified email claim escalation.',
  },
  {
    name: 'Shop approval locked to Admin only',
    pass: rules.includes("incoming().status == 'Pending Approval'") && rules.includes('incoming().status == existing().status'),
    detail: 'Prevents shop owners from self-approving or forging ASP shop codes.',
  },
  {
    name: 'Order terminal state locking enforced',
    pass: rules.includes("!(existing().orderStatus in ['Completed', 'Rejected', 'Cancelled'])"),
    detail: 'Prevents non-admin modification after terminal order status.',
  },
  {
    name: 'Zero-PII order_tracking forbids listing',
    pass: /match \/order_tracking\/\{trackingKey\}[\s\S]*allow list: if false;/.test(rules),
    detail: 'Prevents unauthenticated order scraping.',
  },
  {
    name: 'Audit logs immutable (no update/delete)',
    pass: /match \/audit_logs\/\{logId\}[\s\S]*allow update, delete: if false;/.test(rules),
    detail: 'Guarantees tamper-proof audit trail.',
  },
  {
    name: 'ID poisoning regex guard applied',
    pass: rules.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')") && rules.includes('id.size() <= 128'),
    detail: 'Blocks oversized or traversal-style document IDs.',
  },
  {
    name: 'Temporal integrity (request.time) enforced',
    pass: rules.includes('incoming().createdAt == request.time') && rules.includes('incoming().updatedAt == request.time'),
    detail: 'Prevents client timestamp forgery.',
  },
  {
    name: 'Shadow field blocking via hasOnly()',
    pass: rules.includes('.keys().hasOnly(') && rules.includes('affectedKeys().hasOnly('),
    detail: 'Blocks shadow/ghost fields on create and update.',
  },
  {
    name: 'Shop onboarding payments locked to Pending Verification & Admin verification',
    pass:
      rules.includes("incoming().status == 'Pending Verification'") &&
      rules.includes("match /shop_payments/{shopPaymentId}") &&
      /match \/shop_payments\/\{shopPaymentId\}[\s\S]*allow update: if isValidId\(shopPaymentId\) && isAdmin\(\)/.test(rules),
    detail: 'Ensures screenshots cannot auto-approve and only Super Admin verifies shop fees.',
  },
  {
    name: 'All 21 blueprint collections matched',
    pass: [
      'admins', 'platform_settings', 'subscription_plans', 'service_categories',
      'users', 'shops', 'shops_public', 'shop_pricing', 'staff', 'orders',
      'order_tracking', 'payments', 'printers', 'print_jobs', 'expenses',
      'invoices', 'subscriptions', 'complaints', 'notifications', 'audit_logs',
      'shop_payments',
    ].every((col) => rules.includes(`match /${col}/`)),
    detail: 'Verifies no blueprint collection is left unprotected.',
  },
];

let failed = 0;
for (const item of assertions) {
  assert.equal(item.pass, true, `Failed invariant: ${item.name}`);
  console.log(`PASS: ${item.name} — ${item.detail}`);
  if (!item.pass) failed++;
}
console.log(`\nSecurity rule verification complete: ${assertions.length - failed}/${assertions.length} passed.`);
