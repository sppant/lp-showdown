import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play, RefreshCw, Skull, Upload } from 'lucide-react';
import { PageTitle, Section, ErrorState, ConfigNeeded } from '@/components/StateBlocks';
import { AuthDialog } from '@/components/AuthDialog';
import { AnalyticsPanel } from '@/components/AnalyticsPanel';
import { useAuth } from '@/lib/auth';
import {
  adminImportSongs, adminInitialize, adminOverview, adminReset, adminRunFinalization, adminSetPaused,
} from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { formatEt } from '@/lib/time';
import type { AdminOverview, SongImport } from '@/lib/types';
import seedSongs from '../../supabase/seed/songs.json';

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="border border-white/10 p-6"><h2 className="display text-3xl">{title}</h2><div className="mt-4 space-y-4">{children}</div></section>;
}

export default function Admin() {
  const auth = useAuth();
  const [signIn, setSignIn] = useState(false);

  if (!auth.configured) return <><PageTitle eyebrow="Restricted" title="Admin" /><Section><ConfigNeeded /></Section></>;
  if (auth.loading) return <PageTitle eyebrow="Restricted" title="Admin" />;
  if (!auth.email) {
    return (
      <>
        <PageTitle eyebrow="Restricted" title="Admin">Sign in with an administrator account.</PageTitle>
        <Section><button type="button" className="btn-red" onClick={() => setSignIn(true)}>Sign in</button></Section>
        <AuthDialog open={signIn} onClose={() => setSignIn(false)} reason="Administrator sign-in." />
      </>
    );
  }
  if (!auth.isAdmin) {
    return (
      <>
        <PageTitle eyebrow="Restricted" title="Not authorized" >This account does not have administrator access.</PageTitle>
        <Section><Link to="/" className="btn-ghost">Back to the battle</Link></Section>
      </>
    );
  }
  return <Dashboard />;
}

function Dashboard() {
  const { data, error, loading, reload } = useAsync(adminOverview);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: `${label}: done` }); await reload(); }
    catch (e) { setMsg({ ok: false, text: `${label}: ${describeError(e)}` }); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageTitle eyebrow="Restricted" title="Admin" />
      <Section className="space-y-6 pb-10">
        {loading && !data ? <p role="status" className="label">Loading…</p> : error ? <ErrorState error={error} onRetry={reload} /> : data && (
          <>
            <div aria-live="polite" className="min-h-6">{msg && <p role="status" className={`text-sm ${msg.ok ? 'text-bone' : 'text-blood-bright'}`}>{msg.text}</p>}</div>
            <Status data={data} />
            <Controls data={data} busy={busy} run={run} />
            <Setup data={data} busy={busy} run={run} />
            <AnalyticsPanel />
            <Recent data={data} />
            <Songs data={data} busy={busy} run={run} />
          </>
        )}
      </Section>
    </>
  );
}

type RunFn = (label: string, fn: () => Promise<unknown>) => Promise<void>;

