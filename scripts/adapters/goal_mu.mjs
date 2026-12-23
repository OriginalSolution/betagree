import { pullGoalMu } from '../lib/wave6.mjs';

export const meta = {
  "id": "goal_mu",
  "name": "Goal.mu daily tips",
  "category": "editorial",
  "weight": 0.8,
  "sisterGroup": "goalmu_correctscore"
};
export async function pull() {
  const fixtures = await pullGoalMu();
  return { source: meta.id, fixtures };
}
