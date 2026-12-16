/**
 * Subscription plans shown on /pricing. PROPOSED LAUNCH PRICES — they must be served by the backend/admin
 * (this file is only the typed fallback so the UI is configurable in ONE place instead of hard-coded everywhere).
 * No plan below unlocks anything by itself: premium access is only granted by the backend subscription check.
 */
export interface PlanConfig {
  id: 'free' | 'starter' | 'pro';
  name: string;
  tagline: string;
  monthlyInr: number; // price excl. GST
  yearlyInr: number; // price excl. GST
  recommended?: boolean;
  cta: string;
  features: string[];
}

export const GST_RATE = 0.18;

export const PLANS: PlanConfig[] = [
  { id: 'free', name: 'Free', tagline: 'Start playing today', monthlyInr: 0, yearlyInr: 0, cta: 'Play Free',
    features: ['Access to available free games', 'Basic gameplay', 'Limited missions', 'Basic profile', 'Standard progress tracking'] },
  { id: 'starter', name: 'Starter', tagline: 'More missions, more rewards', monthlyInr: 99, yearlyInr: 999, cta: 'Get Starter',
    features: ['Premium missions included in the plan', 'Additional gameplay content', 'Advanced progress tracking', 'Exclusive player badges', 'Starter rewards'] },
  { id: 'pro', name: 'Pro', tagline: 'The complete PlayZone experience', monthlyInr: 199, yearlyInr: 1999, recommended: true, cta: 'Get Pro',
    features: ['All Starter benefits', 'All premium missions included in the plan', 'Exclusive rewards', 'Advanced achievements', 'Priority access to new content', 'Premium profile badge'] },
];

export const inr = (n: number): string => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })}`;
export const withGst = (n: number) => ({ base: n, gst: Math.round(n * GST_RATE * 100) / 100, total: Math.round(n * (1 + GST_RATE) * 100) / 100 });