function Status({ data }: { data: AdminOverview }) {
  const t = data.tournament, c = data.current, l = data.live;
  const age = data.last_tick_at ? Math.round((Date.parse(data.server_now) - Date.parse(data.last_tick_at)) / 1000) : null;
  return (
    <Panel title="Status">
      <dl className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 text-sm">
        <div><dt className="label">Tournament</dt><dd className="mt-1 font-mono">{t ? `${t.name} · ${t.status}` : 'none'}</dd></div>
        <div><dt className="label">Progress</dt><dd className="mt-1 font-mono">{t ? `${t.completed_matchups} / ${t.total_matchups} matchups` : '—'}</dd></div>
        <div><dt className="label">Scheduler (pg_cron)</dt><dd className="mt-1 font-mono">{data.cron_scheduled ? 'scheduled' : 'NOT scheduled'}{age !== null && ` · last run ${age}s ago`}</dd></div>
        <div><dt className="label">Songs</dt><dd className="mt-1 font-mono">{data.songs_active} active / {data.songs_total}</dd></div>
      </dl>
      {c && l && (
        <div className="border-t border-white/10 pt-4" data-testid="live-totals">
          <p className="label">Live totals · {c.stage} · day {c.day_number} · closes {c.ends_at ? formatEt(c.ends_at) : '—'}</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <p><span className="display text-4xl">{l.votes_a}</span> <span className="text-bone-dim">{c.song_a.title}</span></p>
            <p><span className="display text-4xl">{l.votes_b}</span> <span className="text-bone-dim">{c.song_b.title}</span></p>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Controls({ data, busy, run }: { data: AdminOverview; busy: boolean; run: RunFn }) {
  const t = data.tournament;
  const live = t && t.status !== 'completed';
  const [confirm, setConfirm] = useState('');
  return (
    <Panel title="Controls">
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={busy || !live} className="btn-ghost text-base"
          onClick={() => run(t?.status === 'paused' ? 'Resume' : 'Pause', () => adminSetPaused(t?.status !== 'paused'))}>
          {t?.status === 'paused' ? <><Play size={16} />Resume voting</> : <><Pause size={16} />Pause voting</>}
        </button>
        <button type="button" disabled={busy || !live} className="btn-ghost text-base" onClick={() => run('Run scheduler', () => adminRunFinalization(false))}>
          <RefreshCw size={16} />Process overdue matchups
        </button>
        <button type="button" disabled={busy || !data.current} className="btn-ghost text-base"
          onClick={() => { if (window.confirm('Close the current matchup NOW? The leading song advances. This cannot be undone.')) run('Force finalize', () => adminRunFinalization(true)); }}>
          <Skull size={16} />Force-close current matchup
        </button>
      </div>
      <p className="text-sm text-bone-dim">“Process overdue” is what the scheduler does every minute — use it for recovery. “Force-close” ends today’s matchup immediately (testing only).</p>
      <form className="flex flex-wrap items-end gap-3 border-t border-white/10 pt-4" onSubmit={(e) => { e.preventDefault(); run('Reset', () => adminReset(confirm)).then(() => setConfirm('')); }}>
        <label className="flex-1 min-w-[14rem]"><span className="label">Reset tournament — deletes ALL matchups and votes. Type RESET</span>
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} className="field mt-2" placeholder="RESET" /></label>
        <button type="submit" disabled={busy || confirm !== 'RESET' || !t} className="btn-ghost text-base !border-blood !text-blood-bright disabled:opacity-40">Reset</button>
      </form>
    </Panel>
  );
}

function Setup({ data, busy, run }: { data: AdminOverview; busy: boolean; run: RunFn }) {
  const [name, setName] = useState('LP Showdown');
  const [seed, setSeed] = useState('lp-showdown');
  const [bonus, setBonus] = useState(false);
  const [inter, setInter] = useState(false);
  const [startAt, setStartAt] = useState('');
  const [json, setJson] = useState('');
  const live = data.tournament && data.tournament.status !== 'completed';
  const eligible = useMemo(() => data.songs.filter((s) => s.is_active && (bonus || !s.is_bonus_track) && (inter || !s.is_interlude)).length, [data.songs, bonus, inter]);

  function submit(e: FormEvent) {
    e.preventDefault();
    run('Initialize tournament', () => adminInitialize({ name, seed, includeBonus: bonus, includeInterludes: inter, startAt: startAt ? new Date(startAt).toISOString() : null }));
  }
  function importJson() {
    let parsed: unknown;
    try { parsed = JSON.parse(json); } catch { return run('Import', () => Promise.reject(new Error('That is not valid JSON.'))); }
    if (!Array.isArray(parsed)) return run('Import', () => Promise.reject(new Error('Expected a JSON array of songs.')));
    return run('Import songs', () => adminImportSongs(parsed as SongImport[]));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Initialize tournament">
        {live ? <p className="text-bone-dim">A tournament is running. Reset it to configure a new one.</p> : (
          <form onSubmit={submit} className="space-y-4">
            <label className="block"><span className="label">Name</span><input className="field mt-2" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="block"><span className="label">Bracket seed (same seed → same bracket)</span><input className="field mt-2 font-mono" value={seed} onChange={(e) => setSeed(e.target.value)} /></label>
            <label className="flex items-center gap-3"><input type="checkbox" checked={bonus} onChange={(e) => setBonus(e.target.checked)} /><span>Include bonus tracks</span></label>
            <label className="flex items-center gap-3"><input type="checkbox" checked={inter} onChange={(e) => setInter(e.target.checked)} /><span>Include interludes / instrumentals</span></label>
            <label className="block"><span className="label">Start (your local time; empty = now)</span><input type="datetime-local" className="field mt-2" value={startAt} onChange={(e) => setStartAt(e.target.value)} /></label>
            <p className="font-mono text-sm" data-testid="eligible">{eligible} songs → {Math.max(0, eligible - 1)} daily matchups</p>
            <button type="submit" disabled={busy || eligible < 2} className="btn-red">Start tournament</button>
          </form>
        )}
      </Panel>
      <Panel title="Import / update songs">
        <p className="text-sm text-bone-dim">Upserts by <code className="font-mono">slug</code>. Use it to fix metadata or set <code className="font-mono">artwork_url</code> to licensed images.</p>
        <button type="button" disabled={busy} className="btn-ghost text-base" onClick={() => run('Import bundled catalogue', () => adminImportSongs(seedSongs as SongImport[]))}><Upload size={16} />Load bundled catalogue ({seedSongs.length} tracks)</button>
        <textarea aria-label="Songs JSON" value={json} onChange={(e) => setJson(e.target.value)} rows={6} className="field font-mono text-xs" placeholder='[{"slug":"…","title":"…","album":"…","album_order":1,"release_year":2000,"track_number":1}]' />
        <button type="button" disabled={busy || !json.trim()} className="btn-ghost text-base" onClick={importJson}>Import JSON</button>
      </Panel>
    </div>
  );
}

function Recent({ data }: { data: AdminOverview }) {
  if (!data.recent.length) return null;
  return (
    <Panel title="Completed matchups">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="label"><tr><th className="py-2 pr-4">Day</th><th className="pr-4">Winner</th><th className="pr-4">Loser</th><th>Votes</th></tr></thead>
          <tbody>
            {data.recent.map((m) => {
              const wa = m.winner_song_id === m.song_a.id;
              const [w, l] = wa ? [m.song_a, m.song_b] : [m.song_b, m.song_a];
              const [wv, lv] = wa ? [m.results?.votes_a ?? 0, m.results?.votes_b ?? 0] : [m.results?.votes_b ?? 0, m.results?.votes_a ?? 0];
              return <tr key={m.id} className="border-t border-white/10"><td className="py-2 pr-4 font-mono">{m.day_number}</td><td className="pr-4">{w.title}</td><td className="pr-4 text-bone-dim">{l.title}</td><td className="font-mono">{wv}–{lv}{m.decided_by_tiebreak ? ' (tiebreak)' : ''}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Songs({ data, busy, run }: { data: AdminOverview; busy: boolean; run: RunFn }) {
  const locked = !!data.tournament && data.tournament.status !== 'completed';
  const toSong = (s: AdminOverview['songs'][number], patch: Partial<SongImport>): SongImport => ({ ...s, ...patch });
  return (
    <Panel title={`Catalogue (${data.songs.length})`}>
      <p className="text-sm text-bone-dim">{locked ? 'Active flags only matter before a tournament starts.' : 'Deactivate a song to keep it out of the bracket.'} Bonus tracks and interludes are excluded by default.</p>
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="label sticky top-0 bg-ink-950"><tr><th className="py-2 pr-3">Active</th><th className="pr-3">Song</th><th className="pr-3">Album</th><th className="pr-3">Type</th><th>Artwork URL</th></tr></thead>
          <tbody>
            {data.songs.map((s) => (
              <tr key={s.id} className="border-t border-white/10">
                <td className="py-1.5 pr-3"><input type="checkbox" aria-label={`Active: ${s.title}`} checked={s.is_active} disabled={busy}
                  onChange={(e) => run(`Update ${s.title}`, () => adminImportSongs([toSong(s, { is_active: e.target.checked })]))} /></td>
                <td className="pr-3">{s.title}</td><td className="pr-3 text-bone-dim">{s.album}</td>
                <td className="pr-3 font-mono text-xs">{s.is_bonus_track ? 'bonus' : s.is_interlude ? 'interlude' : 'song'}</td>
                <td><input aria-label={`Artwork URL: ${s.title}`} defaultValue={s.artwork_url ?? ''} placeholder="https://…" className="field !py-1 text-xs"
                  onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (s.artwork_url ?? null)) run(`Artwork ${s.title}`, () => adminImportSongs([toSong(s, { artwork_url: v })])); }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
