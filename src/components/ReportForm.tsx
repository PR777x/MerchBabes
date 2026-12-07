import { reportTarget } from '@/app/actions/safety';
import { SubmitButton } from './SubmitButton';

export function ReportForm({ kind, id, returnTo }: { kind: 'want' | 'drop' | 'user' | 'show'; id: string; returnTo: string }) {
  return (
    <details>
      <summary className="mono faint" style={{ cursor: 'pointer' }}>Report this {kind === 'user' ? 'person' : kind === 'show' ? 'show' : 'listing'}</summary>
      <form action={reportTarget.bind(null, kind, id, returnTo)} style={{ display: 'grid', gap: 10, marginTop: 10 }}>
        <label className="sr-only" htmlFor={`report-${id}`}>Reason</label>
        <textarea className="inp" id={`report-${id}`} name="reason" maxLength={600} required placeholder={kind === 'show' ? 'Fake event, wrong date or venue, spam…' : 'Counterfeit, scam, harassment, asking to pay outside MerchBabes…'} />
        <div><SubmitButton className="btn danger sm" pendingText="Sending…">Send report</SubmitButton></div>
      </form>
    </details>
  );
}
