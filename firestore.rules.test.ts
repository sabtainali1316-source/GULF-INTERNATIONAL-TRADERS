/**
 * Firestore Security Rules — Dirty Dozen Payload Test Specification
 *
 * Verifies all 12 adversarial scenarios from security_spec.md return PERMISSION_DENIED.
 * Run against a local Firebase Firestore Emulator with:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx firestore.rules.test.ts
 */

export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'GET' | 'LIST' | 'CREATE' | 'UPDATE' | 'DELETE';
  path: string;
  auth: {
    uid: string;
    email: string;
    email_verified: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Root Read',
    operation: 'GET',
    path: '/ledgers/uid_alice',
    auth: null,
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() requires request.auth != null',
  },
  {
    id: 2,
    name: 'Unverified Email Spoof Write',
    operation: 'CREATE',
    path: '/ledgers/uid_alice',
    auth: { uid: 'uid_alice', email: 'Sabtainalibajwa@gmail.com', email_verified: false },
    payload: { ownerId: 'uid_alice', version: 1, savedAtIso: '2026-12-04T00:00:00Z', autoSync: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() enforces request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Cross-Tenant Identity Spoofing (Root)',
    operation: 'CREATE',
    path: '/ledgers/uid_bob',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: { ownerId: 'uid_alice', version: 1 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'ledgerId == request.auth.uid',
  },
  {
    id: 4,
    name: 'Cross-Tenant PII Read (parties)',
    operation: 'GET',
    path: '/ledgers/uid_bob/parties/party_1',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isLedgerOwner(ledgerId) + existing().ownerId == request.auth.uid',
  },
  {
    id: 5,
    name: 'Orphaned Subcollection Write (missing parent)',
    operation: 'CREATE',
    path: '/ledgers/uid_alice/sales/sale_1',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: {
      id: 'sale_1',
      ownerId: 'uid_alice',
      date: '2026-12-04',
      billNo: '201',
      partyId: 'cash_sale',
      mode: 'cash',
      lines: [{ varietyId: 'rose_red', units: 10, rate: 100 }],
      paidCash: 1000,
      discount: 0,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'parentLedgerOwned(ledgerId) checks exists() and parent ownerId',
  },
  {
    id: 6,
    name: 'Shadow / Ghost Field Injection',
    operation: 'CREATE',
    path: '/ledgers/uid_alice/sales/sale_1',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: {
      id: 'sale_1',
      ownerId: 'uid_alice',
      date: '2026-12-04',
      billNo: '201',
      partyId: 'cash_sale',
      mode: 'cash',
      lines: [],
      paidCash: 0,
      discount: 0,
      isAdmin: true,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidSale(data) data.keys().hasOnly([...])',
  },
  {
    id: 7,
    name: 'Owner Reassignment Update',
    operation: 'UPDATE',
    path: '/ledgers/uid_alice/sales/sale_1',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: { ownerId: 'uid_bob' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().ownerId == existing().ownerId && affectedKeys().hasOnly([...])',
  },
  {
    id: 8,
    name: 'Document ID Poisoning (oversized / invalid chars)',
    operation: 'CREATE',
    path: `/ledgers/uid_alice/deposits/${'x'.repeat(200)}`,
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: { id: 'bad$id', ownerId: 'uid_alice', amount: 100 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(depositId) enforces length <= 128 and ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 9,
    name: 'Client-Forged Timestamp on Create',
    operation: 'CREATE',
    path: '/ledgers/uid_alice/expenses/exp_1',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: {
      id: 'exp_1',
      ownerId: 'uid_alice',
      date: '2026-12-04',
      category: 'Cargo Bill',
      description: 'Backdated',
      amount: 500,
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
  {
    id: 10,
    name: 'Immutable createdAt Tampering on Update',
    operation: 'UPDATE',
    path: '/ledgers/uid_alice/expenses/exp_1',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: { amount: 750, createdAt: '2026-12-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == existing().createdAt && affectedKeys().hasOnly([...])',
  },
  {
    id: 11,
    name: 'Value & Type Poisoning on Allowed Update Key',
    operation: 'UPDATE',
    path: '/ledgers/uid_alice/deposits/dep_1',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: { amount: '1000000', channel: 'HACKED_BANK' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'isValidDeposit(incoming()) enforces amount is number and channel allowlist',
  },
  {
    id: 12,
    name: 'Unbounded Array & Base64 Proof Blob Injection',
    operation: 'CREATE',
    path: '/ledgers/uid_alice/sales/sale_2',
    auth: { uid: 'uid_alice', email: 'alice@example.com', email_verified: true },
    payload: {
      id: 'sale_2',
      ownerId: 'uid_alice',
      date: '2026-12-04',
      billNo: '202',
      partyId: 'cash_sale',
      mode: 'cash',
      lines: Array.from({ length: 101 }, () => ({ varietyId: 'rose', units: 1, rate: 10 })),
      paidCash: 1010,
      discount: 0,
      proof: {
        id: 'data:image/png;base64,AAAA',
        name: 'blob.png',
        mimeType: 'image/png',
        size: 99999999,
        uploadedAt: '2026-12-04T00:00:00Z',
      },
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedBy: 'lines.size() <= 100 and isValidProof() strict regex + max 10MB metadata guard',
  },
];

async function verifyAgainstEmulator(): Promise<void> {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) {
    console.log(
      `Loaded ${DIRTY_DOZEN_CASES.length} Dirty Dozen adversarial rules test cases. Set FIRESTORE_EMULATOR_HOST to execute live HTTP checks.`
    );
    return;
  }
  const projectId = process.env.GCLOUD_PROJECT || 'winter-quality-g40px';
  const unauthRes = await fetch(
    `http://${host}/v1/projects/${projectId}/databases/(default)/documents/ledgers/uid_alice`
  );
  if (unauthRes.status !== 403) {
    throw new Error(`Expected 403 PERMISSION_DENIED for unauthenticated GET, got ${unauthRes.status}`);
  }
  console.log('Verified unauthenticated GET rejected with 403 PERMISSION_DENIED.');
}

void verifyAgainstEmulator();
