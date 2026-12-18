export const REPO_URL = 'https://github.com/sppant/lp-showdown';
export const ISSUES_URL = `${REPO_URL}/issues`;
/** Optional public contact address; set the VITE_CONTACT_EMAIL repository variable to show it. */
export const CONTACT_EMAIL: string | undefined = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() || undefined;
export const LEGAL_UPDATED = '19 December 2026';
