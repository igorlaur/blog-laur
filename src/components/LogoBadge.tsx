import Image from 'next/image'

// PNG transparente; as partes brancas do original foram pintadas de azul-marinho para fundo claro.
export default function LogoBadge({ dark = false }: { dark?: boolean }) {
  return (
    <Image
      src={dark ? '/images/logo-laur-escuro.png' : '/images/logo-laur.png'}
      alt="Laur Kitnets"
      width={58}
      height={48}
      className="flex-shrink-0"
      unoptimized
      loading={dark ? 'lazy' : 'eager'}
    />
  )
}
