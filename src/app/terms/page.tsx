import { LegalPage, OPERATOR, CONTACT, STATE } from '@/components/Legal';

export const metadata = { title: 'Terms · MerchBabes' };

export default function Terms() {
  return (
    <LegalPage title="Terms of use">
      <p>These terms are an agreement between you and {OPERATOR} (“MerchBabes,” “we”). By creating an account or using the site, you agree to them and to the <a href="/rules">House rules</a>.</p>
      <h2>1. Who can use MerchBabes</h2>
      <p>You must be at least 18 and able to form a binding contract. One account per person. You’re responsible for activity on your account.</p>
      <h2>2. What MerchBabes is</h2>
      <p>MerchBabes is a marketplace that connects fans who want merchandise (“fans”) with people who can get it (“heroes”). Heroes, not MerchBabes, are the sellers. We don’t own, inspect or guarantee any item, and we don’t employ heroes.</p>
      <h2>3. Payments</h2>
      <p>Fans pay the item price, a shipping charge and a trust fee at checkout. Payments are processed by Stripe and held by MerchBabes until the fan confirms delivery, the automatic release period passes, or an admin resolves a dispute. Heroes are paid through a Stripe account they set up and are bound by Stripe’s terms. Heroes are responsible for any taxes on their earnings. The trust fee isn’t refundable except when we refund an order in full.</p>
      <h2>4. Refunds and disputes</h2>
      <p>A fan is refunded in full if an order isn’t shipped within 7 days of payment. Before confirming delivery, a fan can report a problem, which freezes the payment while we review it. We decide disputes using the order history, tracking and messages, and our decision on releasing or refunding held funds is final as between you and MerchBabes. This doesn’t limit any rights you have with your card issuer.</p>
      <h2>5. Shipping and addresses</h2>
      <p>When you buy, your shipping address is printed on the label the hero downloads. The hero will see it. Heroes may use an address only to ship that order.</p>
      <h2>6. Your content</h2>
      <p>You keep ownership of what you post. You give MerchBabes permission to display it on the site to run the service. Don’t post anything you don’t have the right to share.</p>
      <h2>7. Suspension</h2>
      <p>We can remove listings or suspend accounts that break these terms or the House rules, or that put other people at risk. Orders already paid are still resolved under section 4.</p>
      <h2>8. No warranties; limits on liability</h2>
      <p>MerchBabes is provided “as is.” To the extent the law allows, we aren’t liable for indirect or consequential damages, and our total liability for any claim is limited to the fees you paid us in the 12 months before it.</p>
      <h2>9. Changes and contact</h2>
      <p>We may update these terms and will post the new date above. Continued use means you accept them. These terms are governed by the laws of {STATE}. Questions: {CONTACT}.</p>
    </LegalPage>
  );
}
