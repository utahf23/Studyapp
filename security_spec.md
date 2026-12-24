# Security Specification — Study App Firestore Rules

## Data Invariants
1. Every document under `/users/{userId}/data/state` and `/users/{userId}/profile/info` belongs strictly to `{userId}` and can never be read, listed, updated, or deleted by any other user or anonymous caller.
2. All document IDs (`userId`, `docId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. No unvalidated shadow fields may be added to `profile/info` or `data/state`.
4. `ownerId` must equal `request.auth.uid` on create and remain immutable on update.
5. `json` snapshot payloads must be strings between 2 and 900,000 characters.
6. `displayName` must be a string between 1 and 100 characters; `email` must be a string up to 254 characters.
7. Server timestamps (`createdAt`, `updatedAt`) must strictly equal `request.time`.
8. Unmatched paths (including `/test/connection` and any future collections) are denied by default.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/users/alice/data/state` -> DENIED.
2. Cross-user read: Bob reads `/users/alice/data/state` -> DENIED.
3. Cross-user write: Bob writes `/users/alice/data/state` -> DENIED.
4. Identity spoofing: Bob creates `/users/bob/data/state` with `ownerId: "alice"` -> DENIED.
5. Shadow field injection: Alice writes `isAdmin: true` or `sub: { until: 9999999999999 }` on `/users/alice/profile/info` -> DENIED.
6. Oversized snapshot poisoning: Alice writes `json` of length `950000` -> DENIED.
7. Invalid type poisoning: Alice writes `updated: "not-a-number"` or `json: 12345` -> DENIED.
8. Client-forged timestamp: Alice writes `updatedAt: "2099-01-01T00:00:00Z"` instead of `serverTimestamp()` -> DENIED.
9. Mutable `ownerId`: Alice updates `ownerId` from `"alice"` to `"bob"` -> DENIED.
10. Mutable `createdAt`: Alice overwrites `createdAt` during an update -> DENIED.
11. Arbitrary doc ID poisoning: Alice writes `/users/alice/data/other_doc` (not `state`) -> DENIED.
12. Collection scraping: Bob calls `list` on `/users/alice/data` or `/users` -> DENIED.
