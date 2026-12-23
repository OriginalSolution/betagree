const SRL_TOKEN = /\bsrl\b/i;
const SIMULATED_REALITY = /simulated\s+reality/i;

export function isSrlText(value) {
  const text = String(value || '');
  return SRL_TOKEN.test(text) || SIMULATED_REALITY.test(text);
}

export function isSrlMatch(match) {
  if (!match) return false;
  if (typeof match === 'string') return isSrlText(match);
  const fields = [
    match.league,
    match.tournament,
    match.tournamentName,
    match.category,
    match.categoryName,
    match.competition,
    match.home,
    match.away,
    match.homeTeam,
    match.awayTeam,
    match.homeTeamName,
    match.awayTeamName,
    match.match,
    match.ItemName,
    match.TournamentName,
    match.sport?.category?.name,
    match.sport?.category?.tournament?.name,
    match.sport?.tournament?.name,
  ];
  return fields.some(isSrlText);
}

export function rejectSrlMatches(matches) {
  return (matches || []).filter((match) => !isSrlMatch(match));
}

export function rejectSrlLegs(legs) {
  return (legs || []).filter((leg) => !isSrlMatch(leg));
}
