import 'server-only';

const REPO = 'PR777x/MerchBabes';

/**
 * Reads the public repo's activity from GitHub's API. No key needed (public repo); a GITHUB_TOKEN env var,
 * if one is ever added, raises the hourly limit. Results are cached for 5 minutes (at most ~36 calls an hour, under GitHub’s 60) so opening the tab often is fine.
 */
async function gh<T>(path: string): Promise<{ data: T | null; error: string | null }> {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 403 || r.status === 429) return { data: null, error: 'GitHub’s hourly limit for reading without a key was reached. Try again in a bit.' };
    if (!r.ok) return { data: null, error: `GitHub answered ${r.status}.` };
    return { data: (await r.json()) as T, error: null };
  } catch { return { data: null, error: 'Couldn’t reach GitHub just now.' }; }
}

export type Commit = { sha: string; message: string; author: string; login: string | null; avatar: string | null; at: string; url: string; files?: string[] };
export type Run = { id: number; name: string; sha: string; status: string; conclusion: string | null; event: string; at: string; url: string };

export async function recentCommits(n = 40) {
  const { data, error } = await gh<any[]>(`/commits?sha=main&per_page=${n}`);
  const commits: Commit[] = (data ?? []).map((c) => ({
    sha: c.sha, message: String(c.commit?.message ?? ''), author: c.commit?.author?.name ?? c.author?.login ?? 'someone',
    login: c.author?.login ?? null, avatar: c.author?.avatar_url ?? null, at: c.commit?.author?.date ?? c.commit?.committer?.date ?? '', url: c.html_url,
  }));
  return { commits, error };
}

export async function recentRuns(n = 60) {
  const { data, error } = await gh<{ workflow_runs: any[] }>(`/actions/runs?per_page=${n}`);
  const runs: Run[] = (data?.workflow_runs ?? []).map((r) => ({ id: r.id, name: r.name, sha: r.head_sha, status: r.status, conclusion: r.conclusion, event: r.event, at: r.created_at, url: r.html_url }));
  return { runs, error };
}

/** Commits that touched the SQL migrations folder (one call, so the tab can mark which pushes changed the database). */
export async function sqlCommits() {
  const { data } = await gh<any[]>(`/commits?sha=main&path=supabase/migrations&per_page=50`);
  return new Set((data ?? []).map((c) => c.sha as string));
}

export const repoUrl = `https://github.com/${REPO}`;
