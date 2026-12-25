export const SITE_URL = 'https://blog.laur.com.br'

// O idioma padrão (pt) não leva prefixo (localePrefix: 'as-needed'): /pt/... redireciona.
export function localeUrl(locale: string, path = '') {
  const prefix = locale === 'pt' ? '' : `/${locale}`
  return `${SITE_URL}${prefix}${path}` || SITE_URL
}

// Páginas que definem openGraph substituem o do layout, então precisam repetir a imagem.
export const OG_IMAGES = [
  { url: '/og-default.png', width: 1200, height: 630, alt: 'Blog Laur — Butantã, São Paulo' },
]
