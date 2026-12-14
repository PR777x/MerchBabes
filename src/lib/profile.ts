export const ACCENTS: Record<string, { label: string; color: string }> = {
  ember: { label: 'Ember', color: '#f27d26' }, rose: { label: 'Rose', color: '#fb7185' }, violet: { label: 'Violet', color: '#a78bfa' },
  sky: { label: 'Sky', color: '#38bdf8' }, emerald: { label: 'Emerald', color: '#34d399' }, amber: { label: 'Amber', color: '#fbbf24' },
};
export const BANNERS: Record<string, string> = {
  ember: 'Ember', midnight: 'Midnight', violet: 'Violet haze', toxic: 'Toxic', blood: 'Blood moon', steel: 'Steel', ocean: 'Deep water', dusk: 'Dusk',
};
export const PROFILE_BASE = 'id,handle,display_name,avatar_url,bio,home_metro,created_at';
export const PROFILE_FULL = `${PROFILE_BASE},about,banner_url,banner_style,accent,instagram`;
export type FullProfile = {
  id: string; handle: string; display_name: string; avatar_url: string | null; bio: string; home_metro: string; created_at: string;
  about?: string; banner_url?: string | null; banner_style?: string; accent?: string; instagram?: string;
  /** SQL 0018. Missing before it runs, which reads as "not shared" and "not hidden". */
  history_public?: boolean; hidden?: boolean;
};

/** Before the profile-customization update runs, the extra columns don't exist; fall back to the basics. */
export async function loadProfile(s: any, col: 'id' | 'handle', value: string): Promise<FullProfile | null> {
  const full = await s.from('profiles').select(PROFILE_FULL).eq(col, value).maybeSingle();
  let p = full.error ? ((await s.from('profiles').select(PROFILE_BASE).eq(col, value).maybeSingle()).data as FullProfile | null) : (full.data as FullProfile | null);
  if (!p) return null;
  const priv = await s.from('profiles').select('history_public,hidden').eq('id', p.id).maybeSingle();
  if (!priv.error && priv.data) p = { ...p, ...(priv.data as { history_public: boolean; hidden: boolean }) };
  return p;
}

export const accentColor = (a?: string) => ACCENTS[a ?? 'ember']?.color ?? ACCENTS.ember.color;
