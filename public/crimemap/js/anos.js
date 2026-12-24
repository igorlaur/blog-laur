/* SP Mapa do Crime — aba "Anos": compara vários anos lado a lado (gráficos + tabela).
   Fonte: agg_dist.json (linhas [distrito, categoria, mês desde jan/2019, boletins]) e pop_dist.json (IBGE).
   Anos sem dado para a categoria escolhida ficam em branco (nunca zero): só 4 categorias existem antes de 2022. */
(function () {
  const AN = { loaded: false, loc: 'all', cat: 'g:roubo', years: null, span: 'same', unit: 'abs', only19: false, paint: true, painted: false, charts: {}, pop: null };
  const YCOL = ['#94a3b8', '#38bdf8', '#22c55e', '#eab308', '#f97316', '#ec4899', '#8b5cf6', '#ef4444'];
  const col = () => getComputedStyle(document.body).getPropertyValue('--mut').trim() || '#94a3b8';
  const nf = (v) => v == null ? '—' : (Math.abs(v) >= 100 ? Math.round(v).toLocaleString('pt-BR') : (+v.toFixed(1)).toLocaleString('pt-BR'));

  function catIds() {
    const C = CM.S.cats.filter(c => !c.sensitive && (!AN.only19 || c.first <= '2019-01-15')), c = AN.cat;
    if (c === 'g:roubo') return C.filter(x => x.id.startsWith('roubo_') || x.id === 'latrocinio').map(x => x.idx);
    if (c === 'g:furto') return C.filter(x => x.id.startsWith('furto_')).map(x => x.idx);
    if (c === 'all') return C.map(x => x.idx);
    return C.some(x => x.idx === +c) || !AN.only19 ? [+c] : [];
  }
  const firstOf = (idx) => CM.S.cats.find(x => x.idx === idx).first;
  const yearOk = (y, ids) => ids.every(i => firstOf(i) <= y + '-01-15');
  const lastY = () => Math.floor(CM.lastMonth() / 12) + 2019;

  async function load() {
    if (AN.loaded) return;
    if (!CM.S.aggDist) CM.S.aggDist = await (await fetch(CM.S.base + 'agg_dist.json')).json();
    try { AN.pop = (await (await fetch(CM.S.base + 'pop_dist.json')).json()); } catch (e) { AN.pop = null; }
    AN.loaded = true;
  }
  const popArr = () => { const p = AN.pop && AN.pop.pop; return p ? CM.S.aggDist.names.map(n => p[n] ?? null) : null; };

  /* total[ano][dist] e mensal[ano][mês0-11] para a seleção */
  function compute() {
    const A = CM.S.aggDist, ids = new Set(catIds()), mL = CM.lastMonth(), endM = mL % 12, nD = A.names.length;
    const y1 = lastY(), years = []; for (let y = 2019; y <= y1; y++) years.push(y);
    const tot = {}, mon = {}, ok = {};
    years.forEach(y => { ok[y] = yearOk(y, [...ids]); tot[y] = new Float64Array(nD); mon[y] = new Float64Array(12); });
    const locI = AN.loc === 'all' ? -1 : +AN.loc;
    for (const [d, c, m, n] of A.rows) {
      if (!ids.has(c)) continue; const y = 2019 + Math.floor(m / 12), mm = m % 12; if (!ok[y]) continue;
      if (AN.span === 'same' && mm > endM) continue;
      tot[y][d] += n; if (locI < 0 || d === locI) mon[y][mm] += n;
    }
    return { years, tot, mon, ok, endM, nD, ids: [...ids], locI };
  }

  function destroy(k) { if (AN.charts[k]) { AN.charts[k].destroy(); AN.charts[k] = null; } }
  function mkChart(k, cfg) { destroy(k); const el = $('#' + k); if (el) AN.charts[k] = new Chart(el, cfg); }

  async function render() {
    const root = $('#tab-anos'); if (!root) return;
    try { await load(); } catch (e) { root.innerHTML = '<p class="note">Não foi possível carregar os dados por distrito.</p>'; return; }
    if (!$('#anLoc')) shell();
    const R = compute(), A = CM.S.aggDist, pa = popArr();
    const avail = R.years.filter(y => R.ok[y]);
    if (!AN.years) AN.years = AN.only19 ? avail : avail.slice(-5);
    AN.years = AN.years.filter(y => R.ok[y]);
    $('#anYears').innerHTML = R.years.map((y, i) => `<label class="chk" style="${R.ok[y] ? '' : 'opacity:.45'}"><input type="checkbox" data-y="${y}" ${AN.years.includes(y) ? 'checked' : ''} ${R.ok[y] ? '' : 'disabled'}> ${y}${y === lastY() && AN.span === 'full' ? '*' : ''}</label>`).join(' ');
    const ys = AN.years.slice().sort(), cs = (y) => YCOL[(y - 2019) % YCOL.length], mut = col();
    const popOf = (d) => (pa ? pa[d] : null);
    const per = AN.unit === 'pop' && pa;
    const locName = R.locI < 0 ? 'Cidade de São Paulo' : A.names[R.locI];
    const locPop = R.locI < 0 ? (pa ? pa.reduce((s, _, i) => s + (popOf(i) || 0), 0) : null) : popOf(R.locI);
    const f = (v) => v == null ? null : (per && locPop ? v / locPop * 1e5 : v);
    const unitTxt = per && locPop ? 'boletins por 100 mil habitantes' : 'boletins';
    const mLbl = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const spanTxt = AN.span === 'same' ? `jan–${mLbl[R.endM]} de cada ano` : 'ano inteiro (o último ano está incompleto*)';

    // 1) barras por ano
    const totals = ys.map(y => f(R.mon[y].reduce((a, b) => a + b, 0)));
    const t0 = totals[0], t1 = totals[totals.length - 1], pc = (a, b) => a ? (b - a) / a * 100 : null, tp = pc(t0, t1);
    const sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v)) + '%';
    $('#anSum').innerHTML = ys.length < 2 ? '<span class="note">Marque pelo menos 2 anos para ver a variação total.</span>' : (tp == null ? '' : `<div style="font-size:12px;color:var(--mut)">${esc(locName)} · ${esc($('#anCat').selectedOptions[0].textContent)} · ${spanTxt}</div><div style="font-size:26px;font-weight:800;margin:2px 0">${tp > 0 ? '▲' : tp < 0 ? '▼' : '■'} ${sgn(tp)}</div><div style="font-size:13px">${tp < 0 ? 'Redução' : tp > 0 ? 'Aumento' : 'Sem variação'} de <b>${ys[0]}</b> (${nf(t0)}) para <b>${ys[ys.length - 1]}</b> (${nf(t1)}) ${unitTxt}.</div>`);
    const lblPlugin = { id: 'anLbl', afterDatasetsDraw(ch) { const c = ch.ctx, ds = ch.getDatasetMeta(0); c.save(); c.textAlign = 'center'; c.fillStyle = mut; c.font = '600 11px system-ui,sans-serif'; ds.data.forEach((b, i) => { const v = totals[i]; if (v == null) return; c.fillText(nf(v), b.x, b.y - (i ? 16 : 5)); if (i && totals[i - 1]) { const d = pc(totals[i - 1], v); c.fillStyle = d < 0 ? '#38bdf8' : '#f97316'; c.fillText((d > 0 ? '▲ +' : '▼ −') + nf(Math.abs(d)) + '%', b.x, b.y - 4); c.fillStyle = mut; } }); c.restore(); } };
    mkChart('anC1', { type: 'bar', data: { labels: ys.map(String), datasets: [{ label: unitTxt, data: totals, backgroundColor: ys.map(cs) }] },
      plugins: [lblPlugin], options: { responsive: true, layout: { padding: { top: 28 } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => { const i = c.dataIndex, v = c.parsed.y, p = i ? totals[i - 1] : null; return `${nf(v)} ${unitTxt}` + (p ? ` (${v >= p ? '+' : ''}${((v - p) / p * 100).toFixed(1)}% vs ${ys[i - 1]})` : ''); } } } }, scales: { x: { ticks: { color: mut } }, y: { ticks: { color: mut }, beginAtZero: true } } } });
    // 2) linhas mês a mês, uma por ano
    mkChart('anC2', { type: 'line', data: { labels: mLbl, datasets: ys.map(y => ({ label: String(y), data: Array.from(R.mon[y], (v, m) => (AN.span === 'same' ? m <= R.endM : (y < lastY() || m <= R.endM)) ? f(v) : null), borderColor: cs(y), backgroundColor: cs(y), tension: .25, pointRadius: 2, spanGaps: false })) },
      options: { responsive: true, interaction: { mode: 'index', intersect: false }, plugins: { legend: { labels: { color: mut, boxWidth: 10 } } }, scales: { x: { ticks: { color: mut } }, y: { ticks: { color: mut }, beginAtZero: true } } } });
    // 3) distritos lado a lado (top 10 do último ano escolhido)
    const yl = ys[ys.length - 1], dv = (d, y) => { const v = R.tot[y][d]; return per && popOf(d) ? v / popOf(d) * 1e5 : v; };
    const order = A.names.map((_, i) => i).filter(d => !per || popOf(d)).sort((a, b) => dv(b, yl) - dv(a, yl)).slice(0, 10);
    mkChart('anC3', { type: 'bar', data: { labels: order.map(d => A.names[d]), datasets: ys.map(y => ({ label: String(y), data: order.map(d => +dv(d, y).toFixed(1)), backgroundColor: cs(y) })) },
      options: { indexAxis: 'y', responsive: true, plugins: { legend: { labels: { color: mut, boxWidth: 10 } } }, scales: { x: { ticks: { color: mut }, beginAtZero: true }, y: { ticks: { color: mut } } } } });
    $('#anC3T').textContent = `10 distritos com mais ${per ? 'boletins por 100 mil hab.' : 'boletins'} em ${yl}, comparados entre os anos escolhidos`;
    // 4) por tipo de crime, ano a ano (para o local escolhido; ignora o filtro de tipo)
    { const cc = {}, endM = R.endM, A2 = CM.S.aggDist, cats = CM.S.cats.filter(c => !c.sensitive && !/(^|_)outros$/.test(c.id)); ys.forEach(y => cc[y] = {});
      for (const [d, c, m, n] of A2.rows) { if (R.locI >= 0 && d !== R.locI) continue; const y = 2019 + Math.floor(m / 12); if (!cc[y]) continue; if (AN.span === 'same' && m % 12 > endM) continue; cc[y][c] = (cc[y][c] || 0) + n; }
      const avail4 = (c, y) => c.first <= y + '-01-15';
      let list = cats.filter(c => ys.some(y => avail4(c, y) && (cc[y][c.idx] || 0) > 0));
      list.sort((a, b) => (cc[yl][b.idx] || 0) - (cc[yl][a.idx] || 0)); list = list.slice(0, 12);
      const short = (t) => t.replace(/ \(.*\)$/, '');
      const box = $('#anC4Box'); if (box) box.style.height = Math.max(280, list.length * (ys.length * 9 + 16)) + 'px';
      // variação % de cada categoria: primeiro ano marcado em que o tipo tem dado -> último ano
      const vr = list.map(c => { const fy = ys.find(y => avail4(c, y)); const a = fy == null ? null : (cc[fy][c.idx] || 0), b = cc[yl][c.idx] || 0; return { c, fy, a, b, pc: fy != null && fy !== yl && a >= 10 ? (b - a) / a * 100 : null }; });
      const sg = (v) => v == null ? '' : ' (' + (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v)) + '%)';
      mkChart('anC4', { type: 'bar', data: { labels: list.map((c, i) => short(c.label) + sg(vr[i].pc)), datasets: ys.map(y => ({ label: String(y), data: list.map(c => avail4(c, y) ? f(cc[y][c.idx] || 0) : null), backgroundColor: cs(y) })) },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: mut, boxWidth: 10 } }, tooltip: { callbacks: { label: (c) => c.parsed.x == null ? `${c.dataset.label}: sem dado aberto da SSP` : `${c.dataset.label}: ${nf(c.parsed.x)} ${unitTxt}` } } }, scales: { x: { ticks: { color: mut }, beginAtZero: true }, y: { ticks: { color: mut } } } } });
      $('#anC4Tbl').innerHTML = `<div class="card" style="overflow:auto"><table><tr><th>Tipo</th>${ys.map(y => `<th>${y}</th>`).join('')}<th>Variação</th></tr>${vr.map(r => `<tr><td>${esc(short(r.c.label))}</td>${ys.map(y => `<td>${avail4(r.c, y) ? nf(f(cc[y][r.c.idx] || 0)) : '—'}</td>`).join('')}<td><b>${r.pc == null ? '—' : (r.pc > 0 ? '▲ +' : r.pc < 0 ? '▼ −' : '■ ') + nf(Math.abs(r.pc)) + '%'}</b>${r.pc != null ? `<br><small>${r.fy}→${yl}</small>` : ''}</td></tr>`).join('')}</table></div><p class="note">Variação = do primeiro ano marcado em que a SSP publica o tipo até ${yl}. “—” = sem dado aberto, ou menos de 10 boletins na base (percentual instável).</p>`;
      AN.tbl4 = { title: `Por tipo de crime — ${locName}`, header: ['Tipo', ...ys.map(String), 'Variação %'], rows: vr.map(r => [short(r.c.label), ...ys.map(y => avail4(r.c, y) ? +f(cc[y][r.c.idx] || 0).toFixed(1) : ''), r.pc == null ? '' : +r.pc.toFixed(1)]) };
      $('#anC4T').textContent = `${locName}: os 12 tipos com mais boletins em ${yl}, ano a ano (${spanTxt}); sem as categorias genéricas “outros / sem detalhe”. Barra ausente = a SSP não publica aquele tipo naquele ano (não é zero).`; }
    // tabela distritos × anos
    const rows = A.names.map((n, d) => { const vals = ys.map(y => +dv(d, y).toFixed(1)); const a = vals[0], b = vals[vals.length - 1]; return [n, ...vals, a ? +((b - a) / a * 100).toFixed(1) : null]; }).filter(r => r.slice(1, -1).some(v => v > 0));
    rows.sort((a, b) => b[b.length - 2] - a[a.length - 2]);
    const hdr = ['Distrito', ...ys.map(String), `Var. % ${ys[0]}→${yl}`];
    $('#anTbl').innerHTML = `<div class="card" style="max-height:340px;overflow:auto"><table><tr>${hdr.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr><td>${esc(r[0])}</td>${r.slice(1, -1).map(v => `<td>${nf(v)}</td>`).join('')}<td>${r[r.length - 1] == null ? '—' : (r[r.length - 1] > 0 ? '+' : '') + nf(r[r.length - 1]) + '%'}</td></tr>`).join('')}</table></div>`;
    try { paintMap(R, ys, spanTxt); } catch (e) { console.warn('anos paint', e); AN.retry = (AN.retry || 0) + 1; if (AN.retry < 4) setTimeout(render, 1200); }
    P.table = { title: `Comparação por ano — ${$('#anCat').selectedOptions[0].textContent} (${spanTxt}, ${unitTxt})`, header: hdr, rows: rows.map(r => r.map(v => v == null ? '' : v)) };
    const skipped = R.years.filter(y => !R.ok[y]); const none = !R.ids.length;
    $('#anNote').innerHTML = [none ? 'Este tipo não tem dados desde 2019: desmarque “Só tipos com dados desde 2019” ou escolha outro tipo.' : '', `Período comparado: <b>${spanTxt}</b>. Local dos gráficos 1 e 2: <b>${esc(locName)}</b>.`,
      skipped.length ? `Anos em branco (${skipped.join(', ')}): pelo menos uma categoria escolhida só tem dados da SSP-SP a partir de 2022 (feminicídio, só desde mai/2024). Antes de 2022 existem apenas celular, veículo, homicídio doloso e latrocínio; escolha um deles para ver 2019–2021.` : '',
      per && !locPop ? '' : '', 'Ruptura de série: a SSP trocou o sistema de registro (R.D.O. → S.P.J.) entre 2022 e 2023; diferenças nesse ano podem refletir o sistema. “Menos boletins” não significa mais segurança.',
      per ? 'Por 100 mil habitantes usa a população do Censo 2022 (IBGE) fixa em todos os anos.' : ''].filter(Boolean).join('<br>');
  }


  /* clique no mapa (com a aba Anos aberta) escolhe o distrito */
  const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const inGeom = (g, x, y) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(poly => inRing(poly[0], x, y) && !poly.slice(1).some(h => inRing(h, x, y)));
  function distAt(lng, lat) { const F_ = CM.S.dist.features; for (let i = 0; i < F_.length; i++) if (inGeom(F_[i].geometry, lng, lat)) return i; return -1; }
  function mark() {
    const m = ST.map; if (!m) return; const f = AN.loc === 'all' ? null : CM.S.dist.features[+AN.loc];
    const data = { type: 'FeatureCollection', features: f ? [{ type: 'Feature', geometry: f.geometry, properties: {} }] : [] };
    if (!m.getSource('anos-sel')) { if (!m.isStyleLoaded()) return; m.addSource('anos-sel', { type: 'geojson', data }); m.addLayer({ id: 'anos-sel-line', type: 'line', source: 'anos-sel', paint: { 'line-color': '#ffffff', 'line-width': 3.5 } }); m.addLayer({ id: 'anos-sel-line2', type: 'line', source: 'anos-sel', paint: { 'line-color': '#8b5cf6', 'line-width': 1.8 } }); }
    else m.getSource('anos-sel').setData(data);
  }
  function pick(e) {
    if (P.tab !== 'anos' || !AN.loaded) return; const d = distAt(e.lngLat.lng, e.lngLat.lat);
    if (d < 0) { toast('Clique dentro de um distrito do município de São Paulo.'); return; }
    AN.loc = String(d); const sel = $('#anLoc'); if (sel) sel.value = AN.loc; mark(); render(); toast('Gráficos: distrito ' + CM.S.aggDist.names[d]);
  }

  /* colore os 96 distritos pela variação % entre o primeiro e o último ano marcados (mesma legenda dos Rankings) */
  function paintMap(R, ys, spanTxt) {
    if (!window.rankMap) return;
    if (!AN.paint || ys.length < 2 || P.tab !== 'anos') { if (AN.painted) { window.rankMap(null); AN.painted = false; } return; }
    const a = ys[0], b = ys[ys.length - 1], A = CM.S.aggDist, MINB = 50, name = $('#anCat').selectedOptions[0].textContent;
    const vals = A.names.map((_, d) => { const x = R.tot[a][d], y = R.tot[b][d]; return x >= MINB ? (y - x) / x * 100 : NaN; });
    const fm = (v) => v.toLocaleString('pt-BR');
    window.rankMap({ title: `Variação ${a}→${b} — ${name}`, unit: `% de variação nos boletins (${spanTxt}); verde = caiu mais, vermelho = subiu mais`, vals, edges: [-50, -40, -30, -20, -10, 0, 10, 25], fmt: window.rankMapFmt.pct,
      noData: `menos de ${MINB} boletins em ${a}`, note: 'Menos boletins registrados não significa mais segurança (subnotificação, mudança de sistema da SSP em 2022–2023, população flutuante).',
      extra: (i) => `Boletins: <b>${fm(R.tot[a][i])}</b> (${a}) → <b>${fm(R.tot[b][i])}</b> (${b})<br>` });
    AN.painted = true;
  }

  function shell() {
    const C = CM.S.cats.filter(c => !c.sensitive);
    $('#tab-anos').innerHTML = `<h3>Comparar anos</h3><p class="note" style="margin-top:0">Dica: com esta aba aberta, <b>clique num distrito no mapa</b> para ver os gráficos dele.</p>
     <div class="row" style="margin-top:0"><select id="anLoc"><option value="all">Cidade toda</option>${CM.S.aggDist.names.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select>
     <select id="anCat"><option value="g:roubo">Todos os roubos</option><option value="g:furto">Todos os furtos</option><option value="all">Todos os tipos</option>${C.map(c => `<option value="${c.idx}">${esc(c.label)}</option>`).join('')}</select></div>
     <div class="row"><select id="anSpan"><option value="same">Mesmo intervalo de meses (comparação justa)</option><option value="full">Ano inteiro</option></select>
     <select id="anUnit"><option value="abs">Nº de boletins</option><option value="pop">Por 100 mil habitantes</option></select></div>
     <label class="chk" style="display:block;margin:6px 0"><input type="checkbox" id="anOnly19"> Só tipos com dados desde 2019 (celular, veículo, homicídio doloso, latrocínio): libera 2019–2021 também em “todos os roubos/furtos”</label>
     <label class="chk" style="display:block;margin:6px 0"><input type="checkbox" id="anPaint" checked> <b>Colorir os distritos no mapa</b> pela variação entre o primeiro e o último ano marcados (verde = caiu mais, vermelho = subiu mais)</label>
     <div class="btns" id="anYears"></div>
     <h4>1. Total por ano</h4><div class="card" id="anSum"></div><div class="card"><canvas id="anC1" height="180"></canvas></div>
     <h4>2. Mês a mês, um traço por ano</h4><div class="card"><canvas id="anC2" height="200"></canvas></div>
     <h4>3. Distritos</h4><p class="note" id="anC3T"></p><div class="card"><canvas id="anC3" height="260"></canvas></div>
     <h4>4. Por tipo de crime, ano a ano</h4><p class="note" id="anC4T"></p><div class="card" id="anC4Box" style="position:relative"><canvas id="anC4"></canvas></div><div id="anC4Tbl"></div>
     <h4>Tabela distrito × ano</h4><div id="anTbl"></div><p class="note" id="anNote"></p>`;
    $('#anLoc').onchange = (e) => { AN.loc = e.target.value; mark(); render(); }; $('#anCat').onchange = (e) => { AN.cat = e.target.value; AN.years = null; render(); };
    $('#anOnly19').onchange = (e) => { AN.only19 = e.target.checked; AN.years = null; render(); }; $('#anPaint').onchange = (e) => { AN.paint = e.target.checked; render(); }; $('#anSpan').onchange = (e) => { AN.span = e.target.value; render(); }; $('#anUnit').onchange = (e) => { AN.unit = e.target.value; render(); };
    $('#anYears').onchange = (e) => { const y = +e.target.dataset.y; if (!y) return; AN.years = e.target.checked ? [...new Set([...AN.years, y])] : AN.years.filter(v => v !== y); if (!AN.years.length) AN.years = [y]; render(); };
  }

  window.initAnos = function () {
    const tabs = $('#tabs'); if (!tabs || tabs.querySelector('[data-t=anos]')) return;
    (tabs.querySelector('[data-t=evo]') || tabs.firstElementChild).insertAdjacentHTML('afterend', '<button data-t="anos">Anos</button>');
    const anchor = $('#tab-evo') || $('#tab-cmpT'); if (anchor && !$('#tab-anos')) anchor.insertAdjacentHTML('afterend', '<div id="tab-anos" class="tab"></div>');
    tabs.querySelector('[data-t=anos]').addEventListener('click', () => { if (window.openTab) openTab('anos'); });
    const pt = window.onTab; window.onTab = (t) => { pt?.(t); if (t !== 'anos' && AN.painted) { window.rankMap?.(null); AN.painted = false; } if (t === 'anos') { render(); mark(); } const m = ST.map; if (m && m.getLayer('anos-sel-line')) ['anos-sel-line', 'anos-sel-line2'].forEach(id => m.setLayoutProperty(id, 'visibility', t === 'anos' ? 'visible' : 'none')); };
    ST.map.on('click', pick);
    const oad = window.addDrawLayers; window.addDrawLayers = function () { oad?.(); try { mark(); } catch (e) { /* estilo ainda carregando */ } };
  };
  window.__anos = { AN, compute };
})();
