import { notFound } from 'next/navigation';
import { desc } from 'drizzle-orm';
import { db } from '@/db/client';
import { devEmails } from '@/db/schema';

export const dynamic = 'force-dynamic';

/** Development outbox: nothing is ever sent, so this is where verification and reset links can be read. */
export default async function DevMailPage() {
  if (process.env.NODE_ENV === 'production' && process.env.MAIL_DEV_OUTBOX !== '1') notFound();
  const mails = await db.select().from(devEmails).orderBy(desc(devEmails.createdAt)).limit(30);
  return (
    <div className="mx-auto max-w-3xl p-6 space-y-4">
      <h1 className="text-xl font-bold">Development mail outbox</h1>
      <p className="text-xs text-neutral-500">No provider is configured. Messages are only stored here.</p>
      {mails.length === 0 && <p className="text-sm text-neutral-500">Nothing yet.</p>}
      {mails.map((m) => (
        <div key={m.id} className="rounded-xl border border-neutral-200 bg-white p-4 text-sm space-y-1">
          <div className="text-xs text-neutral-400">{m.createdAt.toISOString()} to {m.toEmail}</div>
          <div className="font-semibold">{m.subject}</div>
          <pre className="whitespace-pre-wrap text-xs text-neutral-600">{m.body}</pre>
          {m.link && <a className="text-xs underline" href={m.link}>{m.link}</a>}
        </div>
      ))}
    </div>
  );
}
