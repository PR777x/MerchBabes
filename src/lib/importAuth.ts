import 'server-only';

/** The daily GitHub job sends the import code as a bearer token; the database checks it. */
export function importToken(req: Request) {
  const h = req.headers.get('authorization') ?? '';
  const t = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  return /^[0-9a-f]{64}$/.test(t) ? t : null;
}
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
