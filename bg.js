/* Background: a living abstract-syntax tree being scanned.
   Nodes and edges drift by, data-flow particles run along the edges, a scanner beam sweeps the screen,
   lights up every node it passes and flags findings with their Bandit rule and severity.
   window.BG.setPreset(i, instant) flies the camera to another part of the tree. */
(() => {
  const cv = document.getElementById('bg');
  const ctx = cv && cv.getContext('2d');
  if (!ctx) { window.BG = { setPreset() {} }; return; }

  const ACID = [200, 245, 66];
  const SEV = { 1: [94, 176, 255], 2: [255, 180, 58], 3: [255, 84, 104] };
  const SEVN = { 1: 'LOW', 2: 'MEDIUM', 3: 'HIGH' };
  const LABELS = ['Module', 'FunctionDef', 'Assign', 'Call', 'Name', 'Attribute', 'Constant', 'Return', 'If', 'Compare',
    'arguments', 'keyword', 'Dict', 'BinOp', 'Import', 'With', 'For', 'JoinedStr', 'Subscript', 'Expr', 'ClassDef', 'Try', 'ListComp', 'alias'];
  const FINDINGS = {
    3: ['B201 flask_debug_true', 'B602 subprocess_shell', 'B324 hashlib_md5'],
    2: ['B506 yaml_load', 'B608 sql_expressions', 'B310 urllib_urlopen'],
    1: ['B105 hardcoded_password', 'B101 assert_used', 'B311 random'],
  };

  // ---- deterministic world ----
  let seed = 9;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const COLS = 150, COLW = 132, WH = 1700;
  const nodes = [], edges = [], cols = [];
  for (let c = 0; c < COLS; c++) {
    const n = 7 + Math.floor(rnd() * 7), col = [];
    for (let k = 0; k < n; k++) {
      const r = rnd();
      const sev = r < 0.018 ? 3 : r < 0.04 ? 2 : r < 0.065 ? 1 : 0;
      const node = {
        x: c * COLW + (rnd() - 0.5) * 50, y: 40 + rnd() * (WH - 80),
        label: LABELS[Math.floor(rnd() * LABELS.length)], line: 1 + Math.floor(rnd() * 5280),
        sev, find: sev ? FINDINGS[sev][Math.floor(rnd() * 3)] : '', lit: -99, big: rnd() < 0.12,
      };
      col.push(node); nodes.push(node);
    }
    col.sort((a, b) => a.y - b.y);
    cols.push(col);
  }
  for (let c = 1; c < COLS; c++) {
    for (const b of cols[c]) {
      let best = null, bd = 1e9;
      for (const a of cols[c - 1]) { const d = Math.abs(a.y - b.y); if (d < bd) { bd = d; best = a; } }
      if (bd < 260) edges.push({ a: best, b });
      if (rnd() < 0.3) {
        const a2 = cols[c - 1][Math.floor(rnd() * cols[c - 1].length)];
        if (a2 !== best && Math.abs(a2.y - b.y) < 320) edges.push({ a: a2, b });
      }
    }
  }
  const outEdges = new Map();
  edges.forEach((e) => { if (!outEdges.has(e.a)) outEdges.set(e.a, []); outEdges.get(e.a).push(e); });

  // ---- view ----
  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  }
  addEventListener('resize', resize); resize();

  const cam = { x: 1500, y: 900, z: 1 }, from = { ...cam }, to = { ...cam };
  let t0 = 0, moving = false, drift = 0;
  const presetOf = (n) => ({
    x: 1500 + n * 820,
    y: 560 + ((n * 5) % 6) * 120,
    z: [1, 1.18, 0.9, 1.28, 1.06, 0.96][n % 6],
  });
  window.BG = {
    setPreset(n, instant) {
      const p = presetOf(parseInt(n, 10) || 0);
      if (instant) { Object.assign(cam, p); Object.assign(from, p); Object.assign(to, p); moving = false; return; }
      Object.assign(from, cam); Object.assign(to, p); t0 = performance.now(); moving = true;
    },
  };

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => { mouse.tx = e.clientX / innerWidth - 0.5; mouse.ty = e.clientY / innerHeight - 0.5; });

  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  // data-flow particles
  const parts = Array.from({ length: 110 }, () => ({ e: edges[Math.floor(Math.random() * edges.length)], p: Math.random(), v: 0.25 + Math.random() * 0.5 }));

  function bez(e, p, ox, oy, z) {
    const ax = (e.a.x - ox) * z, ay = (e.a.y - oy) * z, bx = (e.b.x - ox) * z, by = (e.b.y - oy) * z;
    const mx = (ax + bx) / 2, u = 1 - p;
    return [u * u * u * ax + 3 * u * u * p * mx + 3 * u * p * p * mx + p * p * p * bx, u * u * u * ay + 3 * u * u * p * ay + 3 * u * p * p * by + p * p * p * by];
  }

  let last = performance.now();
  const start = last;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = (now - start) / 1000;
    let boost = 0;
    if (moving) {
      const k = Math.min(1, (now - t0) / 1600), e = ease(k);
      cam.x = from.x + (to.x - from.x) * e; cam.y = from.y + (to.y - from.y) * e; cam.z = from.z + (to.z - from.z) * e;
      boost = Math.sin(Math.PI * k);
      if (k >= 1) moving = false;
    }
    drift += dt * (14 + boost * 60);
    mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05;

    const z = cam.z;
    const ox = cam.x + drift + mouse.x * 40 - W / 2 / z;
    const oy = cam.y + mouse.y * 30 - H / 2 / z;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#0a0c0f';
    ctx.fillRect(0, 0, W, H);

    // dot grid locked to the world
    const g = 40 * z;
    const gx = -((ox * z) % g), gy = -((oy * z) % g);
    for (let x = gx, i = Math.floor(ox * z / g); x < W; x += g, i++) {
      for (let y = gy, j = Math.floor(oy * z / g); y < H; y += g, j++) {
        if (i % 5 === 0 && j % 5 === 0) {
          ctx.fillStyle = 'rgba(237,241,243,0.13)';
          ctx.fillRect(x - 4, y - 0.5, 9, 1); ctx.fillRect(x - 0.5, y - 4, 1, 9);
        } else {
          ctx.fillStyle = 'rgba(237,241,243,0.055)';
          ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
        }
      }
    }

    // scanner beam position (screen space), faster while the camera travels
    const period = 7.5;
    const bx = (((t / period) % 1) * 1.3 - 0.15) * W;

    // visible range in world space
    const x0 = ox - 200, x1 = ox + W / z + 200, y0 = oy - 100, y1 = oy + H / z + 100;
    const c0 = Math.max(0, Math.floor(x0 / COLW) - 1), c1 = Math.min(COLS - 1, Math.ceil(x1 / COLW) + 1);

    // light up what the beam crosses
    for (let c = c0; c <= c1; c++) for (const n of cols[c]) {
      const sx = (n.x - ox) * z;
      if (Math.abs(sx - bx) < 9) n.lit = t;
    }
    const litOf = (n) => Math.max(0, Math.exp(-(t - n.lit) / 2.2));

    // edges
    ctx.lineWidth = 1;
    for (const e of edges) {
      if (e.b.x < x0 || e.a.x > x1) continue;
      if ((e.a.y < y0 && e.b.y < y0) || (e.a.y > y1 && e.b.y > y1)) continue;
      const l = Math.max(litOf(e.a), litOf(e.b));
      const ax = (e.a.x - ox) * z, ay = (e.a.y - oy) * z, bxx = (e.b.x - ox) * z, by = (e.b.y - oy) * z, mx = (ax + bxx) / 2;
      ctx.strokeStyle = l > 0.02 ? rgba(ACID, 0.1 + l * 0.45) : 'rgba(237,241,243,0.1)';
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.bezierCurveTo(mx, ay, mx, by, bxx, by); ctx.stroke();
    }

    // data-flow particles
    for (const p of parts) {
      p.p += dt * p.v * (1 + boost * 2);
      if (p.p >= 1) {
        const nx = outEdges.get(p.e.b);
        p.e = nx && Math.random() < 0.85 ? nx[Math.floor(Math.random() * nx.length)] : edges[Math.floor(Math.random() * edges.length)];
        p.p = 0;
      }
      if (p.e.b.x < x0 || p.e.a.x > x1) continue;
      const [px, py] = bez(p.e, p.p, ox, oy, z);
      const [qx, qy] = bez(p.e, Math.max(0, p.p - 0.08), ox, oy, z);
      const grad = ctx.createLinearGradient(qx, qy, px, py);
      grad.addColorStop(0, rgba(ACID, 0)); grad.addColorStop(1, rgba(ACID, 0.75));
      ctx.strokeStyle = grad; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(px, py); ctx.stroke();
      ctx.fillStyle = rgba(ACID, 0.9); ctx.fillRect(px - 1.2, py - 1.2, 2.4, 2.4);
    }

    // nodes
    ctx.textBaseline = 'middle';
    for (let c = c0; c <= c1; c++) for (const n of cols[c]) {
      if (n.y < y0 || n.y > y1) continue;
      const sx = (n.x - ox) * z, sy = (n.y - oy) * z;
      const l = litOf(n);
      const s = (n.big ? 4.5 : 3) * Math.max(0.85, z);
      ctx.fillStyle = l > 0.02 ? rgba(ACID, 0.4 + l * 0.6) : 'rgba(237,241,243,0.42)';
      if (n.big) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.strokeRect(sx - s, sy - s, s * 2, s * 2); ctx.fillRect(sx - 1.2, sy - 1.2, 2.4, 2.4); }
      else ctx.fillRect(sx - s / 2, sy - s / 2, s, s);
      ctx.font = `${Math.round(10 * Math.max(0.9, z))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = l > 0.02 ? rgba(ACID, 0.3 + l * 0.6) : 'rgba(237,241,243,0.22)';
      ctx.fillText(n.label, sx + 8, sy - 7);
      if (n.big || l > 0.3) { ctx.fillStyle = `rgba(237,241,243,${0.08 + l * 0.25})`; ctx.fillText('L' + n.line, sx + 8, sy + 6); }

      // findings flagged by the scanner
      if (n.sev && l > 0.01) {
        const col = SEV[n.sev];
        const ring = 9 + (1 - l) * 26;
        ctx.strokeStyle = rgba(col, l * 0.9); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(sx, sy, ring, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = rgba(col, Math.min(1, l * 1.4)); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(sx + 6, sy + 6); ctx.lineTo(sx + 26, sy + 26); ctx.lineTo(sx + 40, sy + 26); ctx.stroke();
        const txt = `${n.find.split(' ')[0]} · ${SEVN[n.sev]}`;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        const w = ctx.measureText(txt).width + 14;
        ctx.fillStyle = rgba([10, 12, 15], Math.min(0.9, l * 1.5));
        ctx.fillRect(sx + 40, sy + 17, w, 18);
        ctx.strokeStyle = rgba(col, Math.min(1, l * 1.4)); ctx.strokeRect(sx + 40.5, sy + 17.5, w - 1, 17);
        ctx.fillStyle = rgba(col, Math.min(1, l * 1.5));
        ctx.fillText(txt, sx + 47, sy + 26.5);
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillStyle = `rgba(237,241,243,${Math.min(0.7, l)})`;
        ctx.fillText(n.find.split(' ')[1], sx + 47, sy + 44);
      }
    }

    // the beam itself
    const trail = ctx.createLinearGradient(bx - 320, 0, bx, 0);
    trail.addColorStop(0, rgba(ACID, 0)); trail.addColorStop(1, rgba(ACID, 0.1));
    ctx.fillStyle = trail; ctx.fillRect(bx - 320, 0, 320, H);
    ctx.fillStyle = rgba(ACID, 0.2); ctx.fillRect(bx - 4, 0, 8, H);
    ctx.fillStyle = rgba(ACID, 0.9); ctx.fillRect(bx - 0.75, 0, 1.5, H);
    // beam ticks
    ctx.font = '10px "JetBrains Mono", monospace';
    for (let y = 40; y < H; y += 120) {
      ctx.fillStyle = rgba(ACID, 0.55); ctx.fillRect(bx - 6, y, 12, 1);
    }
    ctx.fillStyle = rgba(ACID, 0.8);
    ctx.fillText('SCAN ' + String(Math.floor((ox + bx / z) / COLW)).padStart(4, '0'), bx + 8, H - 26);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
