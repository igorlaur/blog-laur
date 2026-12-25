// QA dos artigos. Roda antes do build (npm run qa); erro impede a publicação.
// O que o script não enxerga (se a foto combina com o texto) é registrado em
// scripts/qa/fotos-revisadas.json depois de alguém abrir a foto e conferir.
import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'

const POSTS = 'src/content/posts'
const lerJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const creditos = lerJson('scripts/qa/creditos.json')
const revisadas = lerJson('scripts/qa/fotos-revisadas.json')

const PARADAS = new Set(
  ('a o as os um uma de da do das dos em no na nos nas e ou que se com como para por mais menos sua seu ' +
    'sobre entre ate quem voce veja conheca entenda qual quais quanto isso esta sao ser vai muito todo toda').split(' ')
)
const normalizar = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
// Radical curto para "estações" e "estação" contarem como a mesma palavra.
const palavras = (t) =>
  [...new Set((normalizar(t).match(/[a-z0-9]{3,}/g) ?? []).filter((p) => !PARADAS.has(p)).map((p) => p.slice(0, 5)))]
const cobertura = (frase, corpo) => {
  const chaves = palavras(frase)
  const noCorpo = new Set(palavras(corpo))
  return chaves.length ? chaves.filter((p) => noCorpo.has(p)).length / chaves.length : 1
}

const erros = []
const avisos = []

async function conferirArquivo(slug, src) {
  if (/^https?:/.test(src)) {
    try {
      const r = await fetch(src, { method: 'HEAD', signal: AbortSignal.timeout(10000) })
      if (r.status === 404 || r.status === 410) erros.push(`${slug}: foto quebrada (${r.status}) ${src}`)
      else if (!r.ok) avisos.push(`${slug}: foto respondeu ${r.status} ${src}`)
    } catch {
      avisos.push(`${slug}: não deu para conferir a foto remota ${src}`)
    }
    return
  }
  const arquivo = path.join('public', src)
  if (!fs.existsSync(arquivo)) return erros.push(`${slug}: arquivo de foto não existe ${src}`)
  const kb = Math.round(fs.statSync(arquivo).size / 1024)
  if (kb > 500) erros.push(`${slug}: foto com ${kb} KB (máximo 500) ${src}`)
  else if (kb > 250) avisos.push(`${slug}: foto pesada, ${kb} KB ${src}`)
}

const arquivos = fs.readdirSync(POSTS).filter((f) => /\.mdx?$/.test(f))

for (const nome of arquivos) {
  const slug = nome.replace(/\.mdx?$/, '')
  const { data, content } = matter(fs.readFileSync(path.join(POSTS, nome), 'utf8'))

  for (const campo of ['title', 'description', 'date', 'category']) {
    if (!data[campo]) erros.push(`${slug}: falta "${campo}" no cabeçalho`)
  }

  const noTexto = [...content.matchAll(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g)].map((m) => ({ alt: m[1], src: m[2] }))
  if (!data.image) erros.push(`${slug}: sem foto de capa`)
  if (noTexto.length === 0) erros.push(`${slug}: sem nenhuma foto no meio do texto`)

  for (const { alt, src } of noTexto) {
    if (alt.trim().length < 12) erros.push(`${slug}: texto alternativo ausente ou curto em ${src}`)
    const credito = creditos[src]
    if (credito && !content.includes(credito.fonte)) erros.push(`${slug}: falta o crédito na legenda de ${src}`)
  }
  if (data.image && creditos[data.image] && !data.imageCredit) erros.push(`${slug}: falta imageCredit na capa`)

  for (const src of new Set([data.image, ...noTexto.map((i) => i.src)].filter(Boolean))) {
    await conferirArquivo(slug, src)
    if (!revisadas[slug]?.[src]) {
      erros.push(`${slug}: foto sem revisão de correlação ${src} (abrir a foto e registrar em scripts/qa/fotos-revisadas.json)`)
    }
  }

  // Título e descrição precisam falar do mesmo assunto que o texto.
  const corpo = content.replace(/^# .*$/m, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  const titulo = cobertura(data.title ?? '', corpo)
  const descricao = cobertura(data.description ?? '', corpo)
  if (titulo < 0.4) erros.push(`${slug}: o texto quase não fala do que o título promete (${Math.round(titulo * 100)}%)`)
  else if (titulo < 0.6) avisos.push(`${slug}: só ${Math.round(titulo * 100)}% das palavras do título aparecem no texto`)
  if (descricao < 0.5) avisos.push(`${slug}: só ${Math.round(descricao * 100)}% das palavras da descrição aparecem no texto`)

  if (/^# /m.test(content)) avisos.push(`${slug}: texto repete um título H1 (a página já tem um)`)
  const total = corpo.split(/\s+/).filter(Boolean).length
  if (total < 500) avisos.push(`${slug}: texto curto (${total} palavras)`)
}

for (const a of avisos) console.log(`aviso  ${a}`)
for (const e of erros) console.log(`ERRO   ${e}`)
console.log(`\nQA: ${arquivos.length} artigos, ${erros.length} erros, ${avisos.length} avisos`)
if (erros.length) process.exitCode = 1
