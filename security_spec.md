# ApplyPilot Security Specification (Firestore Rules TDD)

## 1. Data Invariants
1. **Strict User Isolation**: Every document under `/users/{userId}` and its subcollections (`/profile/{profileId}`, `/targetCompanies/{companyId}`, `/applications/{applicationId}`) is strictly owned by `userId`. No authenticated user may read, list, create, update, or delete another user's records.
2. **Verified Identity**: Write and read operations require a signed-in user (`request.auth != null`) with a verified email (`request.auth.token.email_verified == true`) matching `{userId}` and `data.userId`.
3. **Immutable Ownership & Creation Timestamps**: `userId` (or `uid` on `/users/{userId}`) and `createdAt` cannot be modified after creation. `updatedAt` must equal `request.time` on updates, and `createdAt == request.time` on creation.
4. **Bounded Volumetric Payloads**: All strings and arrays are strictly bounded in size (`isValidId` regex `^[a-zA-Z0-9_\\-]+$`, max 128 chars for IDs; explicit `.size()` caps on every string and array field) to prevent Denial of Wallet attacks.
5. **Status Enum Integrity**: `JobApplication.status` must strictly be one of `QUEUED`, `TAILORED`, `APPLIED`, `INTERVIEW`, `OFFER`, `REJECTED`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/list on `/users/userA/profile/default`.
2. Cross-user read on `/users/userA/applications/app1` authenticated as `userB`.
3. Unverified email user (`email_verified: false`) attempting create on `/users/userA/profile/default`.
4. Identity spoofing: `userB` creating `/users/userB/applications/app1` with `userId: "userA"`.
5. Shadow field injection ("Ghost Field"): creating `UserProfile` with extra `isAdmin: true`.
6. Path ID poisoning: creating `/users/userA/targetCompanies/../../evil` or 500-char ID.
7. Blank/oversized summary poisoning: updating `UserProfile.summary` with 100KB string.
8. Invalid application status enum: updating `status` to `"HIRED_BYPASS"`.
9. Immutable field tampering: updating `createdAt` or `userId` on an existing `JobApplication`.
10. Client-forged timestamp: creating `TargetCompany` with `createdAt` in the past instead of `request.time`.
11. Unbounded array poisoning: sending `targetRoles` with 200 items exceeding max size (25).
12. Query scraping: listing `/users/userA/applications` while authenticated as `userB`.
