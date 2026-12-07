import { dayNum, monthShort, weekday } from '@/lib/shows';

/** The ticket-stub date block used on show cards and pages. */
export function DateStub({ date, end }: { date: string; end?: string | null }) {
  return (
    <div className="dstub" aria-hidden="true">
      <span className="m">{monthShort(date)}</span>
      <span className="d">{dayNum(date)}{end && end !== date ? <small>–{dayNum(end)}</small> : null}</span>
      <span className="w">{weekday(date)}</span>
    </div>
  );
}
