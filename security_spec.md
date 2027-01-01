# Security Specification — Firestore Rules

## 1. Data Invariants
- Every `/users/{userId}` document belongs exclusively to `request.auth.uid == userId`, with immutable `uid` and `createdAt`, and server-enforced `request.time` timestamps.
- Every `/users/{userId}/preferences/{prefId}` document requires an existing parent `/users/{userId}` document, matches `ownerId == userId == request.auth.uid`, validates all enums/regexes/sizes, and strictly isolates reads/writes to the owner or a verified admin.
- `/admins/{userId}` is read-only from client SDKs; no client can elevate privileges or write admin markers.
- `isAdmin()` checks `request.auth.token.email_verified == true` alongside either the bootstrapped admin email (`sanjitapandey978@gmail.com`) or an existing `/admins/{uid}` document.

## 2. Adversarial ("Dirty Dozen") Payloads Rejected by Rules
1. Unauthenticated read on `/users/{uid}` → `PERMISSION_DENIED`.
2. User B reading User A's `/users/{uidA}` profile email (PII leak) → `PERMISSION_DENIED`.
3. User B listing `/users` without filtering `uid == request.auth.uid` → `PERMISSION_DENIED`.
4. Creating `/users/{uid}` with `uid` set to another user's ID (identity spoofing) → `PERMISSION_DENIED`.
5. Creating `/users/{uid}` with a shadow/ghost field (`isAdmin: true`) → `PERMISSION_DENIED`.
6. Creating `/users/{uid}` with a spoofed client timestamp (`createdAt` != `request.time`) → `PERMISSION_DENIED`.
7. Updating `/users/{uid}` to mutate immutable `uid` or `createdAt` → `PERMISSION_DENIED`.
8. Writing `/admins/{uid}` from a client SDK (privilege escalation) → `PERMISSION_DENIED`.
9. Accessing `/users/{uid}` with an invalid 200-char ID containing `$`/`/` (ID poisoning) → `PERMISSION_DENIED`.
10. Creating `/users/{uid}/preferences/settings` with invalid `customAccentHex: "javascript:alert(1)"` → `PERMISSION_DENIED`.
11. Creating `/users/{uid}/preferences/settings` when parent `/users/{uid}` does not exist (orphaned write) → `PERMISSION_DENIED`.
12. Accessing admin-only list/read with matching email when `email_verified == false` (email spoofing) → `PERMISSION_DENIED`.
