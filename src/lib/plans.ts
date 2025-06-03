export type PlanKey = 'free' | 'plus' | 'pro';
export type LimitKey = 'notes' | 'aiRuns' | 'shares' | 'apiKeys';

export interface Plan {
  key: PlanKey;
  name: string;
  priceCents: number;
  blurb: string;
  /** null means unlimited. `aiRuns` is per calendar month; the rest count what exists now. */
  limits: Record<LimitKey, number | null>;
  features: string[];
}

export const PLANS: Record<PlanKey, Plan> = {
  free: {
    key: 'free',
    name: 'Free',
    priceCents: 0,
    blurb: 'Capture and organise your own notes.',
    limits: { notes: 100, aiRuns: 30, shares: 10, apiKeys: 1 },
    features: ['100 notes', '30 AI runs a month', '10 active share links', '1 API key'],
  },
  plus: {
    key: 'plus',
    name: 'Plus',
    priceCents: 600,
    blurb: 'For heavy note-takers who lean on AI actions.',
    limits: { notes: 1000, aiRuns: 300, shares: 50, apiKeys: 5 },
    features: ['1,000 notes', '300 AI runs a month', '50 active share links', '5 API keys'],
  },
  pro: {
    key: 'pro',
    name: 'Pro',
    priceCents: 1500,
    blurb: 'No note or AI limits, plus automation through the API.',
    limits: { notes: null, aiRuns: null, shares: null, apiKeys: 25 },
    features: ['Unlimited notes', 'Unlimited AI runs', 'Unlimited share links', '25 API keys', 'Priority support'],
  },
};

export const PLAN_ORDER: PlanKey[] = ['free', 'plus', 'pro'];

export function isPlanKey(v: unknown): v is PlanKey {
  return typeof v === 'string' && v in PLANS;
}

export const planOf = (key: string): Plan => (isPlanKey(key) ? PLANS[key] : PLANS.free);

export const LIMIT_LABEL: Record<LimitKey, string> = {
  notes: 'notes',
  aiRuns: 'AI runs this month',
  shares: 'active share links',
  apiKeys: 'API keys',
};

/** Pure check used by the services and the unit tests. */
export function withinLimit(plan: PlanKey, key: LimitKey, current: number): boolean {
  const max = PLANS[plan].limits[key];
  return max === null || current < max;
}

export const formatPrice = (cents: number) =>
  cents === 0 ? '$0' : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
