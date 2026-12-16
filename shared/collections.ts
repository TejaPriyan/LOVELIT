// Premium collections. A collection is what a purchase unlocks: a set of illustrations, templates or
// animation presets. Products (what costs money) point at collections; entitlements record which
// collections a person owns. Prices live only in the database (server/seed.ts), never here.

export type CollectionKind = 'assets' | 'templates' | 'animations';

export interface CollectionDef {
  id: string;
  name: string;
  kind: CollectionKind;
  blurb: string;
}

export const COLLECTIONS: CollectionDef[] = [
  {
    id: 'botanical-flowers',
    name: 'Botanical flower pack',
    kind: 'assets',
    blurb: 'Peonies, dahlias, ranunculus, anemones and more, drawn in the same soft gouache style as the free flowers.',
  },
  {
    id: 'vintage-envelopes',
    name: 'Vintage envelope collection',
    kind: 'assets',
    blurb: 'Envelope styles that open on the recipient\'s screen: airmail, lace, old parchment, pressed garden and midnight.',
  },
  {
    id: 'butterfly-animation',
    name: 'Butterfly animation pack',
    kind: 'animations',
    blurb: 'Five more butterflies, plus a flock that drifts across the page and a butterfly that lands on your words.',
  },
  {
    id: 'birthday-premium',
    name: 'Premium birthday templates',
    kind: 'templates',
    blurb: 'Four finished birthday designs with layered scenes, their own illustrations and gentle animation.',
  },
  {
    id: 'cinematic-animation',
    name: 'Cinematic animation pack',
    kind: 'animations',
    blurb: 'A ribbon that unrolls to reveal your words, a golden final reveal, drifting golden dust and a soft light leak.',
  },
  {
    id: 'scrapbook-ephemera',
    name: 'Scrapbook ephemera',
    kind: 'assets',
    blurb: 'Ticket stubs, lace doilies, glassine envelopes, film strips, specimen cards and photo corners.',
  },
];

export const COLLECTION_BY_ID: Record<string, CollectionDef> = Object.fromEntries(COLLECTIONS.map((c) => [c.id, c]));

/** The shop sells these. `price` is only the seed; the database is the source of truth. */
export interface ProductSeed {
  id: string;
  name: string;
  blurb: string;
  pricePaise: number;
  category: 'flowers' | 'envelopes' | 'animations' | 'templates' | 'bundle';
  collections: string[];
  previewAsset: string | null;
  sort: number;
}

export const PRODUCT_SEEDS: ProductSeed[] = [
  {
    id: 'botanical-flower-pack',
    name: 'Botanical flower pack',
    blurb: 'Eight flowers and sprigs for bouquets, borders and wreaths.',
    pricePaise: 1900,
    category: 'flowers',
    collections: ['botanical-flowers'],
    previewAsset: 'flora.peony',
    sort: 10,
  },
  {
    id: 'vintage-envelope-collection',
    name: 'Vintage envelope collection',
    blurb: 'Five envelopes that open on the recipient\'s screen, with their own seals and stamps.',
    pricePaise: 2900,
    category: 'envelopes',
    collections: ['vintage-envelopes'],
    previewAsset: 'env.parchment',
    sort: 20,
  },
  {
    id: 'butterfly-animation-pack',
    name: 'Butterfly animation pack',
    blurb: 'More butterflies, a drifting flock, and a butterfly that lands on your words.',
    pricePaise: 3900,
    category: 'animations',
    collections: ['butterfly-animation'],
    previewAsset: 'wing.peacock',
    sort: 30,
  },
  {
    id: 'premium-birthday-templates',
    name: 'Premium birthday templates',
    blurb: 'Four finished birthday designs: Confetti pop, Garden party, Golden hour and Starlit.',
    pricePaise: 4900,
    category: 'templates',
    collections: ['birthday-premium'],
    previewAsset: 'garden-party-birthday',
    sort: 40,
  },
  {
    id: 'cinematic-animation-pack',
    name: 'Cinematic animation pack',
    blurb: 'Ribbon reveal, golden final reveal, golden dust and a soft light leak.',
    pricePaise: 7900,
    category: 'animations',
    collections: ['cinematic-animation'],
    previewAsset: 'light.glow-gold',
    sort: 50,
  },
  {
    id: 'complete-scrapbook-bundle',
    name: 'Complete scrapbook bundle',
    blurb: 'The botanical flowers, the vintage envelopes and the scrapbook ephemera together.',
    pricePaise: 9900,
    category: 'bundle',
    collections: ['botanical-flowers', 'vintage-envelopes', 'scrapbook-ephemera'],
    previewAsset: 'paper.ticket',
    sort: 60,
  },
];
