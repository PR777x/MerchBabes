export type OrderStatus =
  | 'awaiting_payment' | 'paid' | 'label_created' | 'shipped' | 'delivered'
  | 'releasing' | 'released' | 'disputed' | 'refunding' | 'refunded' | 'cancelled'
  | 'awaiting_handoff' | 'handed_off';

export type Order = {
  id: string; kind: 'want' | 'drop'; mode?: 'escrow' | 'direct'; want_id: string | null; offer_id: string | null; drop_id: string | null; claim_id: string | null;
  buyer_id: string; seller_id: string; title: string; size: string;
  item_cents: number; shipping_cents: number; fee_cents: number; total_cents: number;
  status: OrderStatus; ship_to_masked: string | null;
  checkout_session_id: string | null; payment_intent_id: string | null; charge_id: string | null;
  transfer_id: string | null; refund_id: string | null;
  shippo_transaction_id: string | null; label_url: string | null; label_cost_cents: number | null;
  carrier: string | null; tracking_number: string | null; tracking_url: string | null;
  dispute_reason: string | null; pay_by: string; paid_at: string | null; label_at: string | null;
  shipped_at: string | null; delivered_at: string | null; released_at: string | null; closed_at: string | null;
  created_at: string;
};

export type Profile = { id: string; handle: string; display_name: string; avatar_url: string | null; bio: string; home_metro: string; payouts_ready: boolean };

export const STATUS_LABEL: Record<string, string> = {
  open: 'Open', claimed: 'Hero locked', fulfilled: 'Fulfilled', cancelled: 'Cancelled', removed: 'Removed',
  available: 'Available', closed: 'Closed', planned: 'Grabbing at show', in_hand: 'In hand',
  pending: 'Pending', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn',
  awaiting_payment: 'Awaiting payment', paid: 'Paid · held', label_created: 'Label created', shipped: 'In transit',
  delivered: 'Delivered', releasing: 'Paying out', released: 'Complete', disputed: 'Under review',
  refunding: 'Refunding', refunded: 'Refunded', awaiting_handoff: 'Arranging', handed_off: 'Handed off',
};
