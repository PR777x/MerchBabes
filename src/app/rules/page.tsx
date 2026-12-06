import { LegalPage } from '@/components/Legal';

export const metadata = { title: 'House rules · MerchBabes' };

export default function Rules() {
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
      </ul>
      <h2>If something goes wrong</h2>
      <p>Use <b>Report a problem</b> on the order before you confirm delivery. That freezes the payment while the board admin reviews it. Use <b>Report this listing</b> on any want or drop that breaks these rules. Accounts that break them can be suspended, which takes down their listings.</p>
    </LegalPage>
  );
}
