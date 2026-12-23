import type { SlipLeg } from '../../src/slip';

export const DEFAULT_SPORTYBET_SHARE_URL: string;
export const BOOKING_TIMEOUT_MS: number;
export const MAX_CUSTOM_SLIP_LEGS: number;
export const BOOKING_WAKE_MESSAGE: string;

export type SportyShareSelection = {
  eventId: string;
  marketId: string;
  specifier: string | null;
  outcomeId: string;
};

export function sportyShareUrl(code: string): string;
export function resolveBookingProxyUrl(explicit?: string | null): string;
export function bookingEndpoint(proxyUrl?: string): string;
export function customSlipSelections(legs: SlipLeg[]): SportyShareSelection[];
export function parseSharePayload(payload: unknown): { code: string; loadUrl: string } | null;
export function bookingFailureMessage(error: unknown): string;
export function bookSportyBet(legs: SlipLeg[]): Promise<{ code: string; loadUrl: string }>;
