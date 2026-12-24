/* 🛡 Segurança relativa — verde = MENOS ocorrências registradas, vermelho = MAIS (nunca "seguro").
   Níveis: quarteirão, trecho de 50 m, rua inteira (malha OSM: só região oeste/Butantã e arredores) e distrito (cidade toda).
   Respeita todos os filtros do app (tipos, período, dia/hora). Elemento sem ocorrência associada ou curto demais = cinza (não indica segurança). */
(function () {
  const PAL = {
    sv: ['#00441b', '#1a9850', '#66bd63', '#a6d96a', '#fee08b', '#fdae61', '#f46d43', '#d73027', '#a50f15'], // verde → vermelho
    dl: ['#2c7bb6', '#5a9fcb', '#abd9e9', '#e0f3f8', '#ffffbf', '#fee090', '#fdae61', '#f46d43', '#d73027']   // azul → vermelho (daltônicos)
  };
  const FIXED = [0.5, 1, 2, 3, 4, 6, 9, 14]; // boletins por 100 m (faixas fixas)
  const GRAY = 'rgba(148,163,184,.5)';
  const S0 = { on: false, hide: true, level: 'quadra', cur: 'quadra', sel: 'auto', show: 'all', denom: 'pop', cache: new Map(), cur: 'quadra', sel: 'auto', metric: 'taxa', smooth: true, minLen: 20, minN: 3, bins: 'q', pal: 'sv', op: 0.85, lbl: true, w: { grave: 10, roubo: 3, outros: 1 }, res: null, fc: null, polyFc: null, key: '', busy: false, dsel: '', t: null };
  const SG = S0;
  const A_PRIOR = 2; // força do prior da suavização, em unidades de 100 m
  const CRIME_LAYERS = ['heat', 'pts', 'clusters', 'cluster-n', 'base', 'hot', 'hot-case', 'focus', 'dist-fill', 'dist-line', 'dist-lbl'];
  const num = (v, d = 1) => (v == null || !isFinite(v)) ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const unit = () => SG.cur === 'dist' ? ((SG.metric === 'indice' ? 'pontos ponderados' : 'boletins') + (SG.denom === 'pop' ? ' por 100 mil habitantes' : ' por km²')) : (SG.metric === 'indice' ? 'pontos ponderados por 100 m' : 'boletins por 100 m');
  const pal = () => PAL[SG.pal];
  const kindOf = () => (SG.cur === 'quadra' ? 'quadra' : 's50');

  function weights() { // peso por categoria (índice ponderado por gravidade); sensíveis nunca entram
    const W = new Float32Array(CM.S.cats.length);
    CM.S.cats.forEach((c, i) => { if (c.sensitive) { W[i] = 0; return; } W[i] = SG.metric !== 'indice' ? 1 : (c.group === 'vida' || c.id === 'extorsao_sequestro' ? SG.w.grave : (c.id.startsWith('roubo') ? SG.w.roubo : SG.w.outros)); });
    return W;
  }
  function edgesOf(vals) {
    if (SG.bins === 'f' && SG.metric === 'taxa' && SG.cur !== 'dist') return FIXED.slice();
    const s = vals.slice().sort((a, b) => a - b); if (!s.length) return [];
    return [...new Set([1, 2, 3, 4, 5, 6, 7, 8].map(i => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * i / 9))] * 100) / 100))];
  }
  const classOf = (v, edges) => { let c = 0; while (c < edges.length && v >= edges[c]) c++; return c; };
  const lowerBound = (arr, v) => { let a = 0, b = arr.length; while (a < b) { const m = (a + b) >> 1; if (arr[m] < v) a = m + 1; else b = m; } return a; };

  /* ---------- cálculo ---------- */
  async function computeStreets() {
    await ensureStreets();
    const S = CM.S, rec = S.rec, R = ST.R, pass = ST.pass, isBlk = SG.cur === 'quadra', N = isBlk ? S.blk.length : S.seg.seg.length, W = weights();
    const cnt = new Uint16Array(N), prv = new Uint16Array(N), wt = new Float32Array(N);
    for (let i = 0; i < rec.n; i++) {
      const d = rec.day[i], c = d >= R.c0 && d <= R.c1, p = d >= R.p0 && d <= R.p1; if (!c && !p) continue;
      if (!pass(d, rec.cat[i], rec.hour[i])) continue;
      const id = isBlk ? rec.blk[i] : (rec.seg[i] === 0xFFFFFFFF ? -1 : rec.seg[i]); if (id < 0) continue;
      if (c) { cnt[id]++; wt[id] += W[rec.cat[i]]; } else prv[id]++;
    }
    let M = N, n = cnt, p = prv, w = wt, len, group = null, members = null;
    if (SG.cur === 'rua') { // agrega trechos da mesma via (mesmo nome e componente contínuo)
      const gmap = new Map(); group = new Int32Array(N); members = [];
      for (let i = 0; i < N; i++) { const s = S.seg.seg[i], k = s[0] * 1000 + s[3]; let g = gmap.get(k); if (g == null) { g = members.length; gmap.set(k, g); members.push([]); } group[i] = g; members[g].push(i); }
      M = members.length; n = new Uint32Array(M); p = new Uint32Array(M); w = new Float64Array(M); len = new Float64Array(M);
      for (let i = 0; i < N; i++) { const g = group[i]; n[g] += cnt[i]; p[g] += prv[i]; w[g] += wt[i]; len[g] += S.seg.seg[i][2]; }
    } else { len = new Float64Array(N); for (let i = 0; i < N; i++) len[i] = isBlk ? S.blk[i][2] : S.seg.seg[i][2]; }
    // estatística: taxa por 100 m, prior global (média da região) para suavizar contagens pequenas
    let sw = 0, sl = 0; for (let i = 0; i < M; i++) if (len[i] >= SG.minLen) { sw += w[i]; sl += len[i] / 100; }
    const mu = sl ? sw / sl : 0, v = new Float32Array(M).fill(NaN), raw = new Float32Array(M).fill(NaN), vals = [];
    for (let i = 0; i < M; i++) {
      if (n[i] < 1 || len[i] < SG.minLen) continue; const L = len[i] / 100; raw[i] = w[i] / L;
      v[i] = SG.smooth ? (w[i] + A_PRIOR * mu) / (L + A_PRIOR) : raw[i]; vals.push(v[i]);
    }
    return { level: SG.cur, M, n, p, w, len, group, members, v, raw, mu, vals, kind: isBlk ? 'quadra' : 's50' };
  }

  async function computeDist() {
    if (!CM.S.aggDist) CM.S.aggDist = await (await fetch(CM.S.base + 'agg_dist.json')).json();
    if (!CM.S.popDist) CM.S.popDist = (await (await fetch(CM.S.base + 'pop_dist.json')).json()).pop;
    const A = CM.S.aggDist, R = ST.R, F_ = F, W = weights(), m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1), pm0 = CM.monthOfDay(R.p0), pm1 = CM.monthOfDay(R.p1);
    const M = A.names.length, n = new Float64Array(M), p = new Float64Array(M), w = new Float64Array(M), len = new Float64Array(M), feats = CM.S.dist.features;
    A.rows.forEach(([d, c, m, k]) => { if (!F_.cats.has(c)) return; if (m >= m0 && m <= m1) { n[d] += k; w[d] += k * W[c]; } if (m >= pm0 && m <= pm1) p[d] += k; });
    const v = new Float32Array(M).fill(NaN), raw = new Float32Array(M).fill(NaN), vals = [];
    const pop = new Float64Array(M);
    for (let i = 0; i < M; i++) { const km2 = feats[i].properties.area_km2, hab = CM.S.popDist[feats[i].properties.name] || 0; len[i] = km2; pop[i] = hab; const den = SG.denom === 'pop' ? hab / 1e5 : km2; if (n[i] < 1 || !den) continue; raw[i] = w[i] / den; v[i] = raw[i]; vals.push(v[i]); }
    return { level: 'dist', M, n, p, w, len, pop, group: null, members: null, v, raw, mu: 0, vals, kind: 'dist' };
  }

  const eff = () => SG.sel === 'auto' ? (ST.map.getZoom() < 13 ? 'dist' : 'quadra') : SG.sel;
  async function compute(force) {
    if (!SG.on || SG.busy) return; SG.cur = eff();
    const key = JSON.stringify([ST.R, [...F.cats], F.dow, F.hours, SG.cur, SG.denom, SG.metric, SG.smooth, SG.minLen, SG.bins, SG.w, SG.metric === 'indice']);
    if (!force && key === SG.key) return; SG.busy = true;
    try {
      toastOnce();
      let r = SG.cache.get(key);
      if (!r) { r = SG.cur === 'dist' ? await computeDist() : await computeStreets(); if (SG.cache.size > 5) SG.cache.delete(SG.cache.keys().next().value); SG.cache.set(key, r); }
      if (!r.edges) r.edges = edgesOf(r.vals); r.sorted = r.vals.slice().sort((a, b) => a - b); r.cls = new Int8Array(r.M).fill(-1);
      for (let i = 0; i < r.M; i++) if (!isNaN(r.v[i])) r.cls[i] = classOf(r.v[i], r.edges);
      SG.res = r; SG.key = key; SG.dsel = SG.dsel; render(); fillSection(); if (P.tab === 'seg') renderSeg();
    } catch (e) { console.error(e); toast('Segurança: ' + e.message); } finally { SG.busy = false; }
  }
  let toasted = false; function toastOnce() { if (!toasted && SG.cur !== 'dist' && !CM.S.seg) { toast('Carregando malha de ruas e boletins (≈27 MB)…'); toasted = true; } }

  /* ---------- desenho ---------- */
  const colExpr = () => { const P_ = pal(), e = ['match', ['get', 'c']]; P_.forEach((c, i) => e.push(i, c)); e.push(GRAY); return e; };
  function render() {
    const m = ST.map, r = SG.res; if (!m || !r) return; addSGLayers();
    const P_ = pal(), lineFeats = [], polyFeats = [], S = CM.S;
    if (r.level === 'dist') {
      CM.S.dist.features.forEach((f, i) => polyFeats.push({ type: 'Feature', geometry: f.geometry, properties: { i, name: f.properties.name, c: r.cls[i], v: isNaN(r.v[i]) ? null : +r.v[i].toFixed(1), lbl: f.properties.name + (isNaN(r.v[i]) ? '' : '\n' + num(r.v[i], 0)) } }));
      SG.polyFc = { type: 'FeatureCollection', features: polyFeats }; SG.fc = { type: 'FeatureCollection', features: [] };
    } else {
      const geo = r.kind === 'quadra' ? S.blkGeo : S.segGeo;
      if (ST.baseKind !== r.kind) { m.getSource('base').setData({ type: 'FeatureCollection', features: geo }); ST.baseKind = r.kind; }
      for (let i = 0; i < r.M; i++) {
        if (r.cls[i] < 0) continue; const ids = r.members ? r.members[i] : [i];
        const pr = { i, c: r.cls[i], v: +r.v[i].toFixed(2), lbl: num(r.v[i], r.v[i] < 10 ? 1 : 0) };
        ids.forEach(id => lineFeats.push({ type: 'Feature', geometry: geo[id].geometry, properties: pr }));
      }
      SG.fc = { type: 'FeatureCollection', features: lineFeats }; SG.polyFc = { type: 'FeatureCollection', features: [] };
    }
    m.getSource('safe').setData(SG.fc); m.getSource('safe-poly').setData(SG.polyFc); paint();
    const cover = $('#sgNote'); if (cover) cover.innerHTML = noteHtml();
  }
  function noteHtml() {
    const r = SG.res; if (!r) return ''; const withData = r.vals.length;
    if (r.level === 'dist') return `${withData} de ${r.M} distritos com ocorrências georreferenciadas no período. Cidade toda.`;
    return `${CM.fmt(withData)} de ${CM.fmt(r.M)} ${r.level === 'quadra' ? 'quarteirões' : r.level === 'rua' ? 'ruas' : 'trechos de 50 m'} coloridos (os demais, em cinza, não têm ocorrência associada ou são curtos demais — isso <b>não</b> indica segurança). <b>Malha OSM só da região oeste (Butantã e arredores).</b>`;
  }
  function paint() {
    const m = ST.map; if (!m?.getLayer('safe-line')) return; const vis = SG.on ? 'visible' : 'none', street = SG.cur !== 'dist';
    m.setPaintProperty('safe-line', 'line-color', colExpr()); m.setPaintProperty('safe-poly', 'fill-color', colExpr());
    m.setPaintProperty('safe-line', 'line-opacity', Math.min(1, SG.op + 0.1)); m.setPaintProperty('safe-poly', 'fill-opacity', ['case', ['==', ['get', 'v'], null], 0.12, SG.op * 0.7]);
    m.setPaintProperty('safe-lbl', 'text-color', F.theme === 'dark' ? '#fff' : '#0b1b33'); m.setPaintProperty('safe-lbl', 'text-halo-color', F.theme === 'dark' ? 'rgba(5,10,25,.9)' : 'rgba(255,255,255,.95)');
    m.setPaintProperty('safe-plbl', 'text-color', F.theme === 'dark' ? '#fff' : '#0b1b33'); m.setPaintProperty('safe-plbl', 'text-halo-color', F.theme === 'dark' ? 'rgba(5,10,25,.9)' : 'rgba(255,255,255,.95)');
    m.setPaintProperty('safe-gray', 'line-color', F.theme === 'dark' ? 'rgba(148,163,184,.4)' : 'rgba(100,116,139,.45)');
    const fl = SG.show === 'low' ? ['all', ['>=', ['get', 'c'], 0], ['<=', ['get', 'c'], 2]] : SG.show === 'high' ? ['>=', ['get', 'c'], 6] : null;
    ['safe-line', 'safe-lbl', 'safe-poly', 'safe-plbl'].forEach(id => m.setFilter(id, fl));
    const lv = (id, on) => m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    lv('safe-gray', SG.on && street); lv('safe-line', SG.on && street); lv('safe-lbl', SG.on && street && SG.lbl);
    lv('safe-poly', SG.on && !street); lv('safe-poly-line', SG.on && !street); lv('safe-plbl', SG.on && !street && SG.lbl);
    window.applyVisibility?.();
  }
  function addSGLayers() {
    const m = ST.map; if (!m || m.getLayer('safe-line')) return;
    const src = (id, d) => { if (!m.getSource(id)) m.addSource(id, { type: 'geojson', data: d || EMPTY, tolerance: 0.4 }); };
    src('safe', SG.fc); src('safe-poly', SG.polyFc);
    const under = ['waterway', 'building', 'aeroway-taxiway', 'highway_path', 'highway_minor'].find(id => m.getLayer(id)) || (m.getLayer('heat') ? 'heat' : undefined);
    m.addLayer({ id: 'safe-poly', type: 'fill', source: 'safe-poly', layout: { visibility: 'none' }, paint: { 'fill-antialias': true, 'fill-color': colExpr(), 'fill-opacity': 0.6 } }, under);
    const top = m.getLayer('heat') ? 'heat' : undefined, W_ = ['interpolate', ['linear'], ['zoom'], 12, 1.6, 16, 5, 19, 12];
    m.addLayer({ id: 'safe-poly-line', type: 'line', source: 'safe-poly', layout: { visibility: 'none' }, paint: { 'line-color': 'rgba(255,255,255,.55)', 'line-width': 1 } }, top);
    m.addLayer({ id: 'safe-gray', type: 'line', source: 'base', minzoom: 11.5, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': 'rgba(148,163,184,.4)', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, .5, 16, 2, 19, 5] } }, top);
    m.addLayer({ id: 'safe-line', type: 'line', source: 'safe', minzoom: 11.5, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': colExpr(), 'line-width': W_ } }, top);
    m.addLayer({ id: 'safe-lbl', type: 'symbol', source: 'safe', minzoom: 16, layout: { visibility: 'none', 'symbol-placement': 'line', 'text-field': ['get', 'lbl'], 'text-font': FONT, 'text-size': 11, 'symbol-spacing': 200 }, paint: { 'text-halo-width': 1.5 } });
    m.addLayer({ id: 'safe-plbl', type: 'symbol', source: 'safe-poly', minzoom: 9, layout: { visibility: 'none', 'text-field': ['get', 'lbl'], 'text-font': FONT, 'text-size': 11 }, paint: { 'text-halo-width': 1.4 } });
    ['safe-line', 'safe-poly'].forEach(id => { m.on('mouseenter', id, () => m.getCanvas().style.cursor = 'pointer'); m.on('mouseleave', id, () => m.getCanvas().style.cursor = ''); });
    ST.baseKind = null; if (SG.on) { SG.key = ''; schedule(true); } else paint();
  }

  /* ---------- popup, ranking, nomes ---------- */
  function nameOf(i) {
    const S = CM.S, r = SG.res;
    if (r.level === 'dist') return 'Distrito ' + S.dist.features[i].properties.name;
    if (r.level === 'quadra') { const b = S.blk[i]; return `${S.seg.keys[b[0]]} · entre ${b[3] || 'início da via'} e ${b[4] || 'fim da via'}`; }
    if (r.level === 'trecho') { const s = S.seg.seg[i]; return `${S.seg.keys[s[0]]} (trecho ${s[4] + 1} de ${s[5]})`; }
    const s = S.seg.seg[r.members[i][0]]; return S.seg.keys[s[0]];
  }
  const coordsOfEl = (i) => { const S = CM.S, r = SG.res; if (r.level === 'quadra') return coordsOf(S.blk[i][5]); if (r.level === 'trecho') return coordsOf(S.seg.seg[i][6]); const ms = r.members[i]; return coordsOf(S.seg.seg[ms[Math.floor(ms.length / 2)]][6]); };
  const midOf = (i) => { const r = SG.res; if (r.level === 'dist') { const b = polyBBox(CM.S.dist.features[i]); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; } const c = coordsOfEl(i); return c[Math.floor(c.length / 2)]; };
  function polyBBox(f) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const g = f.geometry, ps = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; ps.forEach(p => p[0].forEach(([x, y]) => { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); })); return [a, b, c, d]; }
  function conf(n) { return SG.cur === 'dist' ? 'Alta (muitos boletins por distrito)' : n >= 5 ? 'Alta (5+ boletins)' : n >= 2 ? 'Média (2–4 boletins)' : 'Baixa (1 boletim — valor instável)'; }
  function topTypes(i) {
    const S = CM.S, r = SG.res, R = ST.R, rec = S.rec, pass = ST.pass, by = new Map();
    if (r.level === 'dist') return [];
    for (let k = 0; k < rec.n; k++) {
      const d = rec.day[k]; if (d < R.c0 || d > R.c1 || !pass(d, rec.cat[k], rec.hour[k])) continue;
      let hit; if (r.level === 'quadra') hit = rec.blk[k] === i; else { const s = rec.seg[k]; hit = s !== 0xFFFFFFFF && (r.level === 'trecho' ? s === i : r.group[s] === i); }
      if (hit) by.set(rec.cat[k], (by.get(rec.cat[k]) || 0) + 1);
    }
    return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }
  function popupFor(i, ll) {
    const r = SG.res, S = CM.S, has = !isNaN(r.v[i]); const pos = has ? lowerBound(r.sorted, r.v[i]) + 1 : null;
    const types = topTypes(i).map(([c, n]) => `<span style="color:${S.cats[c].color}">●</span> ${esc(S.cats[c].label)}: <b>${n}</b>`).join('<br>');
    const u = unit(), extent = r.level === 'dist' ? `População: <b>${CM.fmt(r.pop[i])}</b> hab. (Censo 2022) · área: <b>${num(r.len[i], 1)} km²</b>` : `Extensão: <b>${CM.fmt(Math.round(r.len[i]))} m</b>`;
    const val = has ? `<b>${num(r.v[i], 2)}</b> ${u}${SG.smooth && r.level !== 'dist' ? ` <small class="muted">(suavizado; bruto ${num(r.raw[i], 2)})</small>` : ''}` : (r.n[i] ? `<span class="muted">dados insuficientes (extensão &lt; ${SG.minLen} m)</span>` : '<span class="muted">sem ocorrência associada no período</span>');
    const html = `<b>${esc(nameOf(i))}</b><br>${extent}<hr style="border:0;border-top:1px solid var(--bd)">${val}<br>${has ? `Posição: <b>${CM.fmt(pos)}º menos ocorrências</b> de ${CM.fmt(r.sorted.length)} com dados<br>` : ''}Atual: <b>${CM.fmt(r.n[i])}</b> · anterior: <b>${CM.fmt(r.p[i])}</b> ${pctHtml(r.n[i], r.p[i])}<br>${periodHtml(ST.R)}${has ? `Confiança: <b>${conf(r.n[i])}</b><br>` : ''}${types ? '<br>' + types + '<br>' : ''}
      <small class="muted">Menos ocorrências registradas não é o mesmo que “seguro”: há subnotificação, ≈80% dos BOs têm coordenada (posição aproximada) e a circulação de pessoas não está normalizada. Zero registro também não significa segurança.${r.level === 'dist' && SG.denom === 'pop' ? ' Taxa por morador: distritos com muita gente de passagem (centro, polos comerciais) aparecem mais altos do que o risco de quem circula lá.' : ''}</small>`;
    const p = showPopup(ll, html);
    if (r.level !== 'dist') { ST.map.getSource('focus')?.setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: coordsOfEl(i) }, properties: {} }); p.on('close', () => ST.map.getSource('focus')?.setData(EMPTY)); }
  }
  function onClick(e) {
    if (!SG.on || window.DRAWING) return; const m = ST.map;
    const f = m.queryRenderedFeatures(e.point, { layers: ['safe-line', 'safe-poly'].filter(id => m.getLayer(id) && m.getLayoutProperty(id, 'visibility') === 'visible') })[0];
    if (f && f.properties.i != null) popupFor(+f.properties.i, e.lngLat);
  }

  /* ---------- ranking ---------- */
  const dOfCache = new Map();
  function distOf(i) { // distrito do elemento (ponto médio), memoizado por nível
    const k = SG.res.level + ':' + i; if (dOfCache.has(k)) return dOfCache.get(k); const [x, y] = midOf(i); let out = -1;
    CM.S.dist.features.some((f, di) => { const g = f.geometry, ps = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; if (ps.some(p => inRing(x, y, p[0]))) { out = di; return true; } return false; });
    dOfCache.set(k, out); return out;
  }
  function inRing(x, y, ring) { let ins = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; }
  function ranking() {
    const r = SG.res; if (!r) return null; const c = [];
    for (let i = 0; i < r.M; i++) { if (isNaN(r.v[i]) || r.n[i] < (r.level === 'dist' ? 1 : SG.minN)) continue; c.push(i); }
    let list = c; if (r.level !== 'dist' && SG.dsel !== '') list = c.filter(i => distOf(i) === +SG.dsel);
    list.sort((a, b) => r.v[a] - r.v[b]);
    return { total: list.length, low: list.slice(0, 20), high: list.slice(-20).reverse() };
  }
  function renderSeg() {
    const root = $('#tab-seg'); if (!root) return; const r = SG.res;
    if (!SG.on) { root.innerHTML = '<p class="note">Ligue a camada <b>🛡 Segurança</b> na barra de modos para ver o ranking.</p>'; return; }
    if (!r) { root.innerHTML = '<p class="note">Calculando…</p>'; return; }
    const rk = ranking(), row = (i, k) => `<tr class="sgrow" data-i="${i}"><td>${k + 1}</td><td>${esc(nameOf(i))}</td><td>${num(r.v[i], 2)}</td><td>${CM.fmt(r.n[i])}</td></tr>`;
    const dsel = r.level === 'dist' ? '' : `<label class="lbl">Filtrar por distrito</label><select id="sgDist"><option value="">Todos (região com malha)</option>${CM.S.dist.features.map((f, i) => `<option value="${i}" ${String(i) === String(SG.dsel) ? 'selected' : ''}>${esc(f.properties.name)}</option>`).join('')}</select>`;
    root.innerHTML = `<h3>🛡 Segurança relativa</h3><p class="note">${noteHtml()}<br>Métrica: <b>${unit()}</b>${SG.smooth && r.level !== 'dist' ? ' (suavizada)' : ''}. Só entram elementos com pelo menos <b>${r.level === 'dist' ? 1 : SG.minN}</b> boletim(ns) e extensão ≥ ${SG.minLen} m. Menos ocorrências registradas ≠ seguro.</p>${dsel}
      <div class="btns"><button class="btn" id="sgGeo">⬇ GeoJSON da tela</button></div>
      <h4>🟢 Menos ocorrências registradas (${rk.total} elementos elegíveis)</h4><table class="tbl"><tr><th>#</th><th>Local</th><th>Valor</th><th>BOs</th></tr>${rk.low.map(row).join('') || '<tr><td colspan=4>sem elementos elegíveis</td></tr>'}</table>
      <h4>🔴 Mais ocorrências registradas</h4><table class="tbl"><tr><th>#</th><th>Local</th><th>Valor</th><th>BOs</th></tr>${rk.high.map(row).join('') || '<tr><td colspan=4>—</td></tr>'}</table>`;
    root.querySelectorAll('.sgrow').forEach(tr => tr.onclick = () => focusOn(+tr.dataset.i));
    $('#sgDist')?.addEventListener('change', (e) => { SG.dsel = e.target.value; renderSeg(); });
    $('#sgGeo').onclick = exportGeo;
    const hdr = ['Posição', 'Local', 'Valor (' + unit() + ')', 'Boletins atuais', 'Boletins anteriores', r.level === 'dist' ? 'População (Censo 2022)' : 'Extensão m'];
    const rows = [...rk.low.map((i, k) => [k + 1, nameOf(i), +r.v[i].toFixed(3), r.n[i], r.p[i], r.level === 'dist' ? r.pop[i] : +r.len[i].toFixed(1)]), ...rk.high.map((i, k) => ['mais ' + (k + 1), nameOf(i), +r.v[i].toFixed(3), r.n[i], r.p[i], r.level === 'dist' ? r.pop[i] : +r.len[i].toFixed(1)])];
    P.table = { title: 'Segurança relativa — menos e mais ocorrências registradas (' + unit() + ')', header: hdr, rows };
  }
  function focusOn(i) {
    const m = ST.map, r = SG.res;
    if (r.level === 'dist') { const b = polyBBox(CM.S.dist.features[i]); m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 60, duration: 600 }); setTimeout(() => popupFor(i, midOf(i)), 650); return; }
    const c = coordsOfEl(i); let a = 1e9, b = 1e9, cc = -1e9, d = -1e9; c.forEach(([x, y]) => { a = Math.min(a, x); cc = Math.max(cc, x); b = Math.min(b, y); d = Math.max(d, y); });
    m.fitBounds([[a, b], [cc, d]], { padding: 120, maxZoom: 17.5, duration: 600 }); const mid = c[Math.floor(c.length / 2)]; setTimeout(() => popupFor(i, mid), 650);
  }
  function exportGeo() {
    const r = SG.res; if (!r) return; const bb = viewBBox(), feats = [];
    for (let i = 0; i < r.M; i++) {
      if (r.cls[i] < 0) continue; let geom, inView;
      if (r.level === 'dist') { geom = CM.S.dist.features[i].geometry; inView = true; }
      else { const c = coordsOfEl(i), mid = c[Math.floor(c.length / 2)]; inView = mid[0] >= bb[0] && mid[0] <= bb[2] && mid[1] >= bb[1] && mid[1] <= bb[3]; geom = { type: 'LineString', coordinates: c }; }
      if (!inView) continue;
      feats.push({ type: 'Feature', geometry: geom, properties: { nome: nameOf(i), valor: +r.v[i].toFixed(3), valor_bruto: +r.raw[i].toFixed(3), classe_0a8: r.cls[i], boletins_atual: r.n[i], boletins_anterior: r.p[i], extensao_m_ou_area_km2: +r.len[i].toFixed(2), confianca: conf(r.n[i]) } });
    }
    const R = ST.R, out = { type: 'FeatureCollection', metadata: { titulo: 'SP Mapa do Crime — segurança relativa (menos ocorrências registradas, NÃO é “seguro”)', gerado_em: new Date().toISOString(), nivel: r.level, metrica: unit(), suavizacao: SG.smooth && r.level !== 'dist', periodo_atual: [CM.br(R.c0), CM.br(R.c1)], periodo_anterior: [CM.br(R.p0), CM.br(R.p1)], tipos_selecionados: [...F.cats].map(c => CM.S.cats[c].label), fonte: 'SSP-SP (boletins), OpenStreetMap (malha), SPSafe/USP (homicídio e latrocínio 2019–2021)', avisos: 'Subnotificação; ≈80% dos BOs com coordenada; posição aproximada; circulação de pessoas não normalizada; zero registro não indica segurança.' }, features: feats };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/geo+json' })); a.download = 'seguranca_relativa_' + r.level + '.geojson'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(feats.length + ' elementos exportados.');
  }

  /* ---------- UI ---------- */
  function legendHtml() {
    const r = SG.res; if (!SG.on || !r || !r.edges.length) return ''; const e = r.edges, d = r.level === 'dist' ? 0 : 1, f = (x) => num(x, x < 10 ? d + 1 : d);
    const lab = [`até ${f(e[0])}`, ...e.slice(0, -1).map((v, i) => `${f(v)} – ${f(e[i + 1])}`), `a partir de ${f(e[e.length - 1])}`];
    return `<small class="muted">${unit()} (${SG.bins === 'f' && SG.metric === 'taxa' && r.level !== 'dist' ? 'faixas fixas' : 'faixas com o mesmo nº de elementos'})</small>` + lab.map((l, i) => `<div><i style="background:${pal()[Math.min(i, 8)]}"></i>${l}</div>`).join('')
      + `<div><i style="background:${GRAY};border:1px dashed #888"></i>cinza: sem ocorrência associada / dados insuficientes (<b>não indica segurança</b>)</div>`;
  }
  function fillSection() { const l = $('#sgLeg'); if (l) l.innerHTML = legendHtml(); const n = $('#sgNote'); if (n) n.innerHTML = noteHtml(); }
  function schedule(force) { clearTimeout(SG.t); SG.t = setTimeout(() => compute(force), 200); }
  function setOn(on) {
    SG.on = on; $('#btnSeg')?.classList.toggle('on', on); const sec = $('#sgSec'); if (sec) sec.hidden = !on;
    addSGLayers(); paint(); window.renderLegend?.();
    if (on) { SG.key = ''; compute(true); } else { const l = $('#sgLeg'); if (l) l.innerHTML = ''; }
    if (P.tab === 'seg') renderSeg();
  }

  window.initSeg = function () {
    const bar = $('.views'); if (!bar || $('#btnSeg')) return;
    const b = document.createElement('button'); b.id = 'btnSeg'; b.type = 'button'; b.textContent = '🛡 Segurança'; b.title = 'Quarteirões, ruas e distritos: verde = menos ocorrências registradas, vermelho = mais'; b.onclick = () => setOn(!SG.on); bar.appendChild(b);
    const sec = document.createElement('section'); sec.id = 'sgSec'; sec.hidden = true;
    sec.innerHTML = `<h4>🛡 Segurança relativa</h4>
      <label class="lbl">Nível</label><select id="sgLevel"><option value="auto">Automático: bairros/distritos afastado → quarteirões aproximado</option><option value="quadra">Quarteirão (entre cruzamentos)</option><option value="trecho">Trecho de 50 m</option><option value="rua">Rua inteira</option><option value="dist">Bairro/distrito (cidade toda)</option></select>
      <small class="muted">Bairros: a capital não tem malha oficial de bairros (o IBGE não publica); usamos os 96 distritos oficiais, vários com nome de bairro (Pinheiros, Moema, Butantã…).</small>
      <label class="lbl">Dividir distritos por</label><select id="sgDen"><option value="pop">100 mil habitantes (IBGE, Censo 2022)</option><option value="km2">km² de área</option></select>
      <label class="lbl">Mostrar</label><select id="sgShow"><option value="all">Todos os níveis de cor</option><option value="low">Só os menos ocorrências (verdes)</option><option value="high">Só os mais ocorrências (vermelhos)</option></select>
      <label class="lbl">Métrica</label><select id="sgMetric"><option value="taxa">Boletins (por 100 m nas vias; por habitante ou km² nos distritos)</option><option value="indice">Índice ponderado por gravidade</option></select>
      <div id="sgW" hidden><label class="lbl">Pesos do índice (por boletim)</label>
        <div class="sgw"><label>Vida<input type="number" id="sgWg" min="0" step="1" value="10"></label><label>Roubos<input type="number" id="sgWr" min="0" step="1" value="3"></label><label>Demais<input type="number" id="sgWo" min="0" step="1" value="1"></label></div>
        <small class="muted">Vida = latrocínio, homicídio, tentativa, extorsão com sequestro etc. Valor = Σ(peso × boletins) ÷ extensão (100 m) ou área (km²).</small></div>
      <label class="chk"><input type="checkbox" id="sgSm" checked> Suavizar contagens pequenas (pende à média da região)</label>
      <label class="lbl">Extensão mínima do elemento (m)</label><input type="number" id="sgMinLen" min="0" step="5" value="20" style="width:100%">
      <label class="lbl">Faixas de cor</label><select id="sgBins"><option value="q">Mesmo nº de elementos por cor (quantis)</option><option value="f">Faixas fixas (só boletins por 100 m)</option></select>
      <label class="lbl">Paleta</label><select id="sgPal"><option value="sv">Verde → amarelo → vermelho</option><option value="dl">Azul → amarelo → vermelho (daltônicos)</option></select>
      <label class="chk"><input type="checkbox" id="sgOther"> Mostrar outras camadas de ocorrência junto</label>
      <label class="chk"><input type="checkbox" id="sgLbl" checked> Valores no mapa (zoom 16+ / distritos)</label>
      <label class="lbl">Transparência</label><input type="range" id="sgOp" min="20" max="100" value="85" style="width:100%">
      <small class="muted">Verde = menos ocorrências registradas; vermelho = mais. Se ligar junto com 💰 Renda, as cores têm sentidos opostos (lá, vermelho = renda menor).</small>
      <div id="sgLeg" class="rdleg"></div><p class="note" id="sgNote"></p>`;
    $('#side').prepend(sec);
    sec.addEventListener('input', (e) => {
      const t = e.target, id = t.id;
      if (id === 'sgDen') { SG.denom = t.value; schedule(true); }
      else if (id === 'sgShow') { SG.show = t.value; paint(); }
      else if (id === 'sgLevel') { SG.sel = t.value; SG.dsel = ''; SG.key = ''; schedule(true); }
      else if (id === 'sgMetric') { SG.metric = t.value; $('#sgW').hidden = t.value !== 'indice'; schedule(true); }
      else if (id === 'sgWg') { SG.w.grave = +t.value || 0; schedule(true); } else if (id === 'sgWr') { SG.w.roubo = +t.value || 0; schedule(true); } else if (id === 'sgWo') { SG.w.outros = +t.value || 0; schedule(true); }
      else if (id === 'sgSm') { SG.smooth = t.checked; schedule(true); }
      else if (id === 'sgMinLen') { SG.minLen = Math.max(0, +t.value || 0); schedule(true); }
      else if (id === 'sgBins') { SG.bins = t.value; schedule(true); }
      else if (id === 'sgPal') { SG.pal = t.value; paint(); fillSection(); }
      else if (id === 'sgOther') { SG.hide = !t.checked; paint(); window.refresh?.(true); }
      else if (id === 'sgLbl') { SG.lbl = t.checked; paint(); }
      else if (id === 'sgOp') { SG.op = +t.value / 100; paint(); }
    });
    const tabs = $('#tabs'); if (tabs && !tabs.querySelector('[data-t=seg]')) (tabs.querySelector('[data-t=area]') || tabs.querySelector('[data-t=cmpT]')).insertAdjacentHTML('afterend', '<button data-t="seg">Segurança</button>');
    const anchor = $('#tab-area') || $('#tab-cmpT'); if (anchor && !$('#tab-seg')) anchor.insertAdjacentHTML('afterend', '<div id="tab-seg" class="tab"></div>');
    tabs?.querySelector('[data-t=seg]')?.addEventListener('click', () => { if (window.openTab) openTab('seg'); });
    const pt = window.onTab; window.onTab = (t) => { pt?.(t); if (t === 'seg') renderSeg(); };
    const ov = window.onViewChanged; window.onViewChanged = function (my) { if (ov) ov(my); if (SG.on) schedule(false); };
    const origVis = window.applyVisibility;
    window.applyVisibility = function () { origVis(); const m = ST.map; if (SG.on && SG.hide && m) { CRIME_LAYERS.forEach(id => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', 'none')); $('#cover') && ($('#cover').hidden = true); } };
    const origLeg = window.renderLegend; window.renderLegend = function () { origLeg(); fillSection(); if (SG.on && SG.hide) { const lg = $('#legend'); if (lg) lg.style.display = 'none'; const c = $('#cover'); if (c) c.hidden = true; } };
    const oad = window.addDrawLayers; window.addDrawLayers = function () { oad?.(); addSGLayers(); };
    ST.map.on('click', onClick);
  };
  window.__seg = { SG, compute };
})();
