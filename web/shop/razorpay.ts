// Opens Razorpay's own payment window. The script comes from Razorpay (the server's content policy allows
// that address only while Razorpay is the configured provider), and the card, UPI or bank details are typed
// into Razorpay's window, never into this page.
//
// Nothing here proves a payment. When the window reports success the page only asks the server to check
// with Razorpay; the order becomes paid when the server has a verified answer.
//
// This path has been written against Razorpay's documented Checkout interface but has not been run against
// Razorpay's test mode. See docs/PAYMENTS.md.

interface RazorpayInstance {
  open(): void;
  on(event: string, handler: (response: unknown) => void): void;
}
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let loading: Promise<RazorpayConstructor> | null = null;

function loadScript(): Promise<RazorpayConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('missing')));
    s.onerror = () => {
      loading = null;
      reject(new Error('blocked'));
    };
    document.head.append(s);
  });
  return loading;
}

export interface WindowEvents {
  /** the window says the payment went through; the server still has to confirm it */
  onCompleted: () => void;
  /** the person closed the window without finishing */
  onDismissed: () => void;
}

export async function openRazorpay(checkout: Record<string, unknown>, events: WindowEvents): Promise<void> {
  const Razorpay = await loadScript();
  const { provider: _provider, ...options } = checkout;
  const rz = new Razorpay({ ...options, handler: () => events.onCompleted(), modal: { ondismiss: () => events.onDismissed() } });
  // a failed attempt is shown inside Razorpay's window, which lets the person try another way, so it is not handled here
  rz.open();
}
