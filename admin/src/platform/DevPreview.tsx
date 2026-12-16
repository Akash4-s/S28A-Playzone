import { navigate } from '../shared/router';
import { Icon } from '../shared/icons';
import type { GameDef } from './registry';

/** Placeholder for a game that is still in development; reachable only from the localhost domain. */
export function DevPreview({ game }: { game: GameDef }) {
  return (
    <div className="mm-root rv-center-screen">
      <div className="mm-bg-img" aria-hidden="true" />
      <div className="mm-bg-scrim" aria-hidden="true" />
      <div className="rv-card">
        <img src="/images/s28a-logo.png" alt="S28A PlayZone" style={{ height: 90, width: "auto" }} />
        <h2>{game.name}</h2>
        <p>This game is still in development. You are seeing a developer preview because the app is running on <code>localhost</code>.</p>
        <div className="rv-actions">
          <button type="button" className="mm-cta-btn" onClick={() => navigate('/')}><Icon name="gamepad" size={16} /><span>Back to S28A PlayZone</span></button>
        </div>
      </div>
    </div>
  );
}
