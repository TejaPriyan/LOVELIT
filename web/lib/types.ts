// The shapes the server sends. They mirror server/routes/*; the document model itself is in shared/types.ts.

import type { AssetCategoryId, AssetMeta, EmbeddedAsset, FormatId, Mode, OccasionId, ProjectDoc, TemplateMeta } from '../../shared/types.ts';
import type { CollectionDef } from '../../shared/collections.ts';
import type { PatternDef, TextureDef } from '../../shared/backgrounds.ts';

export interface SessionUser {
  kind: 'guest' | 'user';
  email: string | null;
  displayName: string;
  role: 'user' | 'admin' | 'guest';
}

export interface VideoCapability {
  available: boolean;
  reason?: string;
}

export interface SessionPayload {
  csrf: string | null;
  user: SessionUser | null;
  entitlements: string[];
  capabilities: {
    allFree?: boolean;
    videoRender: VideoCapability;
    payments: { provider: string; simulator: boolean; canPurchase: boolean };
  };
  limits: { uploadMaxBytes: number; maxMedia: number };
  environment: 'development' | 'production';
  baseUrl: string;
}

export interface CatalogPayload {
  categories: { id: AssetCategoryId; label: string }[];
  assets: AssetMeta[];
  templates: TemplateMeta[];
  collections: CollectionDef[];
  textures: TextureDef[];
  patterns: PatternDef[];
}

export interface ProjectSummary {
  id: string;
  title: string;
  occasion: OccasionId;
  mode: Mode;
  rev: number;
  templateId: string | null;
  createdAt: number;
  updatedAt: number;
  shared?: boolean;
}

export interface ProjectFull extends ProjectSummary {
  doc: ProjectDoc;
  lockedCollections?: { id: string; name: string }[];
}

export interface CreateProjectBody {
  title?: string;
  occasion?: string;
  mode?: Mode;
  format?: Exclude<FormatId, 'custom'>;
  templateId?: string;
}

export interface MediaItem {
  id: string;
  width: number;
  height: number;
  url: string;
  thumbUrl: string;
  bytes?: number;
  createdAt?: number;
}

export type ReactionKind = 'heart' | 'smile' | 'tears' | 'keepsake';

export type SignatureSticker = 'heart' | 'flower' | 'star' | 'party' | 'sparkle';

export interface SignatureItem {
  id: string;
  signerName: string;
  sticker: SignatureSticker;
  message: string;
  createdAt: number;
}

export interface SignCardPayload {
  title: string;
  recipient: string;
  sender: string;
  occasion: string;
  signatures: SignatureItem[];
}

export interface PublicationReply {
  id: string;
  senderName: string;
  reaction: ReactionKind;
  message: string;
  createdAt: number;
}

export interface Publication {
  id: string;
  projectId: string;
  publicId: string;
  url: string;
  status: 'active' | 'unpublished' | 'revoked' | 'expired';
  title: string;
  description: string;
  version: number;
  publishedAt: number;
  expiresAt: number | null;
  unlockAt: number | null;
  hasPasscode: boolean;
  passcodeHint: string;
  replyCount: number;
  allowSigning: boolean;
  signToken: string | null;
  signUrl: string | null;
  signatureCount: number;
  unpublishedAt: number | null;
  revokedAt: number | null;
  revokedReason: string | null;
  views: number;
  hasPreview: boolean;
  qrSvgUrl: string;
  qrPngUrl: string;
}

export interface PublishedWishPayload {
  publicId: string;
  version: number;
  publishedAt: number;
  expiresAt: number | null;
  locked?: undefined;
  hasVoice?: boolean;
  voiceUrl?: string | null;
  signatures?: SignatureItem[];
  wish: {
    v: 1;
    title: string;
    doc: ProjectDoc;
    assets: Record<string, EmbeddedAsset>;
    media: Record<string, { w: number; h: number }>;
  };
}

export interface LockedCountdownPayload {
  publicId: string;
  version: number;
  publishedAt: number;
  expiresAt: number | null;
  locked: 'countdown';
  unlockAt: number;
  serverNow: number;
  title: string;
  description: string;
}

export interface LockedPasscodePayload {
  publicId: string;
  version: number;
  publishedAt: number;
  expiresAt: number | null;
  locked: 'passcode';
  passcodeHint: string;
  title: string;
  description: string;
}

export type PublicWishResponse = PublishedWishPayload | LockedCountdownPayload | LockedPasscodePayload;

export type { RenderJobView as RenderJob } from '../../shared/video.ts';

export interface ProductContents {
  total: number;
  items: { id: string; name: string; kind: 'illustration' | 'template' | 'animation'; previewUrl: string | null }[];
}

export interface Product {
  id: string;
  name: string;
  blurb: string;
  pricePaise: number;
  currency: string;
  category: string;
  license: string;
  previewUrl: string | null;
  collections: { id: string; name: string; kind: string }[];
  contents: ProductContents;
  state: { owned: boolean; partlyOwned: boolean; ownedCollections: string[]; inCart: boolean };
}

export interface ProductsPayload {
  currency: string;
  purchasesEnabled: boolean;
  simulated: boolean;
  allFree?: boolean;
  products: Product[];
}

export interface CartView {
  items: { productId: string; name: string; pricePaise: number; available: boolean; previewUrl: string | null }[];
  totalPaise: number;
  currency: string;
}

export interface OrderView {
  id: string;
  status: 'created' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded';
  totalPaise: number;
  currency: string;
  createdAt: number;
  paidAt: number | null;
  receiptNo: string | null;
  simulated: boolean;
  payment: { provider: string; status: string } | null;
  items: { productId: string; name: string; pricePaise: number }[];
}

export interface BeginPaymentResult {
  order: OrderView;
  payment: { provider: string; simulated: boolean; checkout: Record<string, unknown> | null };
}

export interface LibraryCollection {
  id: string;
  name: string;
  kind: string;
  blurb: string;
  grantedAt: number;
  source: string;
  orderId: string | null;
  productName: string | null;
  contents: ProductContents;
}
