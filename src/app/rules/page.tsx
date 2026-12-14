import { LegalPage } from '@/components/Legal';
import { paymentsOn } from '@/lib/settings';

export const metadata = { title: 'House rules · MerchBabes' };

export default async function Rules() {
  if (!(await paymentsOn())) return <BetaRules />;
  return (
    <LegalPage title="House rules">
      <h2>How it works</h2>
      <ol>
        <li><b>Fans post wants.</b> Heroes going to that show offer to grab the item at a price.</li>
        <li><b>Heroes post drops.</b> Fans claim them or make an offer.</li>
        <li><b>The fan pays through MerchBabes.</b> The money is held, not sent to the hero.</li>
        <li><b>The hero ships</b> with a tracked label bought in the app.</li>
        <li><b>The fan confirms it arrived</b>, and the hero is paid. If the fan doesn’t confirm or report a problem within 3 days of delivery, the hero is paid automatically.</li>
      </ol>
      <h2>Always</h2>
      <ul>
        <li>Pay and get paid only through MerchBabes. Asking to pay by Venmo, Cash App, Zelle or anything else outside the app gets accounts suspended, and those payments have no protection.</li>
        <li>Describe items honestly, including size, condition and whether you have it yet.</li>
        <li>Price fairly. Charging a bit over the merch-table price for your trip and your time is fine; flipping for a big markup isn’t. Listings show the table price fans reported next to yours.</li>
        <li>Ship within 7 days of payment, or the fan is refunded automatically.</li>
        <li>Keep addresses, phone numbers and payment details out of threads. The app handles them.</li>
      </ul>
      <h2>Not allowed</h2>
      <ul>
        <li>Counterfeit, bootleg or unofficial merch presented as official.</li>
        <li>Tickets, wristbands, passes or anything that grants entry.</li>
        <li>Alcohol, drugs, weapons, or anything illegal to sell or ship.</li>
        <li>Harassment, hate, threats, or sharing someone’s personal information.</li>
        <li>Fake listings, fake reviews, or using more than one account to inflate reputation.</li>
        <li>Buying out the merch table, or bulk-buying limited items to flip. MerchBabes is for fans grabbing merch for fans.</li>
        <li>Accounts for anyone under 18.</li>
      </ul>
      <h2>If something goes wrong</h2>
      <p>Use <b>Report a problem</b> on the order before you confirm delivery. That freezes the payment while the board admin reviews it. Use <b>Report this listing</b> on any want or drop that breaks these rules. Accounts that break them can be suspended, which takes down their listings.</p>
    </LegalPage>
  );
}

/** While MerchBabes isn't processing payments, deals are arranged directly between the two people. */
function BetaRules() {
  return (
    <LegalPage title="House rules">
      <div className="notice"><b>Beta:</b> MerchBabes doesn’t process or hold payments yet. You arrange payment and the handoff directly with the other person.</div>
      <h2>How it works</h2>
      <ol>
        <li><b>Fans post wants.</b> Heroes going to that show offer to grab the item at a price.</li>
        <li><b>Heroes post drops.</b> Fans claim them or make an offer.</li>
        <li><b>Accepting starts a private deal.</b> Only the two of you and the board admin can see its thread. Agree on payment and the handoff there.</li>
        <li><b>The hero marks it handed off</b> (in person or shipped, with tracking if mailed).</li>
        <li><b>The fan confirms it’s in hand.</b> The deal completes, you both earn reputation, and you can review each other.</li>
      </ol>
      <h2>Always</h2>
      <ul>
        <li>Meet at the show and pay when the merch is in your hands. That’s the safest deal. If it’s shipped, pay with a method that has buyer protection, like PayPal Goods &amp; Services or a credit card. Never send “friends &amp; family” payments to someone you don’t know.</li>
        <li>Check the other person’s reputation and reviews before you pay.</li>
        <li>Describe items honestly, including size, condition and whether you have it yet.</li>
        <li>Price fairly. Charging a bit over the merch-table price for your trip and your time is fine; flipping for a big markup isn’t. Listings show the table price fans reported next to yours.</li>
        <li>Share addresses, phone numbers and payment handles only in your private deal thread, never on a listing or its public thread.</li>
        <li>Meet in a public place for in-person handoffs. The venue’s merch line is fine.</li>
      </ul>
      <h2 id="safety">Staying safe</h2>
      <ul>
        <li><b>Hand-off code.</b> Every deal gives the fan a 4-digit code. Show it to your hero only once the merch is in your hands; entering it completes the deal for both of you.</li>
        <li><b>Photo check.</b> Heroes can send a photo of the actual item and size tag before buying it, and the fan approves it.</li>
        <li><b>Warnings in threads.</b> Asking for payment up front, Friends &amp; Family payments, gift cards, crypto or wire transfers, or moving the chat to another app, gets flagged to the other person. Those are the usual signs of a scam.</li>
        <li><b>Block.</b> Block anyone from their profile or your deal. They can’t message you, offer, claim or ask you to grab again.</li>
        <li><b>Your shows are private.</b> Nobody sees which shows you’re going to unless you offer to grab merch at one, and then only on that show’s page until it’s over. You can hide your profile any time in Settings.</li>
      </ul>
      <h2>Not allowed</h2>
      <ul>
        <li>Counterfeit, bootleg or unofficial merch presented as official.</li>
        <li>Tickets, wristbands, passes or anything that grants entry.</li>
        <li>Alcohol, drugs, weapons, or anything illegal to sell or ship.</li>
        <li>Harassment, hate, threats, or sharing someone’s personal information.</li>
        <li>Fake listings, fake reviews, or using more than one account to inflate reputation.</li>
        <li>Buying out the merch table, or bulk-buying limited items to flip. MerchBabes is for fans grabbing merch for fans.</li>
        <li>Accounts for anyone under 18.</li>
      </ul>
      <h2>If something goes wrong</h2>
      <p>Use <b>Report a problem</b> on the deal page. The board admin reviews the thread and can cancel the deal or suspend accounts. MerchBabes can’t refund money you paid someone directly, so ask your payment provider about buyer protection too. Use <b>Report this listing</b> on any want, drop or show that breaks these rules.</p>
    </LegalPage>
  );
}
