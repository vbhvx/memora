export interface HelpArticle {
  id: string;
  title: string;
  body: string;
  tags: string[];
}

export const HELP_ARTICLES: HelpArticle[] = [
  { id: 'capture', title: 'Capture a note quickly', body: 'Use Quick Capture (Cmd/Ctrl+Shift+N) or New Note. Notes autosave as you type, and if the same note changes elsewhere Memora shows a conflict instead of overwriting it.', tags: ['notes', 'autosave', 'conflict'] },
  { id: 'ai-actions', title: 'Turn a note into tasks with AI', body: 'Open a note and run Extract actions. Memora suggests tasks; nothing becomes a task until you review the suggestions and approve the ones you want.', tags: ['ai', 'tasks', 'approval'] },
  { id: 'summaries', title: 'Summaries and titles', body: 'Summaries and title suggestions run only when you ask. Turn them off under Settings if you do not want them offered.', tags: ['ai', 'summary'] },
  { id: 'sharing', title: 'Share a note with a link', body: 'Open Share on a note to create a link with view, comment or edit permission and an optional expiry. Revoke a link at any time. Plans limit how many links can be active.', tags: ['sharing', 'link'] },
  { id: 'revisions', title: 'Restore an earlier version', body: 'Every save keeps a revision. Open History on a note to compare and roll back.', tags: ['revisions', 'history'] },
  { id: 'verify', title: 'Verify your email', body: 'Open the link we send after signup. A verified email is needed to create API keys and to use emailed sign-in codes. You can resend the link from the banner.', tags: ['account', 'email'] },
  { id: '2fa', title: 'Two-factor authentication', body: 'Turn it on in Security with an authenticator app or emailed codes. Save the recovery codes: each works once if you lose your device.', tags: ['security', '2fa'] },
  { id: 'reset', title: 'Reset a forgotten password', body: 'Use Forgot password on the login page. The link lasts one hour and signing in again is required on every device afterwards.', tags: ['password', 'account'] },
  { id: 'api-keys', title: 'Use the API with a key', body: 'Create a key in Security and send it as Authorization: Bearer <key>. Keys stop working if revoked or if the account is deactivated.', tags: ['api', 'security'] },
  { id: 'billing', title: 'Plans and billing (simulated)', body: 'Free, Plus and Pro differ only by usage limits. Billing in this build is simulated: no card is charged and invoices are records only.', tags: ['billing', 'plans'] },
  { id: 'lifecycle', title: 'Deactivate or delete your account', body: 'Both need your password. Deactivation signs you out everywhere and keeps your data; log in to reactivate. Deletion removes everything permanently.', tags: ['account', 'delete'] },
];

export function searchArticles(query: string): HelpArticle[] {
  const q = query.trim().toLowerCase();
  if (!q) return HELP_ARTICLES;
  const words = q.split(/\s+/);
  return HELP_ARTICLES.filter((a) => {
    const hay = `${a.title} ${a.body} ${a.tags.join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
