/** Only same-site relative paths are accepted for ?next= (blocks open redirects). */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  if (/^\/(login|register|forgot-password|reset-password|verify-otp)(\/|\?|$)/.test(next)) return fallback;
  return next;
}
