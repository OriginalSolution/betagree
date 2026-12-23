export const TIME_ZONE = 'Africa/Accra';

export function clock(value?: string | null) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE });
}

export function kickoffLabel(value?: string | null) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: TIME_ZONE });
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', timeZone: TIME_ZONE });
  const month = d.toLocaleDateString('en-GB', { month: 'short', timeZone: TIME_ZONE });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TIME_ZONE });
  return `${weekday} ${day} ${month} · ${time} GMT`;
}

export function percent(n: number) {
  return Math.round(n) + '%';
}

export function pct(value?: number | null) {
  return value == null ? '—' : `${Math.round(value * 100)}%`;
}

export function formatEdge(value?: number | null) {
  return value == null ? '—' : `${value > 0 ? '+' : ''}${Math.round(value * 1000) / 10}%`;
}

export function pctRate(value?: number | null) {
  return value == null ? '—' : `${Math.round(value * 100)}%`;
}

export function localDay(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function shortName(name: string, max = 12) {
  const text = String(name || '').trim();
  if (text.length <= max) return text;
  const first = text.split(/\s+/)[0];
  return first.length <= max ? first : text.slice(0, max - 1) + '…';
}

export function hashColour(seed: string) {
  const palette = ['#C8102E', '#1D3F9C', '#0B7A3E', '#E05A1E', '#5B2A8C', '#20242A', '#0B78D0', '#B01235', '#F2A000'];
  let n = 0;
  for (let i = 0; i < seed.length; i++) n = (n * 31 + seed.charCodeAt(i)) >>> 0;
  return palette[n % palette.length];
}
