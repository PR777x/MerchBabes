/** Message patterns that show up in merch scams. Each returns the warning to show the other person. */
const RULES: { re: RegExp; why: string }[] = [
  { re: /\b(pay|send|venmo|zelle|cash ?app|paypal)\b[^.?!\n]{0,40}\b(first|up ?front|before|in advance|deposit)\b|\b(deposit|up ?front|half now)\b/i, why: 'asks for money before you have the item' },
  { re: /\b(friends?\s*(and|&)\s*family|f\s*&\s*f|f\/f|ff payment)\b/i, why: 'asks for a PayPal Friends & Family payment, which has no buyer protection' },
  { re: /\b(gift ?cards?|apple card|google play card|steam card|itunes card|crypto|bitcoin|btc|usdt)\b/i, why: 'mentions gift cards or crypto, which can’t be refunded' },
  { re: /\b(whats ?app|telegram|kik|wickr)\b/i, why: 'tries to move the deal to another app, where the board admin can’t see the thread if something goes wrong' },
  { re: /\b(wire transfer|western union|moneygram)\b/i, why: 'asks for a wire transfer, which can’t be reversed' },
];

export function scamFlags(body: string): string[] {
  const out: string[] = [];
  for (const r of RULES) if (r.re.test(body) && !out.includes(r.why)) out.push(r.why);
  return out.slice(0, 2);
}
