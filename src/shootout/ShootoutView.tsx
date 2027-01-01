import { useEffect, useMemo, useRef, useState } from 'react';
import type { BookedFeed, BookVariantId, MarketFilter, MatchCard } from '../types';
import ConsensusTiers from '../components/ConsensusTiers';
import { MARKET_FILTERS, marketFeedId, marketFeedLabel } from '../lib/markets';
import { resolveBookedFeed, resolveScopedBookedFeed } from '../lib/booking';
import { emptyDayScopeMessage, MIN_USEFUL_DAY_LEGS, type DayScope } from '../lib/dayScope';
import type { ShootPool, ShootTarget } from '../lib/targets';
import MarketBookSheet from '../components/MarketBookSheet';
import { mountShootout, type ShootoutEngine, type ShootoutInfo } from './engine';
import { feedback } from '../lib/feedback';

const POOLS: { id: ShootPool; label: string }[] = [
  { id: 'safe', label: 'Safe' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'value', label: 'Value' },
];

export default function ShootoutView({
  pool,
  market,
  targets,
  slipIds,
  lastId,
  bookedFeeds,
  matches,
  dayScope,
  scopedCount,
  onPool,
  onMarket,
  onScore,
  onUndo,
  onCopy,
}: {
  pool: ShootPool;
  market: MarketFilter;
  targets: ShootTarget[];
  slipIds: string[];
  lastId: string | null;
  bookedFeeds?: Record<string, BookedFeed>;
  matches: MatchCard[];
  dayScope: DayScope;
  scopedCount: number;
  onPool: (pool: ShootPool) => void;
  onMarket: (market: MarketFilter) => void;
  onScore: (target: ShootTarget) => void;
  onUndo: () => void;
  onCopy: (text: string, ok: string) => void;
}) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<ShootoutEngine | null>(null);
  const slipRef = useRef(slipIds);
  const lastRef = useRef(lastId);
  const scoreRef = useRef(onScore);
  slipRef.current = slipIds;
  lastRef.current = lastId;
  scoreRef.current = onScore;
  const [info, setInfo] = useState<ShootoutInfo>({ title: 'Swipe the ball at a pick', text: 'Short swipe for the bottom row, long swipe for the top. Score and it goes on your slip.', canUndo: false });
  const [whyOpen, setWhyOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const selected = useMemo(() => targets.find((row) => row.id === lastId) || null, [targets, lastId]);
  const [bookVariant, setBookVariant] = useState<BookVariantId>(pool);
  const feedId = marketFeedId(market);
  const booked = resolveScopedBookedFeed(bookedFeeds, feedId, dayScope)
    || (dayScope === 'today' ? bookedFeeds?.[feedId] : null);
  const active = resolveBookedFeed(booked, pool);
  const thinScope = targets.length < MIN_USEFUL_DAY_LEGS;
  const marketLabel = marketFeedLabel(market);

  useEffect(() => {
    if (!sceneRef.current || !canvasRef.current) return;
    const engine = mountShootout({
      scene: sceneRef.current,
      canvas: canvasRef.current,
      onScore: (target) => { feedback('goal', [20, 40, 30]); scoreRef.current(target); },
      onInfo: setInfo,
      getSlipIds: () => slipRef.current,
      getLastId: () => lastRef.current,
      onKick: () => feedback('kick', 18),
      onSkip: () => feedback('skip', 10),
    });
    engineRef.current = engine;
    engine.setPool(targets);
    return () => { engine.destroy(); engineRef.current = null; };
    // Mount once; pool updates go through the next effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { engineRef.current?.setPool(targets); }, [targets, pool, market]);
  useEffect(() => { engineRef.current?.setSlipIds(slipIds); }, [slipIds, lastId]);
  useEffect(() => { setBookVariant(pool); }, [pool, market]);
  useEffect(() => { setWhyOpen(false); }, [lastId, pool, market]);
  useEffect(() => {
    if (!bookOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setBookOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [bookOpen]);

  return (
    <div className="shootout">
      <div className="pool-tabs" role="tablist" aria-label="Shootout pool">
        {POOLS.map((row) => (
          <button key={row.id} type="button" role="tab" aria-pressed={pool === row.id} onClick={() => onPool(row.id)}>{row.label}</button>
        ))}
      </div>
      <div className="market-row">
        <label className="market-pill">
          <span>Market</span>
          <select value={market} onChange={(event) => onMarket(event.target.value as MarketFilter)} aria-label="Filter shootout market">
            {MARKET_FILTERS.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
          </select>
        </label>
        <button
          className="book-market-pill"
          type="button"
          onClick={() => { setBookVariant(pool); setBookOpen(true); }}
        >
          Book {marketLabel}{active?.code ? ` · ${active.code}` : ''}
        </button>
      </div>
      {thinScope && (
        <div className="empty shoot-empty">{emptyDayScopeMessage(dayScope, targets.length || scopedCount)}</div>
      )}
      <div className="scene" id="scene" ref={sceneRef}>
        <canvas id="canvas" ref={canvasRef} aria-hidden="true" />
      </div>
      <section className="info" aria-live="polite">
        <div>
          <h1>{info.title}</h1>
          <p>{info.text}</p>
          {selected?.sitesAgree && <p className="sites-agree shoot">{selected.sitesAgree}</p>}
          {selected?.oddsException?.isException && (
            <div className="why-odds shoot">
              <span className="badge exception">&gt;1.42 Exception</span>
              <ul className="why-odds-drawer shoot">
                {selected.oddsException.reasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            </div>
          )}
          {selected?.investigationHeadline && (
            <button className="why-odds-toggle shoot" type="button" onClick={() => setWhyOpen((value) => !value)}>
              {selected.investigationHeadline}
            </button>
          )}
          {whyOpen && !!selected?.investigationReasons.length && (
            <ul className="why-odds-drawer shoot">
              {selected.investigationReasons.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
          )}
        </div>
        <button className="undo" type="button" hidden={!info.canUndo} onClick={onUndo}>Undo</button>
      </section>
      <MarketBookSheet
        open={bookOpen}
        title={marketLabel}
        feed={booked}
        dayScope={dayScope}
        eligibleCount={targets.length}
        variant={bookVariant}
        onVariant={setBookVariant}
        onClose={() => setBookOpen(false)}
        onCopy={onCopy}
      />
      <ConsensusTiers matches={matches} bookedFeeds={bookedFeeds} dayScope={dayScope} onCopy={onCopy} />
    </div>
  );
}
