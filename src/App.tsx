import { useEffect, useMemo, useState } from 'react';
import { applyPricingEdge, normalizePricingEdgeFeed, type PricingEdgeFeed } from '../scripts/lib/pricing-edge';
import { isSrlMatch } from '../scripts/lib/srl';
import { applyStandingRulesToFeed } from '../scripts/lib/standing-rules';
import type { ConsensusFeed, MarketFilter, MatchCard, TrackRecordFeed } from './types';
import { poolTargets, sampleTargets, targetToLeg, type ShootPool, type ShootTarget } from './lib/targets';
import { addLeg, loadSlip, removeLeg, saveSlip, slipTotals, type SlipLeg } from './slip';
import { feedback, isMuted, setMuted, subscribeMute, unlockAudio } from './lib/feedback';
import { isIosSafari, isStandalone } from './lib/pwa';
import ShootoutView from './shootout/ShootoutView';
import SlipDrawer from './components/SlipDrawer';
import BoardView from './views/BoardView';
import CodesView from './views/CodesView';
import StreaksView from './views/StreaksView';
import SourcesView from './views/SourcesView';
import BetExView from './views/BetExView';
import BetKingView from './views/BetKingView';
import TrackRecordView from './views/TrackRecordView';

type View = 'shootout' | 'board' | 'codes' | 'streaks' | 'betex' | 'betking' | 'track' | 'sources';

const NAV: { id: View; label: string }[] = [
  { id: 'shootout', label: 'Shootout' },
  { id: 'board', label: 'Board' },
  { id: 'codes', label: 'Codes' },
  { id: 'streaks', label: 'Streaks' },
  { id: 'betex', label: 'BetEX' },
  { id: 'betking', label: 'BetKing' },
  { id: 'track', label: 'Track Record' },
  { id: 'sources', label: 'Sources' },
];

