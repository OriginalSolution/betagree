export function sitesAgreeLabel(agreeing?: number | null, sources?: number | null) {
  const agree = Number(agreeing);
  const total = Number(sources);
  if (!Number.isFinite(agree) || !Number.isFinite(total) || total <= 0) return 'Sites agree: —';
  if (agree === total) return `${agree} ${agree === 1 ? 'site agrees' : 'sites agree'}`;
  return `${agree}/${total} sites agree`;
}

export function sitesAgreeShort(agreeing?: number | null, sources?: number | null) {
  const agree = Number(agreeing);
  const total = Number(sources);
  if (!Number.isFinite(agree) || !Number.isFinite(total) || total <= 0) return '—';
  return `${agree}/${total} sites agree`;
}
