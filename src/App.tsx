import { useEffect, useMemo, useState } from 'react';
import { applyPricingEdge, normalizePricingEdgeFeed, type PricingEdgeFeed } from '../scripts/lib/pricing-edge';
import { isSrlMatch } from '../scripts/lib/srl';
import { applyStandingRulesToFeed } from '../scripts/lib/standing-rules';
import type { ConsensusFeed, MarketFilter, MatchCard, TrackRecordFeed } from './types';
import { fetchJson, loadConsensusExtras, loadConsensusFeed, loadFullConsensusFeed, loadTrackRecord, mergeConsensusExtras } from './lib/feed';
import { poolTargets, sampleTargets, targetToLeg, type ShootPool, type ShootTarget } from './lib/targets';
import { addLeg, loadSlip, removeLeg, saveSlip, slipTotals, type SlipLeg } from './slip';
import { feedback, isMuted, setMuted, subscribeMute, unlockAudio } from './lib/feedback';
import { isIosSafari, isStandalone } from './lib/pwa';
import ShootoutView from './shootout/ShootoutView';
import SlipDrawer from './components/SlipDrawer';
import AutomationStatus from './components/AutomationStatus';
import BoardView from './views/BoardView';
import CodesView from './views/CodesView';
import StreaksView from './views/StreaksView';
import SourcesView from './views/SourcesView';
import BetExView from './views/BetExView';
import BetKingView from './views/BetKingView';
import BetMinesView from './views/BetMinesView';
import TrackRecordView from './views/TrackRecordView';
import DayScopeBar from './components/DayScopeBar';
import {
  dayScopeCounts,
  filterByDayScope,
  loadDayScope,
  persistDayScope,
  type DayScope,
} from './lib/dayScope';

type View = 'shootout' | 'board' | 'codes' | 'streaks' | 'betex' | 'betking' | 'betmines' | 'track' | 'sources';

const NAV: { id: View; label: string }[] = [
  { id: 'shootout', label: 'Shootout' },
  { id: 'board', label: 'Board' },
  { id: 'codes', label: 'Codes' },
  { id: 'streaks', label: 'Streaks' },
  { id: 'betex', label: 'BetEX' },
  { id: 'betking', label: 'BetKing' },
  { id: 'betmines', label: 'BetMines' },
  { id: 'track', label: 'Track Record' },
  { id: 'sources', label: 'Sources' },
];

