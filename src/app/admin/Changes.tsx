import { admin } from '@/lib/supabase/admin';
import { recentCommits, recentRuns, sqlCommits, repoUrl, type Run } from '@/lib/github';
import { fmtWhen, ago } from '@/lib/format';

type SP = Record<string, string | string[] | undefined>;

function runBadge(r?: Run) {
  if (!r) return <span className="st pending">No check</span>;
  if (r.status !== 'completed') return <span className="st pending">Checking…</span>;
  return r.conclusion === 'success' ? <span className="st released">Passed</span> : r.conclusion === 'cancelled' || r.conclusion === 'skipped' ? <span className="st cancelled">Skipped</span> : <span className="st disputed">Failed</span>;
}

/** Admin → Changes: who pushed what, whether it passed, which SQL files are run in Supabase, and the daily import. */
export async function AdminChanges({ tabs }: { sp: SP; tabs: React.ReactNode }) {
  const [{ commits, error: cErr }, { runs, error: rErr }, sqlShas, log] = await Promise.all([
    recentCommits(40), recentRuns(80), sqlCommits(),
    admin().from('migration_log').select('name,applied_at,detected').order('name'),
  ]);
  // SQL files: shipped in this build vs run in Supabase.
  const shipped = (process.env.MB_MIGRATIONS || '').split(',').filter(Boolean);
  const logRows = (log.data ?? []) as { name: string; applied_at: string; detected: boolean }[];
  const ran = new Map(logRows.map((r) => [r.name, r]));
  const noLog = !!log.error;
  const pending = shipped.filter((m) => !ran.has(m));
  const unknown = logRows.filter((r) => !shipped.includes(r.name)); // run in Supabase but not in this build's code

  const ci = new Map<string, Run>();
  for (const r of runs) if (r.name !== 'Import shows' && !ci.has(r.sha)) ci.set(r.sha, r);
  const imports = runs.filter((r) => r.name === 'Import shows').slice(0, 6);
  const builtAt = process.env.NEXT_PUBLIC_BUILT_AT || '';
  const liveSha = process.env.MB_COMMIT || '';
  // Which commit is live: the build's own commit if known, else the newest commit older than the build.
  const live = liveSha ? commits.find((c) => c.sha === liveSha) : commits.find((c) => builtAt && c.at <= builtAt);
  const authors = [...new Set(commits.slice(0, 20).map((c) => c.login ?? c.author))];

  return (
    <div className="wrap page" style={{ maxWidth: 900 }}>
      <h1>Admin</h1>
      {tabs}
      <div className="stats">
        {[['Pushes · 7 days', commits.filter((c) => Date.now() - new Date(c.at).getTime() < 7 * 864e5).length], ['People pushing', authors.length], ['Last push', commits[0] ? ago(commits[0].at) : '—'],
          ['SQL waiting', noLog ? '?' : pending.length], ['Live build', process.env.NEXT_PUBLIC_BUILD || '—'], ['Last import', imports[0] ? (imports[0].conclusion === 'success' ? 'Passed' : imports[0].status !== 'completed' ? 'Running' : 'Failed') : '—']].map(([l, v]) => (
          <div key={String(l)}><b>{v}</b><span>{l}</span></div>))}
      </div>

      <section className="panel" id="sql">
        <h2>Database (SQL files)</h2>
        {noLog ? <div className="notice" style={{ margin: 0 }}>Paste <b>0017_migration_log.sql</b> into Supabase → SQL Editor to start tracking which SQL files have been run.</div>
          : pending.length ? <div className="notice" style={{ margin: 0 }}><b>{pending.length} SQL file{pending.length > 1 ? 's' : ''} in the code but not run in Supabase yet:</b> {pending.join(', ')}. Open each in <a href={`${repoUrl}/tree/main/supabase/migrations`} target="_blank" rel="noopener">supabase/migrations</a>, paste it into Supabase → SQL Editor and Run. Until then, the features that need it stay switched off.</div>
          : <p className="dim" style={{ margin: 0 }}>All {shipped.length} SQL files in the live code have been run in Supabase. ✓</p>}
        {!!unknown.length && <p className="faint" style={{ margin: 0, fontSize: 13 }}>Run in Supabase but not in the live code yet (probably pushed and still deploying): {unknown.map((u) => u.name).join(', ')}.</p>}
        {!noLog && <div className="list">{[...shipped].reverse().map((m) => {
          const r = ran.get(m);
          return <a key={m} className="li" href={`${repoUrl}/blob/main/supabase/migrations/${m}.sql`} target="_blank" rel="noopener">
            <span className="mono" style={{ fontSize: 12, minWidth: 0, overflowWrap: 'anywhere' }}>{m}.sql</span>
            {r ? <span className="st released" title={r.detected ? 'Was already in place when tracking started' : ''}>{r.detected ? 'Run (before tracking)' : `Run ${fmtWhen(r.applied_at)}`}</span> : <span className="st disputed">Not run yet</span>}
          </a>;
        })}</div>}
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>Every new SQL file ends with a line that records itself here when it’s run. Edits made by hand in Supabase’s table editor aren’t tracked.</p>
      </section>

      <section className="panel" id="pushes">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2>Pushes to the site</h2><a className="btn ghost sm" href={`${repoUrl}/commits/main`} target="_blank" rel="noopener">All on GitHub</a></div>
        {(cErr || rErr) && <div className="notice" style={{ margin: 0 }}>{cErr || rErr}</div>}
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>Newest first. “Checks” are the automatic tests and build GitHub runs on every push; Firebase deploys after them (about 5 minutes). Live build: {process.env.NEXT_PUBLIC_BUILD || '—'}{builtAt ? `, built ${fmtWhen(builtAt)}` : ''}.</p>
        {commits.length ? <div className="list">{commits.map((c) => {
          const [title, ...rest] = c.message.split('\n'); const more = rest.join('\n').trim();
          const isLive = live?.sha === c.sha;
          return <div key={c.sha} className="li chg" style={{ alignItems: 'start' }}>
            <span className="person-av" style={{ width: 32, height: 32 }}>{c.avatar ? <img src={c.avatar} alt="" loading="lazy" /> : c.author.slice(0, 1).toUpperCase()}</span>
            <div style={{ minWidth: 0, display: 'grid', gap: 3 }}>
              <a href={c.url} target="_blank" rel="noopener" style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{title}</a>
              <span className="faint" style={{ fontSize: 12 }}>{c.login ? `@${c.login}` : c.author} · {fmtWhen(c.at)} · <span className="mono">{c.sha.slice(0, 7)}</span>{sqlShas.has(c.sha) ? ' · changes the database' : ''}</span>
              {more && <details><summary className="faint" style={{ fontSize: 12, cursor: 'pointer' }}>Details</summary><pre className="admstack" style={{ maxHeight: 180 }}>{more.replace(/\n*Co-Authored-By:[\s\S]*$/i, '').trim()}</pre></details>}
            </div>
            <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
              {isLive && <span className="st accepted">Live</span>}
              {sqlShas.has(c.sha) && <span className="st pending">SQL</span>}
              {ci.get(c.sha) ? <a href={ci.get(c.sha)!.url} target="_blank" rel="noopener">{runBadge(ci.get(c.sha))}</a> : runBadge(undefined)}
            </div>
          </div>;
        })}</div> : !cErr && <p className="dim" style={{ margin: 0 }}>No pushes found.</p>}
      </section>

      <section className="panel" id="imports">
        <h2>Daily show import</h2>
        {imports.length ? <div className="list">{imports.map((r) => (
          <a key={r.id} className="li" href={r.url} target="_blank" rel="noopener"><span>{fmtWhen(r.at)} · {r.event === 'schedule' ? 'scheduled' : 'run by hand'}</span>{runBadge(r)}</a>))}</div>
          : <p className="dim" style={{ margin: 0 }}>No recent runs found.</p>}
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>Runs every morning at 5:23 Eastern. Run it by hand from <a href={`${repoUrl}/actions/workflows/import-shows.yml`} target="_blank" rel="noopener">GitHub → Actions → Import shows</a> → Run workflow.</p>
      </section>
    </div>
  );
}
