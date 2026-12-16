// What happens to pictures and personal details, in plain words. Every sentence here describes what the
// code does; when the code changes, this page changes with it.

import { Link } from '../lib/router.tsx';
import { useDocumentTitle } from '../lib/use.ts';

export default function Privacy() {
  useDocumentTitle('How your photos are handled');
  return (
    <div className="container page">
      <header className="page-head">
        <h1>How your photos are handled</h1>
        <p className="lede">LOVELIT holds the pictures and words you put into a wish. This page says what happens to them, who can see them and how to take them back.</p>
      </header>

      <div className="prose policy">
        <section aria-labelledby="p-private">
          <h2 id="p-private">Private until you share</h2>
          <p>
            A picture you upload can be seen by you and nobody else. It becomes visible to other people only while a wish that uses it is published. Anyone who has the link to a published wish can open it, so send the link only to the people it is for. The link is a long
            random address that cannot be guessed, and the page asks search engines not to list it.
          </p>
        </section>

        <section aria-labelledby="p-upload">
          <h2 id="p-upload">What happens to a picture when you upload it</h2>
          <p>
            The server saves a fresh copy of every picture as a WebP file. It turns the picture upright, shrinks it to at most 3200 pixels on its longest side and leaves out the hidden details that photos carry, such as where and with what camera they were taken. The file you
            chose is not kept.
          </p>
        </section>

        <section aria-labelledby="p-stop">
          <h2 id="p-stop">Taking a wish back</h2>
          <p>
            You can unpublish a wish at any time, or give its link an end date. A link that has been stopped shows a short message instead of the wish. A browser or a shared cache may hold on to a picture for up to five minutes after that. The person who runs this site can also
            remove a link that breaks its rules.
          </p>
          <p>
            Deleting a wish from <Link to="/my">My creations</Link> deletes it and its link. Deleting your <Link to="/account">account</Link> deletes all your wishes, pictures and links.
          </p>
        </section>

        <section aria-labelledby="p-remember">
          <h2 id="p-remember">What the site remembers about you</h2>
          <p>
            One small cookie keeps you signed in, or keeps your place as a guest. There are no advertising trackers and no analytics. People who open a link you send them are not given a cookie. For each shared link the site counts how many times it was opened, once per
            visitor per hour, and keeps only that number.
          </p>
          <p>Your email address is used to sign you in and for nothing else. Passwords are stored only in a scrambled form that cannot be turned back into the password.</p>
        </section>

        <section aria-labelledby="p-guests">
          <h2 id="p-guests">Working as a guest</h2>
          <p>
            You can create without an account. Your work is then tied to this browser. If you never come back, so that nobody can reach that work any more, it is deleted 30 days later together with its links. Create an account to keep your work safe and to open it on any
            device.
          </p>
        </section>

        <section aria-labelledby="p-video">
          <h2 id="p-video">Videos</h2>
          <p>A video is made on the server from the saved version of your wish and kept there for a limited time, so you can download it. The Download window shows the date it will be removed.</p>
        </section>

        <section aria-labelledby="p-pay">
          <h2 id="p-pay">Payments</h2>
          <p>
            When real payments are switched on, you pay in the payment provider&rsquo;s own window. LOVELIT never sees your card number, UPI PIN or OTP. It keeps what you bought, the amount and the provider&rsquo;s reference for the payment, so that your purchase and your
            receipt stay available. Order records are kept without your name if you delete your account.
          </p>
        </section>

        <p>
          Questions about your data go to the person or business that runs this site. <Link to="/account">Your account</Link> is where you change your details or delete everything.
        </p>
      </div>
    </div>
  );
}
