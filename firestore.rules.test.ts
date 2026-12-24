/**
 * Security rules verification checklist for Study App (see security_spec.md).
 * Run with @firebase/rules-unit-testing against a local Firestore emulator.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'unauthenticated read of users/alice/data/state', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'cross-user read by bob of users/alice/data/state', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'cross-user write by bob of users/alice/data/state', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'identity spoofing ownerId=alice under users/bob', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'shadow field injection isAdmin=true on profile/info', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'oversized json payload (> 900000 chars)', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'invalid type updated="not-a-number" or json=12345', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'client-forged updatedAt timestamp != request.time', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'mutable ownerId update alice -> bob', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'mutable createdAt overwrite on update', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'arbitrary doc ID under users/alice/data/other_doc', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'collection list scraping on users or users/alice/data', expected: 'PERMISSION_DENIED' },
];
