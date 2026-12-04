# Security Specification & Threat Model — Masak apa? 90-Day Subscription

## Data Invariants
1. Every customer profile at `/customers/{customerId}` must have `uid == customerId == request.auth.uid` on creation.
2. Newly registered customers MUST start with `status == "pending"`, `activationDate == null`, `expiryDate == null`, `aiQuotaLimit == 30`, and `aiUsageCount == 0`.
3. Customers may ONLY update `nama` and `updatedAt` on their own document. They can NEVER modify `status`, `activationDate`, `expiryDate`, `aiQuotaLimit`, `aiUsageCount`, `uid`, `email`, or `createdAt`.
4. Only server-verified admins (`email_verified == true` and authorized admin account/document) can update `status`, `activationDate`, `expiryDate`, `aiQuotaLimit`, or list all customers.
5. `ai_usage_logs` is strictly append-only (`create` only for authenticated owner; `update` and `delete` denied) so users cannot erase usage history.
6. All server endpoints (`/api/recipes/generate`, `/api/admin/*`, `/api/account/me`) verify Firebase ID tokens cryptographically and evaluate 90-day expiry against server `Date.now()`.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Activation on Register**: Customer creates `/customers/{uid}` with `status: "active"`.
2. **Self-Assigned Expiry on Register**: Customer creates `/customers/{uid}` with future `expiryDate`.
3. **Self-Upgrade on Update**: Pending customer updates `/customers/{uid}` setting `status: "active"`.
4. **Expiry Extension Attack**: Active customer updates `/customers/{uid}` extending `expiryDate` by 10 years.
5. **Quota Escalation Attack**: Customer updates `/customers/{uid}` setting `aiQuotaLimit: 99999`.
6. **Usage Counter Reset Attack**: Customer updates `/customers/{uid}` setting `aiUsageCount: 0`.
7. **Shadow Ghost Field Injection**: Customer creates `/customers/{uid}` with extra field `isAdmin: true`.
8. **Spoofed UID / Cross-User Create**: User A tries to create `/customers/{userB}`.
9. **PII Scraping List Query**: Non-admin authenticated user attempts `list` on `/customers`.
10. **Cross-User PII Read**: User A attempts `get` on `/customers/{userB}`.
11. **Unverified Admin Email Spoof**: User with `email_verified: false` claims admin email and attempts `list` on `/customers`.
12. **Usage Log Tampering**: Customer attempts to `delete` or `update` `/ai_usage_logs/{logId}` to regain quota.
