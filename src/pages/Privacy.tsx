import { useState } from 'react';
import { PageTitle, Section } from '@/components/StateBlocks';
import { ContactLine, Prose } from '@/components/Legal';
import { useAuth } from '@/lib/auth';
import { deleteMyAccount } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { LEGAL_UPDATED } from '@/lib/legal';

function DeleteAccount() {
  const auth = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!auth.configured || !(auth.userId || auth.email)) return <p>You have no account here yet. One is created the first time you vote, and you can delete it from this page afterwards. Clearing your browser’s site data also disconnects you from it.</p>;
  async function go() {
    setBusy(true); setMsg(null);
    try { await deleteMyAccount(); await auth.signOut(); setMsg('Your account and your votes have been deleted.'); }
    catch (e) { setMsg(describeError(e)); }
    finally { setBusy(false); setConfirm(false); }
  }
  return (
    <div className="border border-white/15 p-5" data-testid="delete-account">
      <p>You vote without an email. Deleting removes your anonymous voting account, every vote you cast, your Stage Hop scores and ghosts. This cannot be undone.</p>
      {auth.isAdmin ? <p className="mt-3 text-bone-mute">Administrator accounts cannot be deleted from here.</p> : confirm ? (
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={go} className="btn-red">{busy ? 'Deleting…' : 'Yes, delete everything'}</button>
          <button type="button" onClick={() => setConfirm(false)} className="btn-ghost">Cancel</button>
        </div>
      ) : <button type="button" onClick={() => setConfirm(true)} className="btn-ghost mt-4">Delete my account</button>}
      {msg && <p role="status" className="mt-3 text-white">{msg}</p>}
    </div>
  );
}

export default function Privacy() {
  return (
    <>
      <PageTitle eyebrow={`Last updated ${LEGAL_UPDATED}`} title="Privacy">Plain-language summary: we collect as little as possible, we never sell anything, and you can delete your account yourself.</PageTitle>
      <Section className="pb-10">
        <Prose>
          <h2>Who we are</h2>
          <p>LP Showdown is an unofficial fan project run by an individual (GitHub: <strong>sppant</strong>). It is not run by, or affiliated with, Linkin Park or any record label. The operator is the controller of the personal data described here.</p>

          <h2>What we collect, and why</h2>
          <ul>
            <li><strong>An anonymous voting account</strong>: the first time you vote, a random identifier is created for you, with no name or email. It lets the tournament count one vote per matchup for your browser. Basis: performing the service you asked for.</li>
            <li><strong>Your guesses</strong> in the “Guess the winner” game: which song you predicted for each matchup, tied to your anonymous voting account. Your streak is calculated from them. Purpose: running the game you chose to play. Deleting your account erases them.</li>
            <li><strong>Your champion pick</strong> in “Who wins it all?”: the one song you locked in, tied to your anonymous voting account. Only totals per song are shown publicly. We also note in your account which daily result you have already seen in the welcome-back recap, so it is not shown twice. Both are erased when you delete your account.</li>
            <li><strong>Your best Stage Hop distance</strong> is kept in your anonymous account, if you have one (you get one the first time you vote, guess or pick). Otherwise it only lasts for that visit. It is erased when you delete your account.</li>
            <li><strong>Your Stage Hop goals, streak, picks and settings</strong>: your progress on the day’s three goals, your day streak, the guitar picks you have collected in total, the run trail you chose and your sound on/off choice are kept in your anonymous account, if you have one. Otherwise they only last for that visit. Purpose: running the game features you chose to use. They are erased when you delete your account, and nothing about them is shown to anyone else.</li>
            <li><strong>Your Stage Hop ghost</strong>: when a run becomes your best of the day, the server also keeps a recording of it (how far along the stage you were, how high, and whether in the air, ten times a second), with your member and score, linked to your anonymous account. Other players can race it as a see-through “ghost”, shown only under your made-up nickname. If you share a run, the link contains a random run id: anyone who has the link can race your best run of that day, and nothing else about you. Ghosts are deleted after three days and when you delete your account.</li>
            <li><strong>Your Stage Hop daily scores</strong>: when you play Stage Hop (every run is today’s run), the server keeps your best score for that day, which member you played, how long the run lasted, and the time, linked to your anonymous account. The public board shows only a nickname made up for you (two words and two digits, worked out from your account, never a name you type), your member and your score. Nothing else about you is shown. Purpose: running the daily board and rejecting impossible scores. Basis: performing the service you asked for. Run records are deleted after three days; scores are erased when you delete your account.</li>
            <li><strong>A scrambled network code</strong> when you vote: your IP address, mixed with the matchup and a secret key, is turned into a one-way code used only to limit how many votes one connection can cast in a matchup. The IP address itself is not stored, and the codes are deleted two days after the matchup ends. Basis: our legitimate interest in a fair tournament.</li>
            <li><strong>Your votes</strong>: which song you picked in which matchup, and when. We also store the <strong>country</strong> your connection appears to come from at that moment (looked up from your IP address by our network provider; the IP address itself is not stored). Purpose: running the tournament, preventing duplicate votes, and showing country totals. Basis: performing the service and our legitimate interest in a fair tournament.</li>
            <li><strong>Anonymous visit statistics</strong>: the page you viewed, your country, device type (phone, tablet or desktop), browser family, the website you came from, whether you pressed Listen on a song, and a random-looking code made from your IP address and browser details with a secret key that <strong>changes every day</strong>. The code lets us count fans without following anyone across days. We do not store your IP address, user agent or any cookie for this. Basis: our legitimate interest in understanding and improving the site. We honour your browser’s Do Not Track and Global Privacy Control signals by not recording any of it. Statistics are deleted after 12 months.</li>
          </ul>
          <p>We do not use advertising, profiling or tracking cookies, and we do not sell or share your data for marketing.</p>

          <h2>Cookies and storage on your device</h2>
          <p>We set <strong>no cookies</strong>. When you vote, your browser keeps a session token in its local storage so we can recognise your vote; this is strictly necessary for the voting you asked for and is removed when you clear the site’s data. Because nothing optional is stored on your device, there is no cookie banner to accept.</p>

          <h2>Third parties that handle data</h2>
          <ul>
            <li><strong>Supabase</strong> hosts the database (servers in Ireland, EU).</li>
            <li><strong>GitHub Pages</strong> serves this website and, like any host, sees your IP address when your browser requests it.</li>
            <li><strong>YouTube / Google.</strong> Song pictures are loaded from YouTube’s image servers (<code>i.ytimg.com</code>), so Google can see your IP address when a page with those pictures opens. When you press <strong>Listen</strong>, YouTube’s player (youtube-nocookie.com) loads and Google may set cookies or collect data under its own <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">privacy policy</a>. The player only loads after you press Listen, which is your choice to load it.</li>
          </ul>
          <p>Some of these providers may process data outside the EU/UK under their standard contractual safeguards.</p>

          <h2>Your rights</h2>
          <p>Depending on where you live (for example under the GDPR/UK GDPR or the CCPA), you can ask to see, correct or delete your data, object to our statistics, or complain to your data protection authority. You can <strong>delete your account and votes yourself right here</strong>:</p>
          <DeleteAccount />
          <p>Finished matchups keep their anonymous totals (they identify nobody). For any other request, see “Contact”. Votes are kept while your account exists.</p>

          <h2>Children</h2>
          <p>LP Showdown is not directed at children under 16. Please do not vote if you are younger than that.</p>

          <h2>Contact</h2>
          <p><ContactLine /></p>
          <p>We may update this page; the date at the top shows the latest version.</p>
        </Prose>
      </Section>
    </>
  );
}
