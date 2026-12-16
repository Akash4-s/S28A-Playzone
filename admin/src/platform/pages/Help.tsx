import { PlayZoneShell, useCareer } from '../PlayZoneShell';

const FAQ: Array<[string, string]> = [
  ['How do I start a game?', 'Pick a game on the PlayZone home screen and press Play Game. Games marked Coming Soon cannot be launched yet.'],
  ['How do missions unlock?', 'Mission 1 is open. Completing a mission (reaching the destination with the minimum score) unlocks the next one. Replaying a mission earns reduced points.'],
  ['My journey was interrupted — what now?', 'Reopen the Train Simulator: a "Journey Interrupted" screen lets you resume from your last saved position.'],
  ['Which payments are supported?', 'Plans are priced in ₹. Online payment through UPI, cards and net banking is planned via Razorpay and is not live yet.'],
];

export function HelpPage() {
  const { career } = useCareer();
  return (
    <PlayZoneShell career={career} title="Help & Support" subtitle="Answers to common questions">
      <div className="pz-page"><section className="pz-panel pz-faq"><h2>FAQ</h2>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
        <p className="pz-note">A support contact / ticketing channel has not been configured yet.</p></div>
    </PlayZoneShell>
  );
}
