// The route table. Every address maps to a page; pages are loaded the first time they are visited, so the home
// page does not carry the studio's code. The studio and the viewer use the whole window; the rest sit inside
// the site frame.

import { Component, Suspense, lazy, useEffect, useRef, type ReactNode } from 'react';
import { ConfirmHost } from './lib/dialog.tsx';
import { Link, matchPath, useLocation } from './lib/router.tsx';
import { ToastHost } from './lib/toast.tsx';
import { useDocumentTitle } from './lib/use.ts';
import { SiteLayout } from './site/Layout.tsx';

const Home = lazy(() => import('./site/Home.tsx'));
const Gallery = lazy(() => import('./site/Gallery.tsx'));
const TemplateDetail = lazy(() => import('./site/TemplateDetail.tsx'));
const Create = lazy(() => import('./site/Create.tsx'));
const QuickMake = lazy(() => import('./site/QuickMake.tsx'));
const My = lazy(() => import('./site/My.tsx'));
const Shop = lazy(() => import('./shop/Shop.tsx'));
const ProductPage = lazy(() => import('./shop/ProductPage.tsx'));
const Cart = lazy(() => import('./shop/Cart.tsx'));
const Checkout = lazy(() => import('./shop/Checkout.tsx'));
const Orders = lazy(() => import('./shop/Orders.tsx'));
const Library = lazy(() => import('./shop/Library.tsx'));
const SignIn = lazy(() => import('./account/Auth.tsx').then((m) => ({ default: m.SignIn })));
const Register = lazy(() => import('./account/Auth.tsx').then((m) => ({ default: m.Register })));
const Account = lazy(() => import('./account/Account.tsx'));
const Privacy = lazy(() => import('./account/Privacy.tsx'));
const Admin = lazy(() => import('./admin/Admin.tsx'));
const Studio = lazy(() => import('./studio/Studio.tsx'));
const Viewer = lazy(() => import('./viewer/Viewer.tsx'));
const SignCard = lazy(() => import('./site/SignCard.tsx'));
const RenderPage = lazy(() => import('./viewer/RenderPage.tsx'));

interface Route {
  path: string;
  /** 'site' pages sit inside the header and footer; 'bare' pages draw their own frame */
  frame: 'site' | 'bare';
  render: (params: Record<string, string>) => ReactNode;
}

const ROUTES: Route[] = [
  { path: '/', frame: 'site', render: () => <Home /> },
  { path: '/templates', frame: 'site', render: () => <Gallery /> },
  { path: '/templates/:id', frame: 'site', render: (p) => <TemplateDetail id={p.id as string} key={p.id} /> },
  { path: '/create', frame: 'site', render: () => <Create /> },
  { path: '/quick', frame: 'site', render: () => <QuickMake /> },
  { path: '/my', frame: 'site', render: () => <My /> },
  { path: '/shop', frame: 'site', render: () => <Shop /> },
  { path: '/shop/:id', frame: 'site', render: (p) => <ProductPage id={p.id as string} key={p.id} /> },
  { path: '/cart', frame: 'site', render: () => <Cart /> },
  { path: '/checkout/:id', frame: 'site', render: (p) => <Checkout id={p.id as string} key={p.id} /> },
  { path: '/orders', frame: 'site', render: () => <Orders /> },
  { path: '/library', frame: 'site', render: () => <Library /> },
  { path: '/sign-in', frame: 'site', render: () => <SignIn /> },
  { path: '/register', frame: 'site', render: () => <Register /> },
  { path: '/account', frame: 'site', render: () => <Account /> },
  { path: '/privacy', frame: 'site', render: () => <Privacy /> },
  { path: '/admin', frame: 'site', render: () => <Admin /> },
  { path: '/studio/:id', frame: 'bare', render: (p) => <Studio id={p.id as string} key={p.id} /> },
  { path: '/w/:publicId', frame: 'bare', render: (p) => <Viewer publicId={p.publicId as string} key={p.publicId} /> },
  { path: '/sign/:token', frame: 'bare', render: (p) => <SignCard token={p.token as string} key={p.token} /> },
  { path: '/render/:jobId', frame: 'bare', render: (p) => <RenderPage jobId={p.jobId as string} key={p.jobId} /> },
];

function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <div className="container">
      <div className="state">
        <h1>That page is not here</h1>
        <p>The address may have a typo, or the page may have moved. Start again from the home page.</p>
        <Link to="/" className="btn btn-primary">
          Go to the home page
        </Link>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="page-loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

interface BoundaryState {
  failed: boolean;
}

/** If a page crashes, say so and offer a way out instead of leaving a blank window. */
class Boundary extends Component<{ children?: ReactNode; resetKey: string }, BoundaryState> {
  state: BoundaryState = { failed: false };
  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }
  componentDidCatch(error: unknown): void {
    console.error('LOVELIT page error', error);
  }
  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="container">
        <div className="state" role="alert">
          <h1>Something went wrong on this page</h1>
          <p>Your work is saved as you go. Reload the page to continue where you left off.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload the page
          </button>
        </div>
      </div>
    );
  }
}

/** Scroll to an #anchor once its section exists, and move keyboard focus to the new page after a visit. */
function usePageArrival(path: string, hash: string): void {
  const first = useRef(true);
  useEffect(() => {
    const wasFirst = first.current;
    first.current = false;
    if (hash) {
      let tries = 0;
      const find = () => {
        const el = document.getElementById(decodeURIComponent(hash.slice(1)));
        if (el) el.scrollIntoView();
        else if (tries++ < 20) window.setTimeout(find, 100);
      };
      find();
      return;
    }
    if (!wasFirst) document.getElementById('main')?.focus({ preventScroll: true });
  }, [path, hash]);
}

export function App() {
  const loc = useLocation();
  usePageArrival(loc.path, loc.hash);
  let match: { route: Route; params: Record<string, string> } | null = null;
  for (const route of ROUTES) {
    const params = matchPath(route.path, loc.path);
    if (params) {
      match = { route, params };
      break;
    }
  }
  const page = match ? match.route.render(match.params) : <NotFound />;
  const frame = match?.route.frame ?? 'site';
  return (
    <>
      <Boundary resetKey={loc.path}>
        <Suspense fallback={<Loading />}>{frame === 'site' ? <SiteLayout>{page}</SiteLayout> : page}</Suspense>
      </Boundary>
      <ToastHost />
      <ConfirmHost />
    </>
  );
}
