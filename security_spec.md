# Security Specification — دفتر الجملة

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`products`, `customers`, `suppliers`, `sales`, `purchases`, `expenses`, `payments`) MUST belong to `request.auth.uid == userId` and have `ownerId == request.auth.uid`.
2. Every write MUST be performed by an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
3. Document IDs MUST match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. All string fields MUST have explicit `.size()` bounds; numeric amounts/prices/stocks MUST be finite `number` values within safe bounds.
5. `createdAt` MUST equal `request.time` on creation and remain immutable on update. `updatedAt` MUST equal `request.time` on update.
6. Immutable ledger records (`sales`, `purchases`, `expenses`, `payments`) cannot be modified in-place (`allow update: if false`), preserving accounting integrity.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write**: Reading `/users/uid1/products` without `request.auth`.
2. **Cross-tenant access**: User `uid2` reading or writing `/users/uid1/customers/cust1`.
3. **Identity spoofing**: Creating `/users/uid1/products/p1` with `ownerId: "uid2"`.
4. **Shadow field injection**: Creating a product with an extra ghost field `{ ..., isAdmin: true }`.
5. **Unverified email write**: Authenticated user with `email_verified: false` writing a sale.
6. **Oversized ID poisoning**: Writing to `/users/uid1/products/` + 200-character ID or invalid characters `p$1`.
7. **1MB string exhaustion**: Creating a customer with a 5,000-character `note` field.
8. **Type confusion**: Creating a product with `costPrice: "100"` (string instead of number).
9. **Client timestamp forgery**: Creating a sale with `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
10. **Immutable field mutation**: Updating a product to change `ownerId` or `createdAt`.
11. **Ledger tampering**: Attempting `update` on `/users/uid1/sales/sale1` to alter `total`.
12. **Invalid payment method enum**: Creating an expense with `method: "crypto"` instead of `cash | bank | wallet | jawwal`.
13. **Admin privilege spoofing**: Non-owner or unverified email (`email_verified: false`) writing to `/app_config/licensing` or creating/listing `/activation_codes`.
14. **Code reuse attack**: Attempting to update an already-used activation code (`existing().used == true`) back to `used: false` or changing `deviceId`.
