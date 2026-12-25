import type { ConsensusFeed } from '../types';
import { automationStatus } from '../lib/automation';
import { gmtStamp, relativeTime } from '../lib/format';

export default function AutomationStatus({ feed }: { feed?: ConsensusFeed | null }) {
  if (!feed) return null;
  const status = automationStatus(feed);
  const when = status.bookedAt
    ? `${relativeTime(status.bookedAt)} · ${gmtStamp(status.bookedAt)}`
    : 'waiting for the next autonomous run';
  return (
    <p className="auto-status" role="status">
      Auto-booked {when} · {status.liveCodes} live SportyBet {status.liveCodes === 1 ? 'code' : 'codes'}
    </p>
  );
}
