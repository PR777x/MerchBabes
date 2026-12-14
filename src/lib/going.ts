import 'server-only';

type Db = { rpc: (fn: string, args: Record<string, unknown>) => any; from: (t: string) => any };
export type Hero = { user_id: string; created_at: string };

/**
 * Heroes who said they can grab merch at one show, for a signed-in viewer.
 * Who's going is private (SQL 0018): only people offering to grab are listed, one show at a time.
 * Before 0018 is pasted, falls back to reading the table, which the old rule still allows.
 */
export async function heroesAt(s: Db, showId: string): Promise<Hero[]> {
  const { data, error } = await s.rpc('show_heroes', { p_show: showId });
  if (!error) return (data ?? []) as Hero[];
  const old = await s.from('show_going').select('user_id,created_at').eq('show_id', showId).eq('can_grab', true).order('created_at').limit(300);
  return (old.data ?? []) as Hero[];
}

/** Whether you've ticked "I'm 18 or older". True before SQL 0018 is pasted, so nobody gets stuck. */
export async function adultConfirmed(s: Db): Promise<boolean> {
  const { data, error } = await s.rpc('adult_confirmed', {});
  return error ? true : data === true;
}
