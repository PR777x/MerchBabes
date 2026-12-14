import { LegalPage, OPERATOR, CONTACT, STATE } from '@/components/Legal';
import { paymentsOn } from '@/lib/settings';

export const metadata = { title: 'Terms · MerchBabes' };

export default async function Terms() {
  const pay = await paymentsOn();
  return (
    <LegalPage title="Terms of use">
      <p>These terms are an agreement between you and {OPERATOR} (“MerchBabes,” “we”). By creating an account or using the site, you agree to them and to the <a href="/rules">House rules</a>.</p>
      <h2>1. Who can use MerchBabes</h2>
      <p>You must be at least 18 and able to form a binding contract, and you confirm that when you join. One account per person. You’re responsible for activity on your account.</p>
      <h2>2. What MerchBabes is</h2>
      <p>MerchBabes is a marketplace that connects fans who want merchandise (“fans”) with people who can get it (“heroes”). Heroes, not MerchBabes, are the sellers. We don’t own, inspect or guarantee any item, and we don’t employ heroes.</p>
      {pay ? <>
      <h2>3. Payments</h2>
      <p>Fans pay the item price, a shipping charge and a trust fee at checkout. Payments are processed by Stripe and held by MerchBabes until the fan confirms delivery, the automatic release period passes, or an admin resolves a dispute. Heroes are paid through a Stripe account they set up and are bound by Stripe’s terms. Heroes are responsible for any taxes on their earnings. The trust fee isn’t refundable except when we refund an order in full.</p>
      <h2>4. Refunds and disputes</h2>
      <p>A fan is refunded in full if an order isn’t shipped within 7 days of payment. Before confirming delivery, a fan can report a problem, which freezes the payment while we review it. We decide disputes using the order history, tracking and messages, and our decision on releasing or refunding held funds is final as between you and MerchBabes. This doesn’t limit any rights you have with your card issuer.</p>
      <h2>5. Shipping and addresses</h2>
      <p>When you buy, your shipping address is printed on the label the hero downloads. The hero will see it. Heroes may use an address only to ship that order.</p>
      </> : <>
      <h2>3. Payments during the beta</h2>
      <p>While MerchBabes is in beta, we don’t process, hold or transfer any money. When an offer or claim is accepted, the fan and the hero agree on payment and the handoff between themselves, and any payment goes directly from one to the other. MerchBabes is not a party to that payment, charges no fee for it, and can’t refund it. Use a payment method with buyer protection, and you’re responsible for any taxes on what you sell.</p>
      <h2>4. Problems and disputes</h2>
      <p>Either person can report a problem on the deal page. We review the deal’s history and messages and may cancel the deal, remove listings or suspend accounts. Because we never hold the money, we can’t return it. Contact your payment provider about any payment you made.</p>
      <h2>5. Addresses and contact details</h2>
      <p>Share an address, phone number or payment handle only in a private deal thread, and only use someone else’s to complete that deal.</p>
      </>}
      <h2>6. Show information and pricing</h2>
      <p>Show dates, venues and ticket links come from Ticketmaster and from members, and can be wrong or change. Check with the venue or ticket seller before you rely on them. Prices on MerchBabes are set by members. Listings show the merch-table price fans reported, when there is one, next to the asking price. Price fairly, as the <a href="/rules">House rules</a> describe.</p>
      <h2>7. Your content</h2>
      <p>You keep ownership of what you post. You give MerchBabes permission to display it on the site to run the service. Don’t post anything you don’t have the right to share.</p>
      <h2>8. Suspension and leaving</h2>
      <p>We can remove listings or suspend accounts that break these terms or the House rules, or that put other people at risk. Orders already paid are still resolved under section 4. You can delete your account any time in Settings once your open deals are finished or cancelled.</p>
      <h2>9. Meeting in person</h2>
      <p>Hand-offs happen between members, not with MerchBabes. Meet in a public place, like the venue’s merch line. You’re responsible for your own safety and for following the venue’s rules.</p>
      <h2>10. No warranties; limits on liability</h2>
      <p>MerchBabes is provided “as is.” To the extent the law allows, we aren’t liable for indirect or consequential damages, and our total liability for any claim is limited to the fees you paid us in the 12 months before it.</p>
      <h2>11. Changes and contact</h2>
      <p>We may update these terms and will post the new date above. Continued use means you accept them. These terms are governed by the laws of {STATE}. Questions: {CONTACT}.</p>
    </LegalPage>
  );
}
