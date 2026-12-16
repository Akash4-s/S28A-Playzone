import { useState } from 'react';
import { Icon } from '../../shared/icons';
import { navigate } from '../../shared/router';
import { PlayZoneShell, useCareer } from '../PlayZoneShell';
import { GST_RATE, inr, PLANS, withGst, type PlanConfig } from '../pricing.config';

export function PricingPage() {
  const { career } = useCareer();
  const [yearly, setYearly] = useState(false);
  const [picked, setPicked] = useState<PlanConfig | null>(null);

  const price = (p: PlanConfig) => (yearly ? p.yearlyInr : p.monthlyInr);
  const saving = (p: PlanConfig) => Math.max(0, p.monthlyInr * 12 - p.yearlyInr);

  return (
    <PlayZoneShell career={career} title="Pricing" subtitle="Simple plans in ₹ — pay securely with UPI, cards or net banking">
      <div className="pz-page">
        <div className="pz-bill" role="tablist" aria-label="Billing period">
          <button type="button" className={!yearly ? 'on' : ''} onClick={() => setYearly(false)}>Monthly</button>
          <button type="button" className={yearly ? 'on' : ''} onClick={() => setYearly(true)}>Yearly<em>Save up to {inr(Math.max(...PLANS.map(saving)))}</em></button>
        </div>
        <div className="pz-plans">
          {PLANS.map((p) => {
            const t = withGst(price(p));
            return (
              <article key={p.id} className={`pz-plan ${p.recommended ? 'rec' : ''}`}>
                {p.recommended && <span className="rb">RECOMMENDED</span>}
                <h3>{p.name}</h3><div className="tg">{p.tagline}</div>
                <div className="pz-price">{inr(price(p))}<small> / {p.id === 'free' ? 'forever' : yearly ? 'year' : 'month'}</small></div>
                {p.id !== 'free' && (
                  <div className="pz-tax">
                    {yearly && <>Equivalent to <b>{inr(Math.round((p.yearlyInr / 12) * 100) / 100)}</b>/month · you save <b>{inr(saving(p))}</b><br /></>}
                    GST ({Math.round(GST_RATE * 100)}%): {inr(t.gst)}<br />Final payable: <b>{inr(t.total)}</b> · renews {yearly ? 'yearly' : 'monthly'}, cancel anytime
                  </div>
                )}
                <ul>{p.features.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
                <button type="button" className={`pz-btn ${p.recommended ? '' : 'ghost'}`} onClick={() => (p.id === 'free' ? navigate('/') : setPicked(p))}>{p.cta}</button>
              </article>
            );
          })}
        </div>
        <p className="pz-note">Launch prices shown here are proposed and are configured in <code>pricing.config.ts</code>; the live values must come from the backend/admin. Paid features are unlocked only by a backend-verified subscription — never by this page.</p>
      </div>
      {picked && (
        <div className="pz-modal" role="dialog" aria-modal="true" aria-label="Payment">
          <section className="pz-panel">
            <h2>{picked.name} — {yearly ? 'Yearly' : 'Monthly'}</h2>
            <p>Total payable incl. GST: <b>{inr(withGst(price(picked)).total)}</b></p>
            <p className="pz-note">Online payment (Razorpay: UPI, cards, net banking, wallets) is not connected yet. It needs a backend that creates the order, verifies the payment signature and activates the subscription. No payment has been taken and nothing was activated.</p>
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}><button type="button" className="pz-btn ghost" onClick={() => setPicked(null)}>Close</button></div>
          </section>
        </div>
      )}
    </PlayZoneShell>
  );
}
