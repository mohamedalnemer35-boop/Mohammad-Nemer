# Security Specification — Shasha TV Control Panel

## 1. Data Invariants
- Only verified administrators (`email_verified == true` matching the project owner email or an entry in `/admins/{uid}`) may read, list, create, update, or delete `/admins`, `/servers`, and `/subscribers`.
- `/subscribers/{subscriberId}` stores private contact metadata (`phone`, `notes`) and is never readable or listable by non-admins.
- `/subscriberLogins/{loginKey}` never stores plaintext passwords, email, phone, or notes. Public `list`, `create`, `update`, and `delete` are forbidden. Only exact-key `get` on a valid 64-character SHA-256 hex digest is allowed so TV clients can verify a subscriber login without scraping accounts.
- Every `create` on `/subscribers/{subscriberId}` must reference an existing `/servers/{serverId}` and atomically create `/subscriberLogins/{loginKey}` (`existsAfter`).
- `ownerId` and `createdAt` are immutable across updates. All timestamps strictly equal `request.time`.
- All strings and IDs enforce explicit `.size()` and regex pattern bounds.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/list on `/subscribers`.
2. Unauthenticated `list` on `/subscriberLogins` (account scraping).
3. Unauthenticated `create` on `/servers`.
4. Authenticated non-admin user attempting `create` on `/admins/{uid}` (self-promotion).
5. Admin with `email_verified == false` attempting write on `/servers`.
6. Shadow field injection: `create` on `/servers/{id}` containing extra field `isVerified: true`.
7. Invalid server URL scheme: `serverUrl: "javascript:alert(1)"` on `/servers/{id}`.
8. Orphaned subscriber: `create` on `/subscribers/{id}` with nonexistent `serverId`.
9. Non-atomic subscriber create: creating `/subscribers/{id}` without matching `/subscriberLogins/{loginKey}` in same batch.
10. Immutable field tamper: `update` changing `ownerId` or `createdAt` on `/subscribers/{id}`.
11. Poisoned document ID: `create` on `/servers/{id}` where `id` is 200 characters or contains spaces.
12. Value poisoning: `update` on `/subscribers/{id}` with `maxDevices: 999` or `status: "hacked"`.