export default function App() {
  const [feed, setFeed] = useState<ConsensusFeed | null>(null);
  const [record, setRecord] = useState<TrackRecordFeed | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [edgeFeed, setEdgeFeed] = useState<PricingEdgeFeed | null>(null);
  const [view, setView] = useState<View>('shootout');
  const [pool, setPool] = useState<ShootPool>('safe');
  const [market, setMarket] = useState<MarketFilter>('all');
  const [legs, setLegs] = useState<SlipLeg[]>(() => (typeof localStorage === 'undefined' ? [] : loadSlip()));
  const [lastId, setLastId] = useState<string | null>(null);
  const [slipOpen, setSlipOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [usingSample, setUsingSample] = useState(false);
  const [muted, setMutedState] = useState(() => isMuted());
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosTip, setIosTip] = useState(false);

  useEffect(() => {
    fetch('/data/consensus.json', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data: ConsensusFeed) => {
        if (!Array.isArray(data.matches) || !data.matches.length) throw new Error('Consensus feed is empty');
        setFeed(applyStandingRulesToFeed(data));
        setUsingSample(false);
      })
      .catch((err: Error) => {
        setError(err.message);
        setUsingSample(true);
      })
      .finally(() => setLoading(false));

    fetch('/data/pricing-edge.json', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => setEdgeFeed(normalizePricingEdgeFeed(data)))
      .catch(() => setEdgeFeed(null));

    fetch('/data/track-record.json', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: TrackRecordFeed | null) => setRecord(data && Array.isArray(data.settled) ? data : null))
      .catch(() => setRecord(null));
  }, []);

  useEffect(() => { saveSlip(legs); }, [legs]);
  useEffect(() => {
    const unsubscribe = subscribeMute(setMutedState);
    return () => { unsubscribe(); };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSlipOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('beforeinstallprompt', onPrompt);
    };
  }, []);

  const matches = useMemo(() => (applyPricingEdge(feed?.matches || [], edgeFeed) as MatchCard[]).filter((match) => !isSrlMatch(match)), [feed, edgeFeed]);
  const targets = useMemo(() => {
    if (usingSample || !matches.length) return sampleTargets();
    const live = poolTargets(matches, pool, market);
    return live.length ? live : poolTargets(matches, 'balanced', market);
  }, [matches, pool, market, usingSample]);

  const totals = slipTotals(legs);
  const slipIds = legs.map((row) => row.id);
  const marketFeedId = market === 'all' ? 'full' : `market-${market}`;
  const showInstall = !isStandalone() && (Boolean(installEvent) || isIosSafari());

  function add(leg: SlipLeg) {
    setLegs((current) => addLeg(current, leg));
    setLastId(leg.id);
  }
  function score(target: ShootTarget) { add(targetToLeg(target)); }
  function drop(id: string) {
    setLegs((current) => removeLeg(current, id));
    if (lastId === id) setLastId(null);
  }
  async function copyText(text: string, ok: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(ok);
      feedback('click', 12);
      window.setTimeout(() => setNotice(''), 1800);
    } catch {
      setNotice('Copy failed — select the text manually.');
    }
  }
  async function installApp() {
    if (installEvent) {
      await installEvent.prompt();
      setInstallEvent(null);
      return;
    }
    if (isIosSafari()) setIosTip((value) => !value);
  }

  return (
    <div className={view === 'shootout' ? 'shell shootout-shell' : 'shell'}>
      <div className={view === 'shootout' ? 'app shootout-app' : 'app'}>
        <header>
          <div className="top">
            <span className="logo">betagree</span>
            <div className="header-tools">
              {showInstall && <button className="tool-button" type="button" onClick={installApp}>Install App</button>}
              <button className="tool-button" type="button" onClick={() => setMuted(!muted)} aria-pressed={muted}>
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <button className="slip-button" id="openSlip" type="button" onClick={() => setSlipOpen(true)}>
                <span id="count">{legs.length ? `${legs.length} ${legs.length === 1 ? 'pick' : 'picks'}` : 'No picks yet'}</span>
                <strong id="total">{legs.length ? totals.total.toFixed(2) : '0.00'}</strong>
              </button>
            </div>
          </div>
          {iosTip && <p className="ios-tip">On iPhone, tap Share, then Add to Home Screen.</p>}
          <nav className="nav-pills" aria-label="BetAgree views">
            {NAV.map((row) => (
              <button key={row.id} type="button" className={view === row.id ? 'on' : ''} onClick={() => setView(row.id)}>{row.label}</button>
            ))}
          </nav>
        </header>

        {notice && <div className="notice">{notice}</div>}
        {loading && view !== 'shootout' && <div className="empty">Loading consensus feed…</div>}
        {error && usingSample && view === 'shootout' && <p className="baseline sample-note">Live consensus did not load, so sample picks are on the goal.</p>}
        {error && view !== 'shootout' && view !== 'track' && <div className="error">Consensus feed: {error}</div>}

        {view === 'shootout' && (
          <ShootoutView
            pool={pool}
            market={market}
            targets={targets}
            slipIds={slipIds}
            lastId={lastId}
            bookedFeeds={feed?.bookedFeeds}
            onPool={setPool}
            onMarket={setMarket}
            onScore={score}
            onUndo={() => { if (lastId) drop(lastId); }}
            onCopy={copyText}
          />
        )}
        {view === 'board' && feed && <BoardView feed={feed} matches={matches} slipIds={legs.map((row) => row.matchId)} onAdd={add} onCopy={copyText} />}
        {view === 'codes' && feed && <CodesView feed={feed} onCopy={copyText} />}
        {view === 'streaks' && feed && <StreaksView feed={feed} matches={matches} onAdd={add} onCopy={copyText} />}
        {view === 'betex' && feed && <BetExView feed={feed} matches={matches} edgeFeed={edgeFeed} slipIds={legs.map((row) => row.matchId)} onAdd={add} onCopy={copyText} />}
        {view === 'betking' && feed && <BetKingView feed={feed} matches={matches} slipIds={legs.map((row) => row.matchId)} onAdd={add} onCopy={copyText} />}
        {view === 'track' && <TrackRecordView record={record} />}
        {view === 'sources' && feed && <SourcesView feed={feed} />}

        {view !== 'shootout' && <p className="disclaimer">Predictions are model-consensus analytics for informational purposes. They are not betting advice.</p>}

        <SlipDrawer
          open={slipOpen}
          legs={legs}
          bookedFeeds={feed?.bookedFeeds}
          marketFeedId={marketFeedId}
          onClose={() => setSlipOpen(false)}
          onRemove={drop}
          onCopy={copyText}
        />
      </div>
    </div>
  );
}
