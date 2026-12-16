// The home page. Ten sections, in the order a visitor wonders about things: what is this, who is it for,
// what does it look like, how does it work, can I try it, what do I get, what is free, what is private.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FORMATS } from '../../shared/formats.ts';
import { OCCASIONS } from '../../shared/occasions.ts';
import type { EmbeddedAsset } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { Art, Preview } from '../lib/art.tsx';
import { loadCatalog, useCatalog } from '../lib/catalog.ts';
import { formatPaise } from '../lib/format.ts';
import { Icon, type IconName } from '../lib/icons.tsx';
import { Link } from '../lib/router.tsx';
import { sessionStore } from '../lib/session.ts';
import type { ProductsPayload } from '../lib/types.ts';
import { useDocumentTitle, useLoad } from '../lib/use.ts';
import { HeroEnvelope } from './HeroEnvelope.tsx';
import { LiveDemo } from './LiveDemo.tsx';
import { TemplateCard } from './TemplateCard.tsx';

type HomeArt = Record<string, EmbeddedAsset>;

function useHomeArt(): HomeArt | null {
  const [art, setArt] = useState<HomeArt | null>(null);
  useEffect(() => {
    let alive = true;
    import('../generated/home-art.json')
      .then((m) => alive && setArt(m.default as unknown as HomeArt))
      .catch(() => {
        // the page works without its decorations
      });
    return () => {
      alive = false;
    };
  }, []);
  return art;
}

function Hero({ art }: { art: HomeArt | null }) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="container hero-grid">
        <div className="hero-copy">
          <h1 id="hero-title">Some feelings deserve more than a message.</h1>
          <p className="lede">Create a little something for someone special. Write your letter, collect your memories, add your favorite details, and turn them into a gift they can open anywhere.</p>
          <div className="hero-actions">
            <Link to="/quick" className="btn btn-primary btn-large">
              Quick make (no editing)
            </Link>
            <Link to="/templates" className="btn btn-secondary btn-large">
              Explore 25 templates
            </Link>
            <Link to="/create" className="btn btn-quiet btn-large">
              Open studio
            </Link>
          </div>
          <p className="hero-note">Completely free, no account required. Upload photos, type their name, and share a private link in seconds.</p>
        </div>
        <HeroEnvelope art={art} />
      </div>
    </section>
  );
}

function SectionHead({ id, title, children }: { id?: string; title: string; children?: ReactNode }) {
  return (
    <header className="section-head">
      <h2 id={id}>{title}</h2>
      {children ? <p className="lede">{children}</p> : null}
    </header>
  );
}

function CatalogError() {
  return (
    <div className="state" role="alert">
      <p>The illustrations and templates could not be loaded.</p>
      <button type="button" className="btn btn-secondary" onClick={() => void loadCatalog().catch(() => {})}>
        Try again
      </button>
    </div>
  );
}

