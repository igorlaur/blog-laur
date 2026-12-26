import dados from '@/data/roubos-butanta.json'

// Painel do artigo sobre o mapa do crime. Dados gerados por scripts/sync-crimemap.mjs.
const pct = (de: number, para: number) =>
  `${Math.abs((1 - para / de) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`

export default function PainelRoubos() {
  const primeiro = dados.anos[0]
  const ultimo = dados.anos[dados.anos.length - 1]
  const seta = (de: number, para: number) => (para <= de ? '▼' : '▲')

  return (
    <section aria-label="Painel de roubos no Butantã" className="mb-10 rounded-2xl bg-slate-900 p-6 text-white">
      <p className="text-sm font-semibold uppercase tracking-wide text-slate-400">Roubos registrados no distrito do Butantã</p>
      <p className="mt-2 text-6xl font-bold text-green-400">{seta(primeiro.total, ultimo.total)} {pct(primeiro.total, ultimo.total)}</p>
      <p className="mt-1 text-slate-300">
        de {primeiro.ano} para {ultimo.ano}, de {dados.periodo}
      </p>

      <h2 className="mt-8 text-base font-semibold">Ano a ano, em relação a {primeiro.ano}</h2>
      <div className="mt-3 space-y-2">
        {dados.anos.slice(1).map((a) => (
          <div key={a.ano} className="flex items-center gap-3">
            <span className="w-12 shrink-0 text-sm text-slate-300">{a.ano}</span>
            <div className="h-6 flex-1 rounded bg-slate-800">
              <div className="h-6 rounded bg-green-500" style={{ width: `${Math.max(2, (1 - a.total / primeiro.total) * 100)}%` }} />
            </div>
            <span className="w-20 shrink-0 text-right text-sm font-semibold">
              {seta(primeiro.total, a.total)} {pct(primeiro.total, a.total)}
            </span>
          </div>
        ))}
      </div>

      <h2 className="mt-8 text-base font-semibold">Por tipo de roubo, {primeiro.ano} a {ultimo.ano}</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {dados.tipos.map((tipo) => (
          <div key={tipo.nome} className="rounded-xl bg-slate-800 p-3">
            <p className="text-2xl font-bold text-green-400">{seta(tipo.de, tipo.para)} {pct(tipo.de, tipo.para)}</p>
            <p className="text-sm text-slate-300">{tipo.nome}</p>
          </div>
        ))}
      </div>

      <p className="mt-6 text-xs text-slate-400">
        Fonte: boletins abertos da SSP-SP. Base: {primeiro.total.toLocaleString('pt-BR')} roubos em {primeiro.ano} e{' '}
        {ultimo.total.toLocaleString('pt-BR')} em {ultimo.ano}. Menos boletins não significa mais segurança, e a SSP trocou o sistema de
        registro entre 2022 e 2023.
      </p>
    </section>
  )
}
