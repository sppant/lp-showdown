import type { ReactNode } from 'react';
import { CONTACT_EMAIL, ISSUES_URL } from '@/lib/legal';

export function Prose({ children }: { children: ReactNode }) {
  return <div className="max-w-3xl space-y-4 text-bone-dim [&_a]:text-white [&_a]:underline [&_h2]:display [&_h2]:mt-10 [&_h2]:text-3xl [&_h2]:text-bone [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-white">{children}</div>;
}

export function ContactLine() {
  return (
    <>
      Open an issue at <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">{ISSUES_URL.replace('https://', '')}</a>
      {CONTACT_EMAIL && <> or write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></>}.
    </>
  );
}
