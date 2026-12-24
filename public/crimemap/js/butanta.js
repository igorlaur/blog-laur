// Camada do Blog Laur sobre o SP Mapa do Crime: nomes em português e distrito do Butantã como visão padrão.
(() => {
  const hadView = location.hash.length > 1
  let on = true

  // O mapa-base usa name_en; troca pelo nome em português.
  const tune = window.tuneStyle
  window.tuneStyle = (style, theme) => {
    for (const layer of style.layers) {
      const field = layer.layout?.['text-field']
      if (field && JSON.stringify(field).includes('name_en')) layer.layout['text-field'] = ['coalesce', ['get', 'name:pt'], ['get', 'name']]
    }
    return tune(style, theme)
  }

  const rings = () => {
    const feature = CM.S.dist.features.find((f) => f.properties.name === 'Butantã')
    const g = feature.geometry
    return g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0])
  }

  function draw() {
    const map = ST.map
    if (!map.getSource('bt-mask')) {
      const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]
      map.addSource('bt-mask', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [world, ...rings()] } } })
      map.addSource('bt-line', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: rings() } } })
      map.addLayer({ id: 'bt-mask', type: 'fill', source: 'bt-mask', paint: { 'fill-color': '#05070f', 'fill-opacity': 0.68 } })
      map.addLayer({ id: 'bt-line', type: 'line', source: 'bt-line', layout: { 'line-join': 'round' }, paint: { 'line-color': '#f0abfc', 'line-width': 3.5 } })
    }
    for (const id of ['bt-mask', 'bt-line']) {
      map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
      map.moveLayer(id)
    }
  }

  function fit() {
    const points = rings().flat()
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    const wide = window.innerWidth > 900
    ST.map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], {
      padding: wide ? { top: 170, bottom: 250, left: 350, right: 40 } : { top: 140, bottom: 290, left: 20, right: 20 },
      duration: 0,
    })
  }

  const titles = { '.maplibregl-ctrl-zoom-in': 'Aproximar', '.maplibregl-ctrl-zoom-out': 'Afastar', '.maplibregl-ctrl-compass': 'Voltar ao norte', '.maplibregl-ctrl-attrib-button': 'Créditos do mapa' }

  const timer = setInterval(() => {
    if (typeof ST === 'undefined' || !ST.map || !ST.styleOk || typeof CM === 'undefined' || !CM.S?.dist) return
    clearInterval(timer)
    // A visão padrão é o distrito; o painel lateral fica fechado para não cobri-lo.
    if (!hadView) { document.getElementById('panel').classList.add('hide'); fit() }
    draw()
    ST.map.on('style.load', () => setTimeout(draw, 300))
    ST.map.on('idle', () => {
      const top = ST.map.getStyle().layers.at(-1)?.id
      if (on && top !== 'bt-line') draw()
    })
    for (const [selector, text] of Object.entries(titles)) {
      const el = document.querySelector(selector)
      if (el) { el.title = text; el.setAttribute('aria-label', text) }
    }
    const toggle = document.getElementById('btCity')
    toggle.onclick = () => {
      on = !on
      draw()
      if (on) fit()
      else ST.map.easeTo({ center: [-46.64, -23.58], zoom: 10.4 })
      toggle.textContent = on ? 'Ver a cidade toda' : 'Voltar ao Butantã'
    }
    document.getElementById('btClose').onclick = () => document.getElementById('btCard').classList.add('min')
    document.getElementById('btOpen').onclick = () => document.getElementById('btCard').classList.remove('min')
  }, 250)
})()
