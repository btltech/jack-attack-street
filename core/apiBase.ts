// core/apiBase.ts - Where the Worker lives. Kept on its own so the home page can use it without loading React.
const DEFAULT_API_BASE = 'https://jack-attack-rooms.btltech.workers.dev';
export const ROOMS_API_BASE: string =
  (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_ROOMS_API_URL) ||
  DEFAULT_API_BASE;
