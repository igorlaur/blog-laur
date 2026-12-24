/* SP Mapa do Crime — núcleo de dados (sem UI). Tudo é calculado no navegador a partir dos arquivos oficiais processados. */
const CM = (() => {
  const BASE = Date.UTC(2019, 0, 1), DAY = 864e5;
  const dayOf = (y, m, d) => Math.round((Date.UTC(y, m, d) - BASE) / DAY);
  const dateOf = (day) => new Date(BASE + day * DAY);
  const iso = (day) => dateOf(day).toISOString().slice(0, 10);
  const br = (day) => { const d = dateOf(day); return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' }); };
  const dowOf = (day) => (day + 2) % 7; // 2019-01-01 = terça (0 = domingo)
  const monthOfDay = (day) => { const d = dateOf(day); return (d.getUTCFullYear() - 2019) * 12 + d.getUTCMonth(); };
  const monthStart = (m) => dayOf(2019 + Math.floor(m / 12), m % 12, 1);
  const monthLabel = (m) => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][m % 12] + '/' + (2019 + Math.floor(m / 12));
  const fmt = (n) => Math.round(n).toLocaleString('pt-BR');

  const GROUP_COLORS = { roubos: '#f97316', furtos: '#14b8a6', comercio: '#ec4899', residencial: '#84cc16', vida: '#e11d48', sexuais: '#c026d3', agressoes: '#a16207', drogas: '#0ea5e9', armas: '#64748b', transito: '#eab308', outros: '#9ca3af' };
  const MAIN = { furto_celular: '#3b82f6', roubo_celular: '#ef4444', furto_veiculo: '#facc15', roubo_veiculo: '#a855f7' };
  const WEIGHT = { latrocinio: 10, homicidio_doloso: 10, feminicidio: 10, extorsao_sequestro: 8, tentativa_homicidio: 7, lesao_morte: 8, roubo_pedestre: 3, roubo_veiculo: 3, roubo_interior_veiculo: 3, roubo_carga: 3, roubo_residencia: 4, roubo_comercio: 3, roubo_banco: 4, roubo_transporte: 3, roubo_outros: 3, lesao_dolosa: 2 };
  const INDEX_EXCLUDE = new Set(['roubo_celular', 'furto_celular', 'trafico', 'porte_drogas', 'apreensao_drogas', 'porte_arma', 'homicidio_transito', 'lesao_transito', 'lesao_culposa_outras', 'homicidio_culposo_outros', 'outros']);

  const S = { meta: null, cats: [], byId: {}, groups: {}, last: 0, heat: null, dist: null, aggDist: null, aggDp: null, aggBairro: null, chunks: new Map(), chunkIdx: null, seg: null, blk: null, rec: null, butanta: null };

  async function json(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }
  async function bin(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); }

  async function init(base = 'data/') {
    S.base = base;
    const [meta, idx, dist, but] = await Promise.all([json(base + 'meta.json'), json(base + 'pts/index.json'), json(base + 'districts.geojson'), json(base + 'butanta.json')]);
    S.meta = meta; S.cats = meta.cats; S.groups = meta.groups; S.chunkIdx = idx; S.dist = dist; S.butanta = but;
    S.cats.forEach(c => { S.byId[c.id] = c; c.color = MAIN[c.id] || GROUP_COLORS[c.group]; });
    const [y, m, d] = meta.last_day.split('-').map(Number); S.last = dayOf(y, m - 1, d);
    return S;
  }
  async function loadHeat() {
    if (S.heat) return S.heat;
    const b = await bin(S.base + 'heat.bin'), n = new Uint32Array(b, 0, 1)[0];
    S.heat = { n, gx: new Uint8Array(b, 4, n), gy: new Uint8Array(b, 4 + n, n), cat: new Uint8Array(b, 4 + 2 * n, n), m: new Uint8Array(b, 4 + 3 * n, n), cnt: new Uint16Array(b, 4 + 4 * n, n) };
    return S.heat;
  }
  async function loadChunk(key) {
    if (S.chunks.has(key)) return S.chunks.get(key);
    const p = (async () => {
      const b = await bin(S.base + 'pts/' + key + '.bin'), n = new Uint32Array(b, 0, 1)[0], [cx, cy] = key.split('_').map(Number);
      return { n, cx, cy, x: new Uint16Array(b, 4, n), y: new Uint16Array(b, 4 + 2 * n, n), day: new Uint16Array(b, 4 + 4 * n, n), cat: new Uint8Array(b, 4 + 6 * n, n), hour: new Uint8Array(b, 4 + 7 * n, n) };
    })();
    S.chunks.set(key, p); return p;
  }
  function chunkKeysFor(w, s, e, n) { // bbox lon/lat
    const I = S.chunkIdx, out = [];
    const x0 = Math.floor((w - I.lon0) / I.chunk), x1 = Math.floor((e - I.lon0) / I.chunk), y0 = Math.floor((s - I.lat0) / I.chunk), y1 = Math.floor((n - I.lat0) / I.chunk);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) { const k = cx + '_' + cy; if (I.chunks[k]) out.push(k); }
    return out;
  }
  const chunkLon = (c, i) => S.chunkIdx.lon0 + c.cx * S.chunkIdx.chunk + c.x[i] / 65535 * S.chunkIdx.chunk;
  const chunkLat = (c, i) => S.chunkIdx.lat0 + c.cy * S.chunkIdx.chunk + c.y[i] / 65535 * S.chunkIdx.chunk;

  async function loadStreets() {
    if (S.seg) return S;
    const [seg, blk, rb] = await Promise.all([json(S.base + 'streets/seg50.json'), json(S.base + 'streets/blocks.json'), bin(S.base + 'streets/records.bin')]);
    const n = new Uint32Array(rb, 0, 1)[0];
    S.seg = seg; S.blk = blk.blk;
    S.rec = { n, seg: new Uint32Array(rb, 4, n), blk: new Int32Array(rb, 4 + 4 * n, n), day: new Uint16Array(rb, 4 + 8 * n, n), cat: new Uint8Array(rb, 4 + 10 * n, n), hour: new Uint8Array(rb, 4 + 11 * n, n), conf: new Uint8Array(rb, 4 + 12 * n, n) };
    return S;
  }

  /* ---------- filtros ---------- */
  const PERIODS = [[0, 5], [6, 11], [12, 17], [18, 23]];
  function makeFilter(f) {
    const catOK = new Uint8Array(S.cats.length); f.cats.forEach(i => catOK[i] = 1);
    const dowOK = new Uint8Array(7); f.dow.forEach(d => dowOK[d] = 1);
    const hourOK = new Uint8Array(256); let hourAll = f.hours.length === 24;
    f.hours.forEach(h => hourOK[h] = 1); if (hourAll) hourOK[255] = 1;
    return (day, cat, hour) => catOK[cat] === 1 && dowOK[(day + 2) % 7] === 1 && hourOK[hour] === 1;
  }
  function ranges(p) { // período atual e anterior (mesma duração / mesmo intervalo do ano anterior)
    const last = S.last; let c0, c1, p0, p1;
    const d = dateOf(last);
    if (p.kind === 'month') {
      const [yy, mm] = (p.month || '').split('-').map(Number); const Y = yy || d.getUTCFullYear(), M = (mm ? mm - 1 : d.getUTCMonth());
      c0 = dayOf(Y, M, 1); c1 = Math.min(dayOf(Y, M + 1, 1) - 1, last); const len = c1 - c0 + 1;
      if (p.cmp === 'yoy') { p0 = dayOf(Y - 1, M, 1); p1 = p0 + len - 1; } else { p0 = dayOf(Y, M - 1, 1); p1 = Math.min(p0 + len - 1, c0 - 1); }
    } else if (p.kind === 'year') {
      const y = p.year; c0 = dayOf(y, 0, 1); c1 = Math.min(dayOf(y, 11, 31), last);
      const span = c1 - c0; p0 = dayOf(y - 1, 0, 1); p1 = p0 + span;
    } else if (p.kind === 'custom') {
      c0 = p.from; c1 = p.to; const len = c1 - c0 + 1;
      if (p.cmp === 'yoy') { p0 = dayOf(dateOf(c0).getUTCFullYear() - 1, dateOf(c0).getUTCMonth(), dateOf(c0).getUTCDate()); p1 = p0 + len - 1; } else { p1 = c0 - 1; p0 = p1 - len + 1; }
    } else {
      const N = { '7d': 7, '30d': 30, '90d': 90, '6m': 182, '12m': 365 }[p.kind] || 365;
      c1 = last; c0 = last - N + 1;
      if (p.cmp === 'yoy') { p0 = c0 - 365; p1 = c1 - 365; } else { p1 = c0 - 1; p0 = p1 - N + 1; }
    }
    if (p.cmp === 'custom' && p.cfrom && p.cto && p.cto >= p.cfrom) { p0 = p.cfrom; p1 = p.cto; }
    return { c0, c1, p0, p1 };
  }

  /* ---------- varredura de pontos (blocos) ---------- */
  async function scanChunks(keys, pass, R, fn) { // fn(lon, lat, cat, day, hour, isCur)
    for (const k of keys) {
      const c = await loadChunk(k);
      for (let i = 0; i < c.n; i++) {
        const d = c.day[i]; const cur = d >= R.c0 && d <= R.c1, prv = d >= R.p0 && d <= R.p1;
        if (!cur && !prv) continue;
        if (!pass(d, c.cat[i], c.hour[i])) continue;
        fn(chunkLon(c, i), chunkLat(c, i), c.cat[i], d, c.hour[i], cur);
      }
    }
  }
  const KM = (lat) => [111.32 * Math.cos(lat * Math.PI / 180), 110.57];
  function dist(lon1, lat1, lon2, lat2) { const [kx, ky] = KM((lat1 + lat2) / 2); return Math.hypot((lon1 - lon2) * kx, (lat1 - lat2) * ky) * 1000; }

  /* estatísticas em torno de um ponto (raio em metros) */
  async function around(ll, r, pass, R, extra = {}) {
    const dLat = r / 110570, dLon = r / (111320 * Math.cos(ll[1] * Math.PI / 180));
    const keys = chunkKeysFor(ll[0] - dLon, ll[1] - dLat, ll[0] + dLon, ll[1] + dLat);
    const o = { cur: 0, prv: 0, byCat: new Map(), byCatPrev: new Map(), hours: new Array(24).fill(0), dows: new Array(7).fill(0), months: new Map(), years: new Map(), weighted: 0 };
    await scanChunks(keys, extra.noFilter ? (() => true) : pass, extra.noFilter ? { c0: 0, c1: 9999, p0: -1, p1: -1 } : R, (lon, lat, cat, day, hour, isCur) => {
      if (dist(lon, lat, ll[0], ll[1]) > r) return;
      if (extra.noFilter) { const m = monthOfDay(day); o.months.set(m, (o.months.get(m) || 0) + 1); return; }
      if (isCur) { o.cur++; o.byCat.set(cat, (o.byCat.get(cat) || 0) + 1); if (hour < 24) o.hours[hour]++; o.dows[dowOf(day)]++; const id = S.cats[cat].id; o.weighted += WEIGHT[id] || 1; }
      else { o.prv++; o.byCatPrev.set(cat, (o.byCatPrev.get(cat) || 0) + 1); }
    });
    return o;
  }
  /* série mensal completa (para gráfico) de um local, respeitando categorias / horas / dias, sem restringir período */
  async function monthlySeries(ll, r, pass) {
    const dLat = r / 110570, dLon = r / (111320 * Math.cos(ll[1] * Math.PI / 180));
    const keys = chunkKeysFor(ll[0] - dLon, ll[1] - dLat, ll[0] + dLon, ll[1] + dLat);
    const ser = new Float64Array(120);
    for (const k of keys) {
      const c = await loadChunk(k);
      for (let i = 0; i < c.n; i++) {
        if (!pass(c.day[i], c.cat[i], c.hour[i])) continue;
        if (dist(chunkLon(c, i), chunkLat(c, i), ll[0], ll[1]) > r) continue;
        ser[monthOfDay(c.day[i])]++;
      }
    }
    return ser;
  }
  /* primeira data completa para um conjunto de categorias (o histórico só vale onde TODAS têm série) */
  function seriesStartMonth(catIdx) { // 1º mês em que TODOS os tipos selecionados têm dados (campo "first" do meta)
    let m0 = 0;
    catIdx.forEach(i => { const f = S.cats[i].first; if (f) m0 = Math.max(m0, (+f.slice(0, 4) - 2019) * 12 + (+f.slice(5, 7) - 1)); });
    return m0;
  }
  const lastMonth = () => monthOfDay(S.last);

  /* ---------- índice de incidência (percentil do risco ponderado por km² nas células 0,005°) ---------- */
  function buildIndexDist() {
    const H = S.heat, mA = lastMonth() - 11, cells = new Map();
    for (let i = 0; i < H.n; i++) {
      if (H.m[i] < mA) continue; const id = S.cats[H.cat[i]].id; if (INDEX_EXCLUDE.has(id)) continue;
      const k = H.gx[i] * 256 + H.gy[i]; cells.set(k, (cells.get(k) || 0) + (WEIGHT[id] || 1) * H.cnt[i]);
    }
    const area = 0.005 * 111.32 * Math.cos(-23.55 * Math.PI / 180) * 0.005 * 110.57; // km² por célula
    S.indexDist = [...cells.values()].map(v => v / area).sort((a, b) => a - b);
    return S.indexDist;
  }
  function indexOf(weighted, r) { // weighted: soma ponderada em 12 meses dentro do raio
    const dens = weighted / (Math.PI * (r / 1000) ** 2), a = S.indexDist; if (!a || !a.length) return null;
    let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < dens) lo = mid + 1; else hi = mid; }
    return Math.round(100 * lo / a.length);
  }
  const indexLabel = (v) => v == null ? 'n/d' : v <= 20 ? 'Muito baixa' : v <= 40 ? 'Baixa' : v <= 60 ? 'Moderada' : v <= 80 ? 'Alta' : 'Muito alta';

  return { S, init, loadHeat, loadChunk, chunkKeysFor, chunkLon, chunkLat, loadStreets, makeFilter, ranges, scanChunks, around, monthlySeries, seriesStartMonth, lastMonth, buildIndexDist, indexOf, indexLabel,
    dayOf, dateOf, iso, br, dowOf, monthOfDay, monthStart, monthLabel, fmt, dist, GROUP_COLORS, MAIN, WEIGHT, PERIODS };
})();
