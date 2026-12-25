import type { ShootTarget } from '../lib/targets';

export type ShootoutInfo = {
  title: string;
  text: string;
  canUndo: boolean;
};

export type ShootoutEngine = {
  setPool: (list: ShootTarget[]) => void;
  setSlipIds: (ids: string[]) => void;
  shootSlot: (index: number) => void;
  destroy: () => void;
};

type Options = {
  scene: HTMLElement;
  canvas: HTMLCanvasElement;
  onScore: (target: ShootTarget) => void;
  onInfo: (info: ShootoutInfo) => void;
  getSlipIds: () => string[];
  getLastId: () => string | null;
  onKick?: () => void;
  onSkip?: () => void;
};

const SPARE = ['#C8102E', '#1D3F9C', '#0B7A3E', '#E05A1E', '#5B2A8C', '#20242A', '#0B78D0'];

export function mountShootout(opts: Options): ShootoutEngine {
  const { scene, canvas } = opts;
  const c = canvas.getContext('2d')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const rnd = Math.random;

  let matches: ShootTarget[] = [];
  let byId: Record<string, ShootTarget> = {};
  let ranked: ShootTarget[] = [];
  let slots: Array<string | null> = [];
  let message: string | null = null;
  let destroyed = false;
  let raf = 0;

  const targets = [0, 1, 2, 3, 4].map((i) => {
    const b = document.createElement('button');
    b.className = 'target';
    b.type = 'button';
    let tap: { x: number; y: number } | null = null;
    b.addEventListener('pointerdown', (e) => { e.stopPropagation(); tap = { x: e.clientX, y: e.clientY }; });
    b.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      if (!tap) return;
      const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
      tap = null;
      if (moved < 14) shoot(i);
    });
    b.addEventListener('click', (e) => { if (e.detail === 0) shoot(i); });
    scene.appendChild(b);
    return b;
  });

  const unit = (v: number[]) => { const l = Math.hypot(...v) || 1; return v.map((n) => n / l); };
  const blend = (a: number[], b: number[], k: number) => a.map((n, i) => n + (b[i] - n) * k);
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  const PANELS = (() => {
    const p = (1 + Math.sqrt(5)) / 2, V: number[][] = [], out: { n: number[]; black: boolean; points: number[][] }[] = [];
    [-1, 1].forEach((a) => [-p, p].forEach((b) => V.push([0, a, b], [a, b, 0], [b, 0, a])));
    const near = (i: number, j: number) => i !== j && Math.abs(Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1], V[i][2] - V[j][2]) - 2) < 0.01;
    const corner = (i: number, j: number) => unit(blend(V[i], V[j], 1 / 3));
    const curve = (q: number[][]) => q.flatMap((a, i) => [0, 1, 2, 3].map((s) => unit(blend(a, q[(i + 1) % q.length], s / 4))));
    V.forEach((v, i) => {
      const n = unit(v), u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(n, u), angle = (a: number[]) => Math.atan2(dot(a, w), dot(a, u));
      const corners = V.map((_, j) => j).filter((j) => near(i, j)).map((j) => corner(i, j)).sort((a, b) => angle(a) - angle(b));
      out.push({ n, black: true, points: curve(corners) });
    });
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (near(i, j) && near(j, k) && near(i, k))
      out.push({ n: unit([0, 1, 2].map((x) => V[i][x] + V[j][x] + V[k][x])), black: false, points: curve([corner(i, j), corner(j, i), corner(j, k), corner(k, j), corner(k, i), corner(i, k)]) });
    return out;
  })();

  const spin = {
    m: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    apply(p: number[]) { const m = this.m; return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]]; },
    turn(axis: number[], a: number) {
      const [x, y, z] = unit(axis), cs = Math.cos(a), s = Math.sin(a), k = 1 - cs, m = this.m, o: number[] = [];
      const r = [cs + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, cs + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, cs + z * z * k];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j]);
      this.m = o;
    },
  };
  spin.turn([1, 0.4, 0], 0.6);

  function drawBall(x: number, y: number, r: number) {
    c.save();
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = '#FFFFFF'; c.fill(); c.clip();
    c.strokeStyle = '#8A949E'; c.lineWidth = Math.max(0.6, r * 0.045);
    PANELS.forEach((f) => {
      if (spin.apply(f.n)[2] < -0.35) return;
      c.beginPath();
      f.points.forEach((q) => { let p = spin.apply(q); if (p[2] < 0) { const l = Math.hypot(p[0], p[1]) || 1; p = [p[0] / l, p[1] / l]; } c.lineTo(x + p[0] * r, y + p[1] * r); });
      c.closePath();
      if (f.black) { c.fillStyle = '#14181D'; c.fill(); } else c.stroke();
    });
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(8,14,30,.42)');
    c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
    c.restore();
  }

  const COLS = 18, ROWS = 9, STRIDE = COLS + 1;
  const net = new Float32Array(STRIDE * (ROWS + 1)), netSpeed = new Float32Array(net.length);
  const boards = [0, 1, 2, 3, 4].map(() => ({ angle: 0, speed: 0, flip: 0 }));
  const CROWD = ['#C8102E', '#E8475B', '#F7D3D7', '#6D0818', '#A50D25', '#FFFFFF'], SKIN = ['#8D5A3B', '#E3AC85', '#5B3A29'];

  let W = 0, H = 0, goalTop = 0, goalH = 0, goalLine = 0, ballY = 0, boardW = 0, boardH = 0;
  let time = 0, shake = 0, cheer = 0.2, drag: { x0: number; y0: number; x: number; y: number } | null = null;
  let shot: { board: number | null; wide: boolean; k: number; x: number; y: number; bend: number } | null = null;
  let home = 1;
  let loose = { x: 0, y: 0, vx: 0, vy: 0 }, keeper = { lean: 0, to: 0 };
  let confetti: { x: number; y: number; vx: number; vy: number; a: number; w: number; colour: string; life: number }[] = [];
  let pops: { x: number; y: number; k: number; text: string }[] = [];
  let flashes: { x: number; y: number; k: number }[] = [];
  let ball = { x: 0, y: 0, r: 31, shadow: 0 };

  const slipIds = () => opts.getSlipIds();
  const free = () => ranked.filter((m) => !slipIds().includes(m.id) && !slots.includes(m.id));
  function deal() { const next = free(); slots = [0, 1, 2, 3, 4].map((i) => (next[i] ? next[i].id : null)); }
  function fillGaps() { slots.forEach((id, i) => { if (id === null) { const n = free()[0]; if (n) slots[i] = n.id; } }); }

  function renderChrome() {
    targets.forEach((b, i) => {
      const m = slots[i] ? byId[slots[i] as string] : null;
      b.hidden = !m;
      if (m) b.setAttribute('aria-label', `Shoot at ${m.short} ${m.marketLabel}, ${m.home} vs ${m.away}, odds ${m.odds.toFixed(2)}, ${m.sitesAgree || `${m.sitesFor}/${m.sitesTotal} sites agree`}`);
    });
    const last = opts.getLastId();
    const m = last && slipIds().includes(last) ? byId[last] : ranked.find((row) => row.id === last) || null;
    if (message) opts.onInfo({ title: message, text: 'Nothing was added.', canUndo: false });
    else if (m && last && slipIds().includes(last)) {
      opts.onInfo({
        title: `${m.pick} is on`,
        text: `${m.marketLabel} · ${m.home} vs ${m.away}${m.time ? ', ' + m.time : ''}. ${m.sitesAgree || `${m.sitesFor}/${m.sitesTotal} sites agree`}. Sites say ${Math.round(m.chance)}%, odds need ${Math.round(m.need)}%.${m.badge && !m.investigationHeadline ? ' ' + m.badge : ''}`,
        canUndo: true,
      });
    } else if (!matches.length) opts.onInfo({ title: 'No matches to show', text: 'New picks appear here when the next matches are in.', canUndo: false });
    else opts.onInfo({ title: 'Swipe the ball at a pick', text: 'Short swipe for the bottom row, long swipe for the top. Score and it goes on your slip.', canUndo: false });
  }

  function measure() {
    const box = scene.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    W = box.width; H = box.height;
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    c.setTransform(d, 0, 0, d, 0, 0);
    goalTop = Math.max(34, H * 0.1); goalH = Math.min(H * 0.5, 270); goalLine = goalTop + goalH; ballY = H - 44;
    boardW = Math.min(130, W * 0.285); boardH = Math.min(92, goalH * 0.42);
    targets.forEach((b, i) => { const p = spot(i); b.style.width = boardW + 'px'; b.style.height = boardH + 'px'; b.style.transform = 'translate(' + (p.x - boardW / 2) + 'px,' + (p.y - boardH / 2) + 'px)'; });
  }
  function spot(i: number) { const top = i < 3; return { x: W * (top ? [0.19, 0.5, 0.81][i] : [0.19, 0.81][i - 3]), y: goalTop + goalH * (top ? 0.3 : 0.75) }; }

  function aim(d: { x: number; y: number; x0: number; y0: number }) {
    const dx = d.x - d.x0, dy = d.y - d.y0;
    if (dy > -24) return null;
    const y = goalTop + goalH * (Math.hypot(dx, dy) > H * 0.26 ? 0.3 : 0.75), x = W / 2 + (dx / -dy) * (ballY - y);
    let board: number | null = null, best = 74;
    slots.forEach((id, i) => { if (!id) return; const p = spot(i), l = Math.hypot(p.x - x, (p.y - y) * 1.4); if (l < best) { best = l; board = i; } });
    return { x: Math.max(-40, Math.min(W + 40, x)), y, board };
  }
  const at = (e: PointerEvent) => { const b = canvas.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const onDown = (e: PointerEvent) => { if (shot || home < 1) return; if ((e.target as HTMLElement | null)?.closest?.('.target')) return; const p = at(e); drag = { x0: p.x, y0: p.y, x: p.x, y: p.y }; scene.setPointerCapture(e.pointerId); };
  const onMove = (e: PointerEvent) => { if (drag) Object.assign(drag, at(e)); };
  const onUp = () => { const a = drag && aim(drag); drag = null; if (a) shoot(a.board, a.x, a.y); };
  const onCancel = () => { drag = null; };
  scene.addEventListener('pointerdown', onDown);
  scene.addEventListener('pointermove', onMove);
  scene.addEventListener('pointerup', onUp);
  scene.addEventListener('pointercancel', onCancel);

  function shoot(board: number | null, x?: number, y?: number) {
    if (shot || home < 1 || (board !== null && !slots[board])) return;
    if (reduced.matches) { opts.onKick?.(); if (board !== null) score(board); else opts.onSkip?.(); return; }
    const to = board !== null ? spot(board) : { x: x || W / 2, y: y || goalTop };
    const wide = board === null && ((x || 0) < 14 || (x || 0) > W - 14), side = Math.sign(to.x - W / 2);
    opts.onKick?.();
    shot = { board, wide, k: 0, x: to.x, y: to.y, bend: (rnd() - 0.5) * 90 + (W / 2 - to.x) * -0.25 };
    if (board === null) keeper.to = wide ? side || 1 : side * 0.35 || 0.2;
    else keeper.to = side && rnd() < 0.65 ? -side : side || (rnd() < 0.5 ? -1 : 1);
  }

  function score(i: number) {
    const id = slots[i], m = id ? byId[id] : null, p = spot(i);
    if (!m || !id) return;
    if (!reduced.matches) {
      shake = 9; cheer = 1.4; boards[i].speed = 0.12; boards[i].flip = 0.001;
      for (let a = 0; a <= COLS; a++) for (let b = 0; b <= ROWS; b++) { const d = Math.hypot((a / COLS - p.x / W) * 5, (b / ROWS - (p.y - goalTop) / goalH) * 2.4); netSpeed[b * STRIDE + a] += 9 * Math.exp(-d * d); }
      for (let k = 0; k < 80; k++) { const a = rnd() * 6.283, v = 7 * (0.3 + rnd()); confetti.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4.9, a: rnd() * 6, w: 4 + rnd() * 5, colour: [m.colour, m.colour2, '#FFFFFF', '#FFD60A'][k % 4], life: 1 }); }
      pops.push({ x: p.x, y: p.y, k: 0, text: m.odds.toFixed(2) });
    }
    opts.onScore(m);
    message = null;
    renderChrome();
    window.setTimeout(() => { if (slots[i] === id) { const n = free()[0]; slots[i] = n ? n.id : null; renderChrome(); } }, reduced.matches ? 0 : 430);
  }

  function step() {
    time += 1 / 60; shake *= 0.88; cheer = 0.12 + (cheer - 0.12) * 0.985;
    for (let b = 0; b <= ROWS; b++) for (let a = 0; a <= COLS; a++) {
      const i = b * STRIDE + a, l = net[a ? i - 1 : i], r = net[a < COLS ? i + 1 : i], u = net[b ? i - STRIDE : i], d = net[b < ROWS ? i + STRIDE : i];
      netSpeed[i] = (netSpeed[i] + (l + r + u + d - 4 * net[i]) * 0.13 - net[i] * 0.05) * 0.95;
    }
    for (let b = 1; b < ROWS; b++) for (let a = 1; a < COLS; a++) net[b * STRIDE + a] += netSpeed[b * STRIDE + a];
    boards.forEach((b) => { b.speed = (b.speed - b.angle * 0.05) * 0.965; b.angle += b.speed; if (b.flip) { b.flip += 0.03; if (b.flip >= 1) b.flip = 0; } });
    if (!shot && home >= 0.4) keeper.to = 0;
    keeper.lean += (keeper.to - keeper.lean) * (shot ? 0.13 : 0.07);
    const rest = ballY + 27;
    if (shot) {
      shot.k += 1 / 30;
      const k = Math.min(1, shot.k), e = 1 - Math.pow(1 - k, 1.6), arc = Math.sin(k * Math.PI);
      ball = { x: W / 2 + (shot.x - W / 2) * e + arc * shot.bend * 0.5, y: ballY + (shot.y - ballY) * e - arc * 46, r: 31 - 17 * e, shadow: rest + (goalLine + 8 - rest) * e };
      spin.turn([1, shot.bend * 0.01, 0.2], 0.42);
      if (k >= 1) {
        const s = shot; shot = null; home = -0.55;
        loose = { x: s.x, y: s.y, vx: s.board !== null ? 0 : (rnd() - 0.5) * 5 + (s.wide ? Math.sign(s.x - W / 2) * 5 : 0), vy: s.board !== null ? 1 : -4 };
        if (s.board !== null) score(s.board);
        else { shake = s.wide ? 0 : 4; message = s.wide ? 'Wide. Have another go.' : 'Saved. Aim for a corner.'; opts.onSkip?.(); renderChrome(); }
      }
    } else if (home < 1) {
      home += 1 / 48;
      if (home < 0) {
        loose.vy += 0.5; loose.x += loose.vx; loose.y += loose.vy;
        if (loose.y > goalLine + 2) { loose.y = goalLine + 2; loose.vy *= -0.55; }
        ball = { x: loose.x, y: loose.y, r: 14, shadow: goalLine + 12 };
      } else {
        const t = Math.min(1, home), k = t * t * (3 - 2 * t);
        ball = { x: loose.x + (W / 2 - loose.x) * k, y: loose.y + (ballY - loose.y) * k - Math.abs(Math.sin(k * 9.4)) * 26 * (1 - k), r: 14 + 17 * k, shadow: goalLine + 12 + (rest - goalLine - 12) * k };
      }
      spin.turn([-1, 0.2, 0], 0.16);
    } else if (drag) ball = { x: W / 2 + (drag.x - drag.x0) * 0.05, y: ballY, r: 32, shadow: rest };
    else { ball = { x: W / 2, y: ballY - Math.max(0, Math.sin(time * 2.6)) * 5, r: 31, shadow: rest }; spin.turn([0.2, 1, 0], 0.012); }
    confetti = confetti.filter((p) => { p.vy += 0.16; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.a += 0.2; p.life -= 0.011; return p.life > 0; });
    pops = pops.filter((p) => (p.k += 1 / 62) < 1);
    if (rnd() < 0.05 + cheer * 0.25) flashes.push({ x: rnd() * W, y: rnd() * goalLine, k: 1 });
    flashes = flashes.filter((f) => (f.k -= 0.09) > 0);
  }

  const light = (h: string) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((n) => (n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4))); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const inkOn = (h: string) => (1.05 / (light(h) + 0.05) >= 4 ? '#FFFFFF' : '#12161C');

  function draw() {
    const still = reduced.matches, t = still ? 0 : time;
    if (still) ball = { x: W / 2, y: ballY, r: 31, shadow: ballY + 27 };
    c.save(); c.translate(Math.sin(t * 70) * shake, Math.cos(t * 57) * shake * 0.6);
    drawCrowd(t); drawGrass(); drawNet();
    const a = drag && aim(drag);
    boards.forEach((b, i) => { const id = slots[i]; if (id && byId[id]) drawBoard(b, i, byId[id], Boolean(a && a.board === i), t); });
    drawPosts();
    drawKeeper(W / 2 + Math.sin(t * 1.5) * 16 * (1 - Math.abs(keeper.lean)) + keeper.lean * W * 0.2, goalLine + 7 - Math.abs(keeper.lean) * goalH * 0.12, goalH * 0.0052, keeper.lean, t);
    if (a) drawAim(a);
    c.fillStyle = 'rgba(8,40,16,.3)'; c.beginPath(); c.ellipse(ball.x, ball.shadow, ball.r * 0.85, ball.r * 0.24, 0, 0, 7); c.fill();
    drawBall(ball.x, ball.y, ball.r);
    confetti.forEach((p) => { c.save(); c.globalAlpha = Math.min(1, p.life * 2.5); c.translate(p.x, p.y); c.rotate(p.a); c.scale(1, Math.cos(p.a * 1.7)); c.fillStyle = p.colour; c.fillRect(-p.w / 2, -p.w / 3, p.w, p.w * 0.66); c.restore(); });
    pops.forEach((p) => {
      const s = 1.1 * Math.min(1, p.k / 0.2);
      c.save(); c.globalAlpha = p.k > 0.7 ? (1 - p.k) / 0.3 : 1; c.translate(Math.max(90, Math.min(W - 90, p.x)), p.y - p.k * 50); c.rotate(-0.09); c.scale(s, s);
      c.font = 'italic 800 58px Kanit, sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.strokeStyle = '#2A0208'; c.lineWidth = 11; c.strokeText(p.text, 0, 18); c.fillStyle = '#FFD60A'; c.fillText(p.text, 0, 18); c.restore();
    });
    c.restore();
  }

  function drawCrowd(t: number) {
    c.fillStyle = '#4A0510'; c.fillRect(-12, -12, W + 24, H + 24);
    c.globalAlpha = 0.75;
    for (let r = 0; r < Math.ceil(goalLine / 15); r++) for (let i = -1; i < W / 15 + 1; i++) {
      const x = i * 15 + (r % 2) * 7.5, y = r * 15 + 6 - Math.abs(Math.sin(t * (2.4 + (i % 3) * 0.3) + i * 1.3 + r * 2.1)) * 10 * (t ? cheer : 0);
      c.fillStyle = CROWD[(i * 5 + r * 7 + 60) % 6]; c.beginPath(); c.arc(x, y + 13, 7.4, Math.PI, 0); c.fill();
      c.fillStyle = SKIN[(i + r * 2 + 6) % 3]; c.beginPath(); c.arc(x, y + 3, 4.2, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    flashes.forEach((f) => { c.fillStyle = 'rgba(255,255,255,' + f.k + ')'; c.beginPath(); for (let i = 0; i < 8; i++) { const q = i % 2 ? 2.5 : 11 * f.k + 3; c.lineTo(f.x + Math.cos(i * 0.785) * q, f.y + Math.sin(i * 0.785) * q); } c.fill(); });
    ([[-10, 0.5, 0], [W + 10, 2.64, 2]] as const).forEach(([x, angle, p]) => { const q = angle + Math.sin(t * 0.5 + p) * 0.18; c.fillStyle = 'rgba(255,240,220,.07)'; c.beginPath(); c.moveTo(x, -20); c.lineTo(x + Math.cos(q - 0.16) * 900, -20 + Math.sin(q - 0.16) * 900); c.lineTo(x + Math.cos(q + 0.16) * 900, -20 + Math.sin(q + 0.16) * 900); c.fill(); });
  }
  function drawGrass() {
    c.fillStyle = 'rgba(40,2,10,.38)'; c.fillRect(12, goalTop, W - 24, goalH);
    let y = goalLine, h = 16;
    for (let i = 0; y < H + 12; i++) { c.fillStyle = i % 2 ? '#3FA648' : '#4AB554'; c.fillRect(-12, y, W + 24, h + 1); y += h; h *= 1.35; }
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3; c.beginPath(); c.moveTo(-12, goalLine + 1.5); c.lineTo(W + 12, goalLine + 1.5); c.stroke();
    const box = goalLine + (H - goalLine) * 0.42; c.lineWidth = 4; c.beginPath(); c.moveTo(-60, box); c.lineTo(W + 60, box); c.stroke();
    c.fillStyle = '#FFFFFF'; c.beginPath(); c.ellipse(W / 2, ballY + 26, 13, 4, 0, 0, 7); c.fill();
  }
  function drawNet() {
    const point = (a: number, b: number) => { const q = net[b * STRIDE + a], k = 0.985 - q * 0.004, x = 12 + ((W - 24) * a) / COLS, y = goalTop + (goalH * b) / ROWS, my = goalTop + goalH / 2; return [W / 2 + (x - W / 2) * k, my + (y - my) * k - q * 0.9]; };
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.1; c.beginPath();
    for (let a = 0; a <= COLS; a++) for (let b = 0; b <= ROWS; b++) c[b ? 'lineTo' : 'moveTo'](...point(a, b) as [number, number]);
    for (let b = 0; b <= ROWS; b++) for (let a = 0; a <= COLS; a++) c[a ? 'lineTo' : 'moveTo'](...point(a, b) as [number, number]);
    c.stroke();
  }
  function drawPosts() {
    c.lineJoin = 'round'; c.lineCap = 'butt';
    c.strokeStyle = '#FFFFFF'; c.lineWidth = 8; c.beginPath(); c.moveTo(12, goalLine + 3); c.lineTo(12, goalTop); c.lineTo(W - 12, goalTop); c.lineTo(W - 12, goalLine + 3); c.stroke();
    c.strokeStyle = 'rgba(80,10,24,.25)'; c.lineWidth = 2; c.beginPath(); c.moveTo(15, goalLine); c.lineTo(15, goalTop + 3); c.lineTo(W - 15, goalTop + 3); c.stroke();
  }
  function drawBoard(b: { angle: number; flip: number }, i: number, m: ShootTarget, hot: boolean, t: number) {
    const p = spot(i), w = boardW, h = boardH, open = Math.abs(Math.cos(Math.max(0, b.flip) * Math.PI)), grow = hot ? 1.07 + Math.sin(t * 12) * 0.015 : 1, big = h > 70;
    c.save(); c.translate(p.x, p.y - h / 2 - 14); c.rotate(b.angle + (t ? Math.sin(t * 1.3 + i * 2) * 0.022 : 0));
    c.strokeStyle = '#FFFFFF'; c.lineWidth = 2; c.beginPath(); [-1, 1].forEach((s) => { c.moveTo(s * w * 0.3 * open, 14); c.lineTo(s * w * 0.3, -4); }); c.stroke();
    c.translate(0, 14 + h / 2); c.scale(open * grow, grow);
    c.fillStyle = 'rgba(30,0,8,.35)'; c.beginPath(); c.roundRect(-w / 2 + 3, -h / 2 + 5, w, h, 7); c.fill();
    c.fillStyle = m.colour || SPARE[i % SPARE.length]; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 7); c.fill(); c.strokeStyle = hot ? '#FFD60A' : '#FFFFFF'; c.lineWidth = hot ? 5 : 2.5; c.stroke();
    c.fillStyle = inkOn(m.colour); c.textAlign = 'center';
    c.font = '700 13px Kanit, sans-serif'; c.fillText(m.short, 0, big ? -24 : -12, w - 10);
    c.font = 'italic 800 ' + (big ? 28 : 24) + 'px Kanit, sans-serif'; c.fillText(m.odds.toFixed(2), 0, big ? 4 : 12);
    c.font = '700 10px Kanit, sans-serif'; c.fillText(m.sitesAgree || `${m.sitesFor}/${m.sitesTotal} sites agree`, 0, big ? 20 : 24, w - 8);
    if (big) {
      c.font = '700 11px Kanit, sans-serif'; c.fillText(m.marketLabel, 0, 32, w - 8);
      c.font = '500 11px Kanit, sans-serif'; c.fillText(Math.round(m.chance) + '% vs ' + Math.round(m.need) + '%' + (m.time ? ', ' + m.time : ''), 0, 44, w - 8);
    }
    c.restore();
  }
  function drawKeeper(x: number, y: number, k: number, lean: number, t: number) {
    const bob = t ? Math.abs(Math.sin(t * 3)) * 2 * (1 - Math.abs(lean)) : 0, up = 0.35 + Math.abs(lean) * 0.65;
    c.save(); c.translate(x, y); c.scale(k, k);
    c.fillStyle = 'rgba(8,40,16,.3)'; c.beginPath(); c.ellipse(0, 2, 26, 6, 0, 0, 7); c.fill();
    c.translate(0, -34); c.rotate(lean * 1.25); c.translate(0, 34); c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 8;
    [-1, 1].forEach((s) => { c.strokeStyle = '#14181D'; c.beginPath(); c.moveTo(s * 5, -30); c.lineTo(s * (9 + bob), -14); c.lineTo(s * 9, -2); c.stroke(); });
    c.translate(0, bob);
    c.fillStyle = '#14181D'; c.beginPath(); c.roundRect(-12, -38, 24, 13, 4); c.fill();
    c.fillStyle = '#FFD60A'; c.beginPath(); c.roundRect(-14, -68, 28, 34, 7); c.fill();
    [-1, 1].forEach((s) => { c.strokeStyle = '#FFD60A'; c.beginPath(); c.moveTo(s * 12, -62); c.lineTo(s * (22 + 4 * up), -58 - 14 * up); c.lineTo(s * (25 - 6 * up), -58 - 34 * up); c.stroke(); c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(s * (25 - 6 * up), -60 - 36 * up, 6.5, 0, 7); c.fill(); });
    c.fillStyle = '#8D5A3B'; c.beginPath(); c.arc(0, -78, 9.5, 0, 7); c.fill();
    c.fillStyle = '#1B1512'; c.beginPath(); c.arc(0, -80, 9.6, 3.1, 6.33); c.fill();
    c.fillStyle = '#14181D'; c.font = '700 15px Kanit, sans-serif'; c.textAlign = 'center'; c.fillText('1', 0, -45);
    c.restore();
  }
  function drawAim(a: { x: number; y: number; board: number | null }) {
    const to = a.board !== null ? spot(a.board) : a;
    c.fillStyle = '#FFD60A';
    for (let i = 1; i < 12; i++) { const k = i / 12; c.globalAlpha = 0.35 + k * 0.5; c.beginPath(); c.arc(W / 2 + (to.x - W / 2) * k, ballY + (to.y - ballY) * k - Math.sin(k * Math.PI) * 26, 5 - k * 2.4, 0, 7); c.fill(); }
    c.globalAlpha = 1;
  }

  let before = performance.now(), owed = 0;
  function loop(now: number) {
    if (destroyed) return;
    raf = requestAnimationFrame(loop);
    owed = Math.min(0.1, owed + (now - before) / 1000); before = now;
    if (!reduced.matches) while (owed >= 1 / 60) { step(); owed -= 1 / 60; }
    if (W && H) draw();
  }

  const observer = new ResizeObserver(measure);
  observer.observe(scene);
  measure();
  raf = requestAnimationFrame(loop);

  return {
    setPool(list) {
      matches = list;
      byId = Object.fromEntries(matches.map((m) => [m.id, m]));
      ranked = matches;
      message = null;
      boards.forEach((b, i) => { b.flip = 0.001 - i * 0.1; });
      deal();
      renderChrome();
    },
    setSlipIds() { fillGaps(); renderChrome(); },
    shootSlot(index) { shoot(index); },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      scene.removeEventListener('pointerdown', onDown);
      scene.removeEventListener('pointermove', onMove);
      scene.removeEventListener('pointerup', onUp);
      scene.removeEventListener('pointercancel', onCancel);
      targets.forEach((b) => b.remove());
    },
  };
}
