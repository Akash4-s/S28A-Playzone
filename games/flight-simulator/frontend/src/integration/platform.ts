/**
 * Integration points with the S28A PlayZone platform. In standalone mode everything here is configuration only.
 * To connect later: set VITE_PLATFORM_URL (back-link), run the backend with FLIGHT_AUTH_MODE=platform and PLATFORM_API_URL
 * for rewards/leaderboard sync. Nothing else in the simulator needs to change.
 */
export const platform = {
  /** Identity used when the backend runs in dev-auth mode. */
  devUserId: (import.meta.env.VITE_DEV_USER_ID as string | undefined) || 'pilot-dev',
  /** Where the "back to PlayZone" button goes; empty = hidden (standalone). */
  platformUrl: (import.meta.env.VITE_PLATFORM_URL as string | undefined) || '',
  /** Flight API base (full URL in production). */
  apiBase: (import.meta.env.VITE_FLIGHT_API_BASE as string | undefined) || '/api/v1/flight',
};
