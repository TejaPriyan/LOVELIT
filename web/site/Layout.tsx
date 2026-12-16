// The frame around ordinary pages: header with navigation, the page, and a footer. The studio and the
// viewer use their own frames, because they need the whole window.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api.ts';
import { cartCount, cartStore, loadCart, setCart } from '../lib/cart.ts';
import { Icon, Mark } from '../lib/icons.tsx';
import { Link, navigate, useLocation } from '../lib/router.tsx';
import { isAdmin, isSignedIn, refreshSession, sessionStore } from '../lib/session.ts';
import { toast } from '../lib/toast.tsx';
import { useEventListener } from '../lib/use.ts';

const NAV_BASE = [
  { to: '/#occasions', label: 'Occasions' },
  { to: '/templates', label: 'Templates' },
  { to: '/create', label: 'Studio' },
  { to: '/#how', label: 'How it works' },
];

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="LOVELIT home">
      <Mark size={30} />
      <span className="brand-name">LOVELIT</span>
    </Link>
  );
}

function AccountMenu() {
  const session = sessionStore.use();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.path]);
  useEventListener('pointerdown', (e) => {
    if (open && box.current && e.target instanceof Node && !box.current.contains(e.target)) setOpen(false);
  });
  useEventListener('keydown', (e) => {
    if (open && e.key === 'Escape') setOpen(false);
  });

  if (!isSignedIn(session)) {
    return (
      <Link to="/sign-in" className="btn btn-quiet btn-small">
        Sign in
      </Link>
    );
  }
  const name = session.user?.displayName || session.user?.email || 'Account';
  const signOut = async () => {
    try {
      await api.post('/api/auth/logout');
      setCart(null);
      await refreshSession();
      toast.success('Signed out');
      navigate('/');
    } catch {
      toast.error('Could not sign out. Reload the page and try again.');
    }
  };
  const allFree = Boolean(session.payload?.capabilities.allFree);
  return (
    <div className="menu-anchor" ref={box}>
      <button type="button" className="btn btn-quiet btn-small account-button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="avatar" aria-hidden="true">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="account-name">{name}</span>
        <Icon name="down" size={14} />
      </button>
      {open ? (
        <div className="menu" role="menu">
          <div className="menu-head">{session.user?.email}</div>
          <Link to="/my" role="menuitem">
            <Icon name="pages" size={18} /> My creations
          </Link>
          {!allFree ? (
            <>
              <Link to="/library" role="menuitem">
                <Icon name="gift" size={18} /> My collections
              </Link>
              <Link to="/orders" role="menuitem">
                <Icon name="receipt" size={18} /> Orders
              </Link>
            </>
          ) : null}
          <Link to="/account" role="menuitem">
            <Icon name="user" size={18} /> Account
          </Link>
          {isAdmin(session) ? (
            <Link to="/admin" role="menuitem">
              <Icon name="shield" size={18} /> Admin
            </Link>
          ) : null}
          <hr />
          <button type="button" role="menuitem" onClick={signOut}>
            <Icon name="logout" size={18} /> Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function SiteHeader() {
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  const session = sessionStore.use();
  const cart = cartStore.use();
  const allFree = Boolean(session.payload?.capabilities.allFree);
  const navItems = allFree ? NAV_BASE : [...NAV_BASE, { to: '/shop', label: 'Shop' }];
  useEffect(() => setMenu(false), [loc.path, loc.hash]);
  useEffect(() => {
    if (session.user && !allFree) void loadCart();
  }, [session.user?.kind, session.user?.email, allFree]);
  useEventListener('keydown', (e) => {
    if (menu && e.key === 'Escape') setMenu(false);
  });
  const count = cartCount(cart);
  return (
    <header className="site-header">
      <div className="container header-row">
        <Brand />
        <nav className="main-nav" aria-label="Main">
          {navItems.map((n) => (
            <Link key={n.to} to={n.to} className="nav-link" aria-current={loc.path === n.to ? 'page' : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="header-actions">
          {!allFree ? (
            <Link to="/cart" className="icon-button cart-link" aria-label={count ? `Cart, ${count} ${count === 1 ? 'item' : 'items'}` : 'Cart'}>
              <Icon name="bag" size={20} />
              {count ? <span className="cart-count">{count}</span> : null}
            </Link>
          ) : null}
          <div className="header-account">
            <AccountMenu />
          </div>
          <Link to="/quick" className="btn btn-primary btn-small header-cta">
            Quick make
          </Link>
          <button type="button" className="icon-button menu-toggle" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} aria-controls="mobile-menu" onClick={() => setMenu(!menu)}>
            <Icon name={menu ? 'close' : 'menu'} size={22} />
          </button>
        </div>
      </div>
      {menu ? (
        <div id="mobile-menu" className="mobile-menu">
          <nav className="container" aria-label="Menu">
            {navItems.map((n) => (
              <Link key={n.to} to={n.to}>
                {n.label}
              </Link>
            ))}
            <Link to="/my">My creations</Link>
            {isSignedIn(session) ? <Link to="/account">Account</Link> : <Link to="/sign-in">Sign in</Link>}
            <Link to="/quick" className="btn btn-primary">
              Quick make a wish
            </Link>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export function SiteFooter() {
  const session = sessionStore.use();
  const allFree = Boolean(session.payload?.capabilities.allFree);
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Brand />
          <p className="script footer-line">Some feelings deserve more than a message.</p>
          <p className="muted small">LOVELIT turns a letter, a few photos and your favourite details into a gift that opens anywhere, from a link.</p>
        </div>
        <nav aria-label="Create">
          <h2 className="footer-title">Create</h2>
          <ul>
            <li>
              <Link to="/quick">Quick make (no editing)</Link>
            </li>
            <li>
              <Link to="/create">Open in studio</Link>
            </li>
            <li>
              <Link to="/templates">Templates</Link>
            </li>
            <li>
              <Link to="/#occasions">Occasions</Link>
            </li>
            <li>
              <Link to="/my">My creations</Link>
            </li>
          </ul>
        </nav>
        {!allFree ? (
          <nav aria-label="Shop">
            <h2 className="footer-title">Collections</h2>
            <ul>
              <li>
                <Link to="/shop">Shop</Link>
              </li>
              <li>
                <Link to="/library">My collections</Link>
              </li>
              <li>
                <Link to="/orders">Orders</Link>
              </li>
            </ul>
          </nav>
        ) : (
          <nav aria-label="Everything free">
            <h2 className="footer-title">Included free</h2>
            <ul>
              <li>
                <Link to="/templates">All 25 templates</Link>
              </li>
              <li>
                <Link to="/quick">Auto-designed letters</Link>
              </li>
              <li>
                <Link to="/create">115 hand-drawn illustrations</Link>
              </li>
            </ul>
          </nav>
        )}
        <nav aria-label="About">
          <h2 className="footer-title">Privacy and sharing</h2>
          <ul>
            <li>
              <Link to="/privacy">How your photos are handled</Link>
            </li>
            <li>
              <Link to="/account">Your account</Link>
            </li>
            <li>
              <Link to="/sign-in">Sign in</Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="container footer-base">
        <span>LOVELIT, a place to make something they will remember.</span>
      </div>
    </footer>
  );
}

export function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="site-main">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
