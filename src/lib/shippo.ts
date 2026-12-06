import 'server-only';
import { env } from '@/lib/env';

const BASE = 'https://api.goshippo.com';

export type Address = {
  name: string; street1: string; street2?: string; city: string; state: string; zip: string;
  country: string; phone?: string; email?: string;
};

export const PARCELS = {
  tee:    { label: 'Tee or soft goods · poly mailer', length: 10, width: 8,  height: 1, weight: 0.6 },
  hoodie: { label: 'Hoodie or jacket · poly mailer',  length: 12, width: 10, height: 3, weight: 1.6 },
  poster: { label: 'Poster · tube',                   length: 25, width: 3,  height: 3, weight: 0.8 },
  vinyl:  { label: 'Vinyl · LP mailer',               length: 13, width: 13, height: 1, weight: 1.6 },
  box:    { label: 'Small box · pins, patches, CDs',  length: 9,  width: 6,  height: 4, weight: 1.5 },
} as const;
export type ParcelKey = keyof typeof PARCELS;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { Authorization: `ShippoToken ${env.shippoToken}`, 'Content-Type': 'application/json' },
    cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Shippo ${res.status}: ${JSON.stringify(body).slice(0, 400)}`);
  return body as T;
}

type Rate = { object_id: string; amount: string; currency: string; provider: string; servicelevel?: { name?: string } };
type Shipment = { object_id: string; rates?: Rate[]; messages?: { text?: string }[] };
type Transaction = {
  object_id: string; status: string; tracking_number?: string; tracking_url_provider?: string;
  label_url?: string; messages?: { text?: string }[];
};

export class ShippingError extends Error {}

/** Rates the parcel, refuses anything over maxCents, then buys the cheapest label. */
export async function buyCheapestLabel(from: Address, to: Address, parcel: ParcelKey, maxCents: number, orderId: string) {
  const p = PARCELS[parcel];
  const shipment = await call<Shipment>('/shipments/', {
    method: 'POST',
    body: JSON.stringify({
      address_from: from, address_to: to, async: false,
      parcels: [{ length: String(p.length), width: String(p.width), height: String(p.height), distance_unit: 'in', weight: String(p.weight), mass_unit: 'lb' }],
    }),
  });
  const rates = (shipment.rates ?? []).filter((r) => r.currency === 'USD').sort((a, b) => parseFloat(a.amount) - parseFloat(b.amount));
  if (!rates.length) {
    const why = (shipment.messages ?? []).map((m) => m.text).filter(Boolean).join(' ');
    throw new ShippingError(`No carrier could quote this shipment. ${why || 'Check both addresses.'}`);
  }
  const best = rates[0];
  const cost = Math.round(parseFloat(best.amount) * 100);
  if (cost > maxCents) throw new ShippingError(`The cheapest label is $${(cost / 100).toFixed(2)}, over the $${(maxCents / 100).toFixed(2)} limit. Try a smaller package or contact the board admin.`);

  const tx = await call<Transaction>('/transactions/', {
    method: 'POST',
    body: JSON.stringify({ rate: best.object_id, label_file_type: 'PDF_4x6', async: false, metadata: `order:${orderId}` }),
  });
  if (tx.status !== 'SUCCESS' || !tx.label_url || !tx.tracking_number) {
    throw new ShippingError(`The label purchase failed. ${(tx.messages ?? []).map((m) => m.text).join(' ')}`.trim());
  }
  return {
    transactionId: tx.object_id, labelUrl: tx.label_url, trackingNumber: tx.tracking_number,
    trackingUrl: tx.tracking_url_provider ?? null, carrier: best.provider.toLowerCase(), costCents: cost,
  };
}

export type TrackStatus = 'PRE_TRANSIT' | 'TRANSIT' | 'DELIVERED' | 'RETURNED' | 'FAILURE' | 'UNKNOWN';
export async function getTracking(carrier: string, trackingNumber: string) {
  const t = await call<{ tracking_status?: { status?: TrackStatus; status_date?: string } }>(
    `/tracks/${encodeURIComponent(carrier)}/${encodeURIComponent(trackingNumber)}`);
  return { status: (t.tracking_status?.status ?? 'UNKNOWN') as TrackStatus, at: t.tracking_status?.status_date ?? null };
}

/** Asks Shippo to refund an unused label. Best effort: a scanned label can't be refunded. */
export async function refundLabel(transactionId: string) {
  try { await call('/refunds/', { method: 'POST', body: JSON.stringify({ transaction: transactionId, async: false }) }); return true; }
  catch { return false; }
}
