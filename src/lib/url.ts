export const SITE_URL = 'https://blog.laur.com.br'

// O idioma padrão (pt) não leva prefixo (localePrefix: 'as-needed'): /pt/... redireciona.
export function localeUrl(locale: string, path = '') {
  const prefix = locale === 'pt' ? '' : `/${locale}`
  return `${SITE_URL}${prefix}${path}` || SITE_URL
}
