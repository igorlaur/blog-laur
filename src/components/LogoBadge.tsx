import Image from 'next/image'

// O logotipo tem letras brancas, por isso vai sobre fundo escuro.
export default function LogoBadge() {
  return (
    <span className="flex h-12 w-14 flex-shrink-0 items-center justify-center rounded-lg bg-slate-900 p-1">
      <Image src="/images/logo-laur.png" alt="Laur Kitnets" width={52} height={44} />
    </span>
  )
}
