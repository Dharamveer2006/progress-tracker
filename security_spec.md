# Progress Tracker Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Isolation**: A user can only read, create, update, or delete documents under `/users/{userId}` where `request.auth != null`, `request.auth.uid == userId`, and `request.auth.token.email_verified == true`.
2. **PII Protection**: User `email` resides strictly inside `/users/{userId}` with owner-only read/write (no blanket `isSignedIn()` reads). Competition participant leaderboard docs never store email addresses.
3. **Parent Integrity (Master Gate)**:
   - A backup (`/users/{userId}/backups/{backupId}`) or coach thread (`/users/{userId}/coach/{threadId}`) can only be written if the parent `/users/{userId}` document exists.
   - A competition participant (`/competitions/{competitionId}/participants/{participantId}`) can only be created via an atomic batch where the parent `/competitions/{competitionId}` exists after the batch and lists `request.auth.uid` in `participantIds`.
4. **Immutable Ownership & Timestamps**: `uid` / `ownerId` / `creatorId` / `competitionId` / `startDate` and `createdAt` / `joinedAt` can never be changed after creation. `createdAt` / `joinedAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **Terminal State Locking**: Once a competition's `status` transitions to `'ended'`, no further updates are permitted on the competition or its participants.
6. **Strict Schema & Bounds**:
   - All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.
   - Shadow fields (any key not in the entity allowlist) are rejected on create and update.
   - `tasks` array `<= 200`, `completions` map `<= 730` date entries, `messages` array `<= 80`, `participantIds` `<= 25`, `invitedEmails` `<= 25`, competition participant `tasks` `<= 25` (no notes/email PII).
   - `schemaVersion` must equal `1` and `taskCount == tasks.size()`.
   - Participant integer metrics strictly bounded (`rate30d` in `0..100`, streaks in `0..5000`, `completedToday`/`totalToday` in `0..200`).
7. **Zero Public Access & No Collection Scraping**: Default-deny catch-all blocks all other paths. `list` rules on `/competitions` strictly require `request.auth.uid in resource.data.participantIds` or verified `request.auth.token.email.lower() in resource.data.invitedEmails`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-user profile read**: User B attempts `get /users/userA`.
2. **Unverified email write**: User A with `email_verified: false` attempts `create /users/userA` or `/competitions/cmp1`.
3. **Identity spoofing**: User A attempts `create /users/userA/backups/latest` with `ownerId: "userB"` or `/competitions/cmp1` with `creatorId: "userB"`.
4. **Shadow field injection on create**: User A adds `isAdmin: true` to `/users/userA` or `prize: 1000` to `/competitions/cmp1`.
5. **Shadow field injection on update**: User A updates `/users/userA/backups/latest` adding `plan: "enterprise"`.
6. **Immutable field mutation**: User A attempts to change `createdAt` on `/users/userA` or `creatorId` / `startDate` on `/competitions/cmp1`.
7. **Forged client timestamp**: User A sends `updatedAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`.
8. **ID poisoning**: User A writes `/competitions/${"a".repeat(200)}`.
9. **Oversized array DoW**: User A writes `tasks` with 250 elements or `invitedEmails` with 40 entries.
10. **Unauthorized competition join**: User C attempts to join a competition where `allowLinkJoin == false` and their Gmail is not in `invitedEmails`.
11. **Metric poisoning**: User A updates `/competitions/cmp1/participants/userA` setting `rate30d: 9999` or `currentStreak: -5`.
12. **Blanket competition scraping**: User C attempts `list /competitions` without filtering to their own `participantIds` or verified `invitedEmails`.
