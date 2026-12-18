import { Link } from 'react-router-dom';
import { PageTitle, Section } from '@/components/StateBlocks';
import { ContactLine, Prose } from '@/components/Legal';
import { LEGAL_UPDATED } from '@/lib/legal';

export default function Terms() {
  return (
    <>
      <PageTitle eyebrow={`Last updated ${LEGAL_UPDATED}`} title="Terms">The short rules for a free fan project.</PageTitle>
      <Section className="pb-10">
        <Prose>
          <h2>Unofficial fan project</h2>
          <p>LP Showdown is made by a fan, for fans. It is <strong>not affiliated with, endorsed by or connected to Linkin Park</strong>, Warner Records, Machine Shop Recordings or YouTube. “Linkin Park” and every song and album title belong to their respective owners and are used only to identify songs.</p>

          <h2>Music, pictures and video</h2>
          <p>We host no music and no copyrighted recordings. Song previews are played by <strong>YouTube’s own embedded player</strong> from the official channel, and song pictures are YouTube’s own thumbnails, loaded directly from YouTube. They remain the property of their owners. If you are a rights holder and want something removed, <ContactLine /> We will act promptly.</p>

          <h2>Voting rules</h2>
          <ul>
            <li>One vote per person per matchup. Votes cannot be changed or withdrawn once cast.</li>
            <li>Voting closes at midnight US Eastern Time. The server’s clock decides.</li>
            <li>Do not use bots, multiple accounts, or anything meant to manipulate results. We may remove votes or accounts that do.</li>
            <li>Results are computed automatically and are final. Ties go to the song listed first, as shown in the matchup.</li>
          </ul>

          <h2>Your account</h2>
          <p>You can vote without an email: an anonymous account is created in your browser the first time you vote. Votes are limited per matchup per connection, and clearing your browser data may make your account unreachable. If you sign in with an email, keep your inbox secure, because whoever can open the sign-in email can vote as you. You can delete your account at any time on the <Link to="/privacy">Privacy page</Link>.</p>

          <h2>No warranty</h2>
          <p>The site is provided free and “as is”, without promises that it will always be available or error-free. To the extent the law allows, the operator is not liable for losses arising from using it. Nothing here limits rights you have by law that cannot be limited.</p>

          <h2>Privacy and contact</h2>
          <p>How we handle data is explained on the <Link to="/privacy">Privacy page</Link>. Questions or takedown requests: <ContactLine /></p>
        </Prose>
      </Section>
    </>
  );
}
