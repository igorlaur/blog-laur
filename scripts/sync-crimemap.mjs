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
const title = 'Mapa da Criminalidade em São Paulo — SP CrimeMap'
const description =
  'Mapa interativo de roubos, furtos e outras ocorrências registradas em São Paulo por distrito, ano e tipo de crime, com dados abertos da SSP-SP.'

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
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://blog.laur.com.br/images/crimemap.jpg">`)
replace(/<meta name="claude:search"[^>]*>\r?\n/, '')
replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${description}">`)
replace(/<div class="tools">/, `<div class="tools">
    <a class="ib" href="${article}" title="Artigo: como usar o mapa" aria-label="Artigo sobre o mapa" style="display:grid;place-items:center;text-decoration:none">📰</a>`)

// As abas do painel passam de uma linha e ficavam cortadas pelo botão de fechar.
replace(/<\/head>/, '<style>.tabs{flex-wrap:wrap;padding-right:44px}@media(max-width:600px){#btnFull{display:none}}</style>\n</head>')

fs.writeFileSync(indexPath, html)
console.log('SP CrimeMap copiado para public/crimemap')
