// The shapes the administrator's API returns (server/routes/admin.ts).

export interface Summary {
  users: number;
  admins: number;
  guests: number;
  projects: number;
  pictures: number;
  publications: { active: number; total: number };
  orders: { paid: number; pending: number; failed: number; total: number };
  revenuePaise: number;
  simulatedPaise: number;
  videos: { done: number; failed: number };
  payments: { provider: string; simulated: boolean; canPurchase: boolean };
  /** names of the seller settings that still hold their placeholder text */
  seller: { missing: string[] };
  rendering: { available: boolean; reason: string | null };
  environment: string;
  baseUrl: string;
  generatedAt: number;
}

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: number;
  disabledAt: number | null;
  projects: number;
}

export interface AdminPublication {
  id: string;
  title: string;
  status: 'active' | 'unpublished' | 'expired' | 'revoked';
  url: string;
  publishedAt: number;
  expiresAt: number | null;
  views: number;
  ownerId: string;
  ownerEmail: string | null;
  revokedReason: string | null;
}

export interface AdminProduct {
  id: string;
  name: string;
  blurb: string;
  pricePaise: number;
  category: string;
  collections: string[];
  active: boolean;
  updatedAt: number;
  owners: number;
}

export interface AdminOrder {
  id: string;
  status: string;
  totalPaise: number;
  createdAt: number;
  paidAt: number | null;
  receiptNo: string | null;
  email: string | null;
  items: number;
  simulated: boolean;
}

export interface PaymentEventRow {
  id: number;
  provider: string;
  eventId: string;
  type: string;
  outcome: string;
  receivedAt: number;
}

export interface AuditEntry {
  id: number;
  at: number;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  detail: unknown;
  ipTag: string | null;
}
