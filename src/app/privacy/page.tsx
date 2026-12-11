import { LegalPage, OPERATOR, CONTACT } from '@/components/Legal';

export const metadata = { title: 'Privacy · MerchBabes' };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy">
      <p>This explains what {OPERATOR} collects when you use MerchBabes, why, and who else handles it.</p>
      <h2>What we collect</h2>
      <ul>
        <li><b>Account:</b> your email address, and your name and photo if you sign in with Google or Apple.</li>
        <li><b>Profile and activity:</b> your handle, bio, home metro, listings, offers, claims, messages and reports.</li>
        <li><b>Orders:</b> what you bought or sold, prices, tracking numbers and order history.</li>
        <li><b>Shipping addresses:</b> the address you enter for an order, and a hero’s ship-from address.</li>
        <li><b>Photos</b> you upload. These are public on the site.</li>
        <li><b>Usage:</b> which pages you open while signed in, counted per day (kept 90 days), and error reports from your browser if a page breaks (kept 30 days). The admin uses these to see how the site is used and fix problems. Signed-out visits are counted without identifying you.</li>
      </ul>
      <p>We don’t see or store card numbers or bank account details. Stripe collects those directly.</p>
      <h2>Who sees what</h2>
      <ul>
        <li>Anyone can see listings, photos, handles, display names and reputation.</li>
        <li>Threads are visible only to the people on that listing or order, and to the admin.</li>
        <li>A fan’s full address is visible only on the shipping label the hero downloads. Everywhere else in the app it’s masked.</li>
      </ul>
      <h2>Service providers</h2>
      <p>We share only what each one needs: <b>Supabase</b> (database, sign-in, photo storage), <b>Google Firebase</b> (hosting), <b>Stripe</b> (payments and payouts), <b>Shippo</b> (shipping labels and tracking) and <b>Resend</b> (email notifications). We don’t sell your information or use it for advertising.</p>
      <h2>Cookies</h2>
      <p>We use only the cookies needed to keep you signed in.</p>
      <h2>Keeping and deleting data</h2>
      <p>We keep your data while your account is open. Order and payment records are kept as long as the law and payment providers require. To delete your account or get a copy of your data, email {CONTACT}.</p>
      <h2>Changes</h2>
      <p>We’ll post changes on this page with a new date above.</p>
    </LegalPage>
  );
}
