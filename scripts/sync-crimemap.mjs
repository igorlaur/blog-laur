// Copia o SP CrimeMap para public/crimemap e ajusta o index.html para rodar em /crimemap.
// Uso: node scripts/sync-crimemap.mjs "<pasta public do projeto crimemap>"
import fs from 'node:fs'
import path from 'node:path'

const source = process.argv[2]
if (!source || !fs.existsSync(path.join(source, 'index.html'))) {
  console.error('Informe a pasta "public" do projeto crimemap.')
  process.exit(1)
}

const target = path.join(process.cwd(), 'public', 'crimemap')
const article = '/posts/mapa-criminalidade-sao-paulo'
const url = 'https://blog.laur.com.br/crimemap'
// Números do distrito do Butantã, calculados dos dados (mesmos meses em todos os anos).
const read = (name) => JSON.parse(fs.readFileSync(path.join(source, 'data', name), 'utf8'))
const meta = read('meta.json')
const agg = read('agg_dist.json')
const district = agg.names.indexOf('Butantã')
const [year, month] = meta.last_day.split('-').map(Number)
const months = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const categories = new Map(meta.cats.map((c) => [c.idx, c]))

function count(y, test) {
  let total = 0
  for (const [d, c, m, n] of agg.rows) {
    const category = categories.get(c)
    // Celular se sobrepõe a roubo/furto e não é somado; crimes sexuais ficam fora.
    if (d === district && !category.obj && !category.sensitive && 2019 + Math.floor(m / 12) === y && m % 12 < month && test(category.id)) total += n
  }
  return total
}

const number = (n) => n.toLocaleString('pt-BR')
const percent = (before, now) => ((now - before) / before) * 100
const signed = (p) => `${p < 0 ? '▼' : '▲'} ${Math.abs(p).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`

function stat(label, test) {
  const before = count(2022, test)
  const now = count(year, test)
  const p = percent(before, now)
  return { label, before, now, p, html: `<div><dt>${label}</dt><dd class="${p < 0 ? 'down' : 'up'}">${signed(p)}</dd><small>${number(before)} → ${number(now)}</small></div>` }
}

const robbery = stat('Roubos', (id) => id.startsWith('roubo_'))
const walking = stat('Roubo a pedestre', (id) => id === 'roubo_pedestre')
const car = stat('Roubo de veículo', (id) => id === 'roubo_veiculo')
const period = `janeiro a ${months[month - 1]}`
const change = (p) => `${p < 0 ? 'caíram' : 'subiram'} ${Math.abs(p).toFixed(0)}%`

// Painel de roubos do artigo (src/components/PainelRoubos.tsx).
const types = [
  ['Roubo de veículo', 'roubo_veiculo'],
  ['Roubo no interior de veículo', 'roubo_interior_veiculo'],
  ['Roubo a comércio', 'roubo_comercio'],
  ['Roubo a pedestre', 'roubo_pedestre'],
  ['Outros roubos', 'roubo_outros'],
]
const panel = {
  periodo: `janeiro a ${months[month - 1]}`,
  anos: Array.from({ length: year - 2021 }, (_, i) => ({ ano: 2022 + i, total: count(2022 + i, (id) => id.startsWith('roubo_')) })),
  tipos: types.map(([nome, key]) => ({ nome, de: count(2022, (id) => id === key), para: count(year, (id) => id === key) })),
}
fs.writeFileSync(path.join('src', 'data', 'roubos-butanta.json'), JSON.stringify(panel, null, 2) + '\n')

const title = 'Criminalidade no Butantã: mapa de roubos e furtos'
const description = `No distrito do Butantã, os roubos registrados ${change(robbery.p)} entre 2022 e ${year} (${period}). Veja o mapa com dados da SSP-SP.`
const image = 'https://blog.laur.com.br/images/mapa-do-crime-butanta-roubos.jpg'

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: title,
  alternateName: 'SP Mapa do Crime',
  url,
  description,
  image,
  inLanguage: 'pt-BR',
  applicationCategory: 'ReferenceApplication',
  operatingSystem: 'Web',
  isAccessibleForFree: true,
  dateModified: meta.generated,
  publisher: { '@type': 'Organization', name: 'Blog Laur', url: 'https://blog.laur.com.br' },
  spatialCoverage: { '@type': 'Place', name: 'Butantã, São Paulo, SP, Brasil' },
  isBasedOn: 'https://www.ssp.sp.gov.br/estatistica/consultas',
}

const card = `<section id="btCard" class="bt-card" aria-label="Criminalidade no Butantã">
  <button id="btClose" aria-label="Recolher quadro">✕</button>
  <button id="btOpen">Ver números do Butantã</button>
  <h1>Roubos no distrito do Butantã</h1>
  <p>Roubos registrados de ${period}: ${year} comparado com 2022.</p>
  <dl>${robbery.html}${walking.html}${car.html}</dl>
  <small>Menos boletins não significa mais segurança. A SSP trocou o sistema de registro entre 2022 e 2023.</small>
  <div class="bt-actions"><button id="btCity">Ver a cidade toda</button><a href="${article}">Ler a análise completa</a></div>
</section>`

fs.rmSync(target, { recursive: true, force: true })
fs.cpSync(source, target, {
  recursive: true,
  filter: (file) => !/^config(\.example)?\.js$/.test(path.basename(file)),
})

const indexPath = path.join(target, 'index.html')
let html = fs.readFileSync(indexPath, 'utf8')

function replace(pattern, value) {
  if (!pattern.test(html)) throw new Error(`Trecho não encontrado no index.html: ${pattern}`)
  html = html.replace(pattern, value)
}

replace(/<meta charset="utf-8">/, '<meta charset="utf-8">\n<base href="/crimemap/">')
replace(/<title>[^<]*<\/title>/, `<title>${title}</title>
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="geo.region" content="BR-SP">
<meta name="geo.placename" content="Butantã, São Paulo">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="Blog Laur">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`)
replace(/<meta name="claude:search"[^>]*>\r?\n/, '')
replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${description}">`)
replace(/<div class="tools">/, `<div class="tools">
    <a class="ib" href="${article}" title="Artigo: como usar o mapa" aria-label="Artigo sobre o mapa" style="display:grid;place-items:center;text-decoration:none">📰</a>`)

fs.copyFileSync(path.join('scripts', 'crimemap', 'butanta.js'), path.join(target, 'js', 'butanta.js'))
fs.copyFileSync(path.join('scripts', 'crimemap', 'butanta.css'), path.join(target, 'css', 'butanta.css'))
replace(/<link rel="icon"[^>]*>/, '<link rel="icon" href="/favicon.ico">')
replace(/<\/head>/, '<link href="css/butanta.css" rel="stylesheet">\n</head>')
replace(/<\/body>/, `${card}\n<script src="js/butanta.js"></script>\n</body>`)

fs.writeFileSync(indexPath, html)

// Nome em português usado no blog (o endereço /crimemap continua o mesmo).
for (const entry of fs.readdirSync(target, { recursive: true })) {
  if (!/\.(html|js|css)$/.test(entry) || entry.startsWith('vendor')) continue
  const file = path.join(target, entry)
  const text = fs.readFileSync(file, 'utf8')
  if (text.includes('SP CrimeMap')) fs.writeFileSync(file, text.replaceAll('SP CrimeMap', 'SP Mapa do Crime'))
}
console.log('SP CrimeMap copiado para public/crimemap')
console.log(description)