export default function App() {
  const [feed, setFeed] = useState<ConsensusFeed | null>(null);
  const [record, setRecord] = useState<TrackRecordFeed | null>(null);
  const [error, setError] = useState('');
  const [recordError, setRecordError] = useState('');
  const [loading, setLoading] = useState(true);
  const [recordLoading, setRecordLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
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
  const [dayScope, setDayScope] = useState<DayScope>(() => loadDayScope());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    loadConsensusFeed()
      .then((data) => {
        if (cancelled) return;
        const bootFeed = applyStandingRulesToFeed(data);
        setFeed(bootFeed);
        setUsingSample(false);
        setLoading(false);

        const extrasPromise = loadConsensusExtras().then((extras) => {
          if (cancelled) return extras;
          setFeed((current) => current ? applyStandingRulesToFeed(mergeConsensusExtras(current, extras)) : current);
          return extras;
        }).catch(() => null);

        const hydrateFull = data.boot
          ? loadFullConsensusFeed().catch(() => null)
          : Promise.resolve(data);

        return Promise.all([hydrateFull, extrasPromise]).then(([full, extras]) => {
          if (cancelled || !full) return;
          const hydrated = extras ? mergeConsensusExtras(full, extras) : full;
          setFeed(applyStandingRulesToFeed(hydrated));
        });
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message || 'Consensus feed failed to load');
        setUsingSample(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    fetchJson('/data/pricing-edge.json')
      .then((data: unknown) => { if (!cancelled) setEdgeFeed(normalizePricingEdgeFeed(data)); })
      .catch(() => { if (!cancelled) setEdgeFeed(null); });

    return () => { cancelled = true; };
  }, [reloadKey]);

  useEffect(() => {
    if (view !== 'track' || record) return;
    let cancelled = false;
    setRecordLoading(true);
    setRecordError('');
    loadTrackRecord()
      .then((data) => { if (!cancelled) setRecord(data); })
      .catch((err: Error) => { if (!cancelled) setRecordError(err.message || 'Track Record failed to load'); })
      .finally(() => { if (!cancelled) setRecordLoading(false); });
    return () => { cancelled = true; };
  }, [view, record, reloadKey]);

  useEffect(() => { saveSlip(legs); }, [legs]);
  useEffect(() => { persistDayScope(dayScope); }, [dayScope]);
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
  const scopedMatches = useMemo(() => filterByDayScope(matches, dayScope), [matches, dayScope]);
  const scopeCounts = useMemo(() => dayScopeCounts(matches), [matches]);
  const targets = useMemo(() => {
    if (usingSample || !matches.length) return sampleTargets();
    const live = poolTargets(scopedMatches, pool, market);
    return live.length ? live : poolTargets(scopedMatches, 'balanced', market);
  }, [matches, scopedMatches, pool, market, usingSample]);

  function changeDayScope(next: DayScope) {
    setDayScope(next);
    persistDayScope(next);
  }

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
          {view !== 'track' && view !== 'sources' && (
            <DayScopeBar scope={dayScope} counts={scopeCounts} onScope={changeDayScope} compact={view === 'shootout'} />
          )}
          {feed && view !== 'shootout' && view !== 'codes' && <AutomationStatus feed={feed} />}
        </header>

        {notice && <div className="notice">{notice}</div>}
        {loading && <div className="empty">Loading consensus feed…</div>}
        {error && (
          <div className="error">
            Consensus feed: {error}
            <div>
              <button className="chip retry-button" type="button" onClick={() => { setFeed(null); setRecord(null); setReloadKey((value) => value + 1); }}>Retry live feed</button>
            </div>
            {usingSample && view === 'shootout' && <p className="baseline sample-note">Live consensus did not load, so sample picks are on the goal.</p>}
          </div>
        )}

        {view === 'shootout' && (
          <ShootoutView
            pool={pool}
            market={market}
            targets={targets}
            slipIds={slipIds}
            lastId={lastId}
            bookedFeeds={feed?.bookedFeeds}
            matches={scopedMatches}
            dayScope={dayScope}
            scopedCount={scopedMatches.length}
            onPool={setPool}
            onMarket={setMarket}
            onScore={score}
            onUndo={() => { if (lastId) drop(lastId); }}
            onCopy={copyText}
          />
        )}
        {view === 'board' && feed && <BoardView feed={feed} matches={matches} dayScope={dayScope} onDayScope={changeDayScope} slipIds={legs.map((row) => row.matchId)} onAdd={add} onCopy={copyText} />}
        {view === 'codes' && feed && <CodesView feed={feed} dayScope={dayScope} onCopy={copyText} />}
        {view === 'streaks' && feed && <StreaksView feed={feed} matches={matches} dayScope={dayScope} onDayScope={changeDayScope} onAdd={add} onCopy={copyText} />}
        {view === 'betex' && feed && <BetExView feed={feed} matches={scopedMatches} dayScope={dayScope} edgeFeed={edgeFeed} slipIds={legs.map((row) => row.matchId)} onAdd={add} onCopy={copyText} />}
        {view === 'betking' && feed && <BetKingView feed={feed} matches={scopedMatches} dayScope={dayScope} slipIds={legs.map((row) => row.matchId)} onAdd={add} onCopy={copyText} />}
        {view === 'betmines' && feed && <BetMinesView feed={feed} matches={scopedMatches} slipIds={legs.map((row) => row.matchId)} onAdd={add} onCopy={copyText} />}
        {view === 'track' && <TrackRecordView record={record} loading={recordLoading} error={recordError} onRetry={() => { setRecord(null); setRecordError(''); setReloadKey((value) => value + 1); }} />}
        {view === 'sources' && feed && <SourcesView feed={feed} />}

        {view !== 'shootout' && <p className="disclaimer">Predictions are model-consensus analytics for informational purposes. They are not betting advice.</p>}

        <SlipDrawer
          open={slipOpen}
          legs={legs}
          bookedFeeds={feed?.bookedFeeds}
          marketFeedId={marketFeedId}
          dayScope={dayScope}
          onClose={() => setSlipOpen(false)}
          onRemove={drop}
          onCopy={copyText}
        />
      </div>
    </div>
  );
}