function Occasions() {
  const cat = useCatalog();
  return (
    <section id="occasions" className="section" aria-labelledby="occasions-title">
      <div className="container">
        <SectionHead id="occasions-title" title="Choose an occasion">
          Each one starts with its own greeting, mood and suggested kind of gift. You can change all of it.
        </SectionHead>
        {cat.status === 'failed' ? (
          <CatalogError />
        ) : (
          <ul className="occasion-grid">
            {OCCASIONS.map((o, i) => {
              const art = cat.assetById.get(o.art);
              return (
                <li key={o.id}>
                  <Link to={`/quick?occasion=${o.id}`} className="occasion" style={{ ['--tilt' as string]: `${i % 2 ? 1.5 : -1.5}deg`, ['--accent' as string]: o.accent }}>
                    <span className="occasion-art">{art ? <Preview asset={art} decorative size={150} /> : null}</span>
                    <span className="occasion-label">{o.label}</span>
                    <span className="occasion-blurb">{o.blurb}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function Templates() {
  const cat = useCatalog();
  const session = sessionStore.use();
  const allFree = Boolean(session.payload?.capabilities.allFree);
  const shelf = useMemo(() => {
    const all = cat.data?.templates ?? [];
    return [...all.filter((t) => t.tier === 'free'), ...all.filter((t) => t.tier === 'premium')].slice(0, 12);
  }, [cat.data]);
  return (
    <section className="section section-tint" aria-labelledby="templates-title">
      <div className="container">
        <div className="section-row">
          <SectionHead id="templates-title" title="Begin with a template">
            Every template is a finished design. Change the words, swap in your pictures, and make it yours.
          </SectionHead>
          <Link to="/templates" className="btn btn-secondary">
            Explore all templates
          </Link>
        </div>
      </div>
      {cat.status === 'failed' ? (
        <div className="container">
          <CatalogError />
        </div>
      ) : (
        <ul className="shelf" aria-label="Templates">
          {shelf.map((t) => (
            <li key={t.id}>
              <TemplateCard t={t} compact owned={allFree || t.tier === 'free' || (t.collection !== null && (session.payload?.entitlements.includes(t.collection) ?? false))} allFree={allFree} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const STEPS: { title: string; text: string; art: string }[] = [
  { title: 'Choose a starting point', text: 'Pick an occasion and a template, or begin with a blank card, letter or scrapbook.', art: 'stamp.postage-heart' },
  { title: 'Write and decorate', text: 'Type your message, add photos and illustrations, and choose how it all moves. Your work saves as you go.', art: 'flora.rose-posy' },
  { title: 'Share a private link', text: 'Publish when it is ready. You get a link and a QR code, and you can switch the link off whenever you like.', art: 'env.blush' },
  { title: 'They open it', text: 'On any phone or computer, with nothing to install. A letter opens from its envelope. A scrapbook turns page by page.', art: 'wing.monarch' },
];

function HowItWorks({ art }: { art: HomeArt | null }) {
  return (
    <section id="how" className="section" aria-labelledby="how-title">
      <div className="container">
        <SectionHead id="how-title" title="How it works" />
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="step">
              <span className="step-art">{art?.[s.art] ? <Art asset={art[s.art] as EmbeddedAsset} uid={`step${i}`} /> : null}</span>
              <span className="step-title">
                <span className="step-no" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{s.title}</h3>
              </span>
              <p className="muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function TryIt() {
  return (
    <section className="section section-tint" aria-labelledby="try-title">
      <div className="container">
        <SectionHead id="try-title" title="Try it right here">
          Change the name and the message. This card is drawn the same way in the studio and on the page your friend opens.
        </SectionHead>
        <LiveDemo />
      </div>
    </section>
  );
}

function Outputs() {
  const session = sessionStore.use();
  const video = session.payload?.capabilities.videoRender;
  const ratio = (w: number, h: number) => ({ aspectRatio: `${w} / ${h}` });
  return (
    <section className="section" aria-labelledby="outputs-title">
      <div className="container">
        <SectionHead id="outputs-title" title="A picture, a video or a webpage">
          Make it once, then send it in the way that suits the person.
        </SectionHead>
        <div className="outputs">
          <article className="output">
            <div className="output-art" aria-hidden="true">
              {FORMATS.map((f) => (
                <span key={f.id} className="shape" style={ratio(f.w, f.h)} />
              ))}
            </div>
            <h3>Picture</h3>
            <p className="muted">Save the finished card as a PNG or JPG in square, portrait, landscape or story size, or set your own size. Good for printing and for chats.</p>
          </article>
          <article className="output">
            <div className="output-art output-art-video" aria-hidden="true">
              <Icon name="film" size={44} strokeWidth={1.2} />
            </div>
            <h3>Video</h3>
            {video === undefined ? (
              <p className="muted">A short MP4 of your wish opening, where the server can make one.</p>
            ) : video.available ? (
              <p className="muted">A short MP4 of your wish opening, made on the server from the same drawing. Rendering takes about as long as the video plays.</p>
            ) : (
              <>
                <p className="muted">A short MP4 of your wish opening. This installation cannot make videos yet, so the studio does not offer it. Pictures and webpages work.</p>
                {video.reason ? <p className="small muted">{video.reason}</p> : null}
              </>
            )}
          </article>
          <article className="output">
            <div className="output-art" aria-hidden="true">
              <Icon name="link" size={40} strokeWidth={1.2} />
              <Icon name="qr" size={40} strokeWidth={1.2} />
            </div>
            <h3>Webpage</h3>
            <p className="muted">A private link that opens the wish with its animation, on any device. Print the QR code on a real card. Switch the link off, or set it to expire, whenever you want.</p>
          </article>
        </div>
      </div>
    </section>
  );
}

const SHOWCASE = ['flowers', 'butterflies', 'envelopes', 'stamps', 'characters', 'celebration'];

function Collections() {
  const cat = useCatalog();
  const session = sessionStore.use();
  const allFree = Boolean(session.payload?.capabilities.allFree);
  const data = cat.data;
  const rows = useMemo(() => {
    if (!data) return [];
    return SHOWCASE.map((id) => {
      const label = data.categories.find((c) => c.id === id)?.label ?? id;
      const all = data.assets.filter((a) => a.category === id);
      const free = all.filter((a) => a.tier === 'free');
      return { id, label, count: all.length, free: free.length, samples: (free.length >= 3 ? free : all).slice(0, 3) };
    });
  }, [data]);
  const totals = useMemo(() => ({ all: data?.assets.length ?? 0, free: data?.assets.filter((a) => a.tier === 'free').length ?? 0, cats: data?.categories.length ?? 0 }), [data]);
  return (
    <section className="section" aria-labelledby="collections-title">
      <div className="container">
        <SectionHead id="collections-title" title="Illustrations to place anywhere">
          {data ? `${totals.all} illustrations in ${totals.cats} categories, drawn as vector art so they stay sharp at any size. ${allFree ? `All ${totals.all} are free.` : `${totals.free} of them are free.`}` : 'Flowers, butterflies, envelopes, stamps, frames and more, drawn as vector art so they stay sharp at any size.'}
        </SectionHead>
        {cat.status === 'failed' ? (
          <CatalogError />
        ) : (
          <ul className="collection-grid">
            {rows.map((r) => (
              <li key={r.id} className="collection">
                <div className="collection-fan" aria-hidden="true">
                  {r.samples.map((a, i) => (
                    <span key={a.id} className={`fan fan-${i}`}>
                      <Preview asset={a} decorative size={110} />
                    </span>
                  ))}
                </div>
                <h3>{r.label}</h3>
                <p className="muted small">
                  {r.count} {r.count === 1 ? 'illustration' : 'illustrations'}
                  {allFree || r.free >= r.count ? ', all free' : `, ${r.free} free`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function ShopTeaser() {
  const session = sessionStore.use();
  const allFree = Boolean(session.payload?.capabilities.allFree);
  const products = useLoad((signal) => (allFree ? Promise.resolve(null) : api.get<ProductsPayload>('/api/shop/products', { signal })), [allFree]);
  if (allFree) {
    return (
      <section className="section section-tint" aria-labelledby="free-title">
        <div className="container">
          <div className="section-row">
            <SectionHead id="free-title" title="Everything included, completely free">
              All 25 templates, all 115 floral and envelope illustrations, photo filters, ambient music, PDF booklets and video exports are unlocked for everyone — no payment needed.
            </SectionHead>
            <Link to="/quick" className="btn btn-primary">
              Quick make a wish
            </Link>
          </div>
        </div>
      </section>
    );
  }
  const canBuy = session.payload?.capabilities.payments.canPurchase;
  const list = products.data?.products ?? [];
  return (
    <section className="section section-tint" aria-labelledby="shop-title">
      <div className="container">
        <div className="section-row">
          <SectionHead id="shop-title" title="Premium packs, if you want more">
            Everything in the free collection stays free. Packs are optional one-time purchases that unlock extra illustrations, templates and animations.
          </SectionHead>
          <Link to="/shop" className="btn btn-secondary">
            See the shop
          </Link>
        </div>
        {products.error ? (
          <div className="state" role="alert">
            <p>{products.error}</p>
            <button type="button" className="btn btn-secondary" onClick={products.reload}>
              Try again
            </button>
          </div>
        ) : (
          <ul className="packs">
            {list.map((p) => (
              <li key={p.id}>
                <Link to={`/shop/${encodeURIComponent(p.id)}`} className="pack">
                  <span className="pack-art">{p.previewUrl ? <img src={p.previewUrl} alt="" width={96} height={96} loading="lazy" decoding="async" /> : null}</span>
                  <span className="pack-name">{p.name}</span>
                  <span className="pack-blurb">{p.blurb}</span>
                  <span className="pack-price">{p.state.owned ? 'In your collections' : formatPaise(p.pricePaise)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {canBuy === false ? <p className="small muted shop-note">Buying is not switched on in this installation yet, so packs can be looked at but not bought.</p> : null}
      </div>
    </section>
  );
}

const PROMISES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'lock', title: 'Drafts are private', text: 'While you work, only you can see your wish and your photos.' },
  { icon: 'link', title: 'Links cannot be guessed', text: 'A published wish gets a long random address. Only people you give the link to can open it.' },
  { icon: 'eye', title: 'You decide how long it lasts', text: 'Set an expiry date, unpublish, or revoke the link. It stops working, and the pictures stop loading with it.' },
  { icon: 'trash', title: 'It is yours to delete', text: 'Delete a wish, or your whole account and everything in it, from your account page.' },
];

function Privacy() {
  return (
    <section className="section" aria-labelledby="privacy-title">
      <div className="container privacy">
        <SectionHead id="privacy-title" title="Private until you share">
          A gift is personal, so the photos and words in it are too. This is what happens to them.
        </SectionHead>
        <ul className="promises">
          {PROMISES.map((p) => (
            <li key={p.title}>
              <span className="promise-icon">
                <Icon name={p.icon} size={22} />
              </span>
              <div>
                <h3>{p.title}</h3>
                <p className="muted">{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <Link to="/privacy" className="text-link">
          Read how photos and links are handled
        </Link>
      </div>
    </section>
  );
}

function Closing({ art }: { art: HomeArt | null }) {
  const left = art?.['leaf.eucalyptus'];
  const right = art?.['flora.lavender'];
  return (
    <section className="closing" aria-labelledby="closing-title">
      {left ? <Art asset={left} uid="close-l" className="closing-art closing-art-left" /> : null}
      {right ? <Art asset={right} uid="close-r" className="closing-art closing-art-right" /> : null}
      <div className="container closing-inner">
        <h2 id="closing-title">Make something they will remember.</h2>
        <div className="hero-actions" style={{ justifyContent: 'center' }}>
          <Link to="/quick" className="btn btn-primary btn-large">
            Quick make a wish
          </Link>
          <Link to="/create" className="btn btn-secondary btn-large">
            Open studio
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  useDocumentTitle('');
  const art = useHomeArt();
  return (
    <>
      <Hero art={art} />
      <Occasions />
      <Templates />
      <HowItWorks art={art} />
      <TryIt />
      <Outputs />
      <Collections />
      <ShopTeaser />
      <Privacy />
      <Closing art={art} />
    </>
  );
}
