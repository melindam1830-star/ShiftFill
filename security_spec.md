# ShiftFill Security Specification (Phase 0)

## 1. Data Invariants
1. **Shop Ownership**: Every `/shops/{shopId}`, `/shops/{shopId}/staff/{staffId}`, and `/shops/{shopId}/callouts/{calloutId}` document is owned by `ownerUid == request.auth.uid` with a verified email (`request.auth.token.email_verified == true`).
2. **PII Isolation**: Private employee phone numbers (`phone`) and pay details stay strictly inside `/shops/{shopId}/staff/{staffId}` and are readable/writable only by the shop owner. Public magic-link docs (`/claimLinks/{tokenId}`, `/shiftBoards/{calloutId}`) store zero phone numbers, zero emails, and zero last names.
3. **Atomic Shift Lock**: A callout can transition from `'open'` to `'covered'` at most once. Claiming via `/claimLinks/{tokenId}` requires an atomic batch update on `/shiftBoards/{calloutId}` verified with `getAfter()`.
4. **Immutable Lineage**: `ownerUid`, `shopId`, `calloutId`, `staffId`, and `createdAt` can never be altered after creation.
5. **No Blanket List Queries**: All `list` operations require authentication and filter directly on `resource.data.ownerUid == request.auth.uid`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Shadow Field Injection on Shop Create**: `{ ownerUid, businessName, ..., isVerified: true }` -> Rejected by `keys().hasOnly(...)`.
2. **Identity Spoofing on Staff Create**: Creating `/shops/{shopId}/staff/s1` with `ownerUid: "attacker_uid"` -> Rejected by `incoming().ownerUid == request.auth.uid`.
3. **Unverified Email Bypass**: Authenticated user with `email_verified: false` writing to `/shops/{shopId}` -> Rejected by `isSignedIn()`.
4. **Cross-Tenant PII Read**: Authenticated Shop B owner reading `/shops/shopA/staff/s1` -> Rejected by `isShopOwner('shopA')`.
5. **Blanket List Scraping on `claimLinks`**: Unauthenticated client calling `getDocs(collection(db, 'claimLinks'))` -> Rejected by `allow list`.
6. **1MB ID Poisoning**: Attempting `setDoc(doc(db, 'shops', 'a'.repeat(500)), ...)` -> Rejected by `isValidId()`.
7. **Client Timestamp Forgery**: Creating a callout with `createdAt: "1999-01-01T00:00:00Z"` instead of `serverTimestamp()` -> Rejected by `incoming().createdAt == request.time`.
8. **Double-Claim Race**: Employee B attempting to set `shiftBoards/{calloutId}` `status: "covered"` when `existing().status == "covered"` -> Rejected by `existing().status == 'open'`.
9. **Ghost Claim Without Board Lock**: Updating `claimLinks/{tokenId}` to `dispatchStatus: "claimed"` without atomically updating `shiftBoards/{calloutId}` -> Rejected by `getAfter(...)`.
10. **Hijacking Another Staff's Claim**: Updating `claimLinks/{tokenA}` while setting `shiftBoards/{calloutId}.coveredByStaffId` to `staffB` -> Rejected by `getAfter(...).data.coveredByStaffId == existing().staffId`.
11. **Mutating Rate on Claim Link**: Magic-link user trying to increase `bonusPerHour: 500` during `viewed` update -> Rejected by `affectedKeys().hasOnly(...)`.
12. **Terminal State Re-opening**: Attempting to revert `shiftBoards/{calloutId}` from `'covered'` back to `'open'` -> Rejected by `existing().status == 'open'`.
