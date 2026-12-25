import { localeUrl, OG_IMAGES } from '@/lib/url'
import { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

interface ContatoLayoutProps {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: ContatoLayoutProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations('contact')
  const title = t('title')
  const description = t('description')
  const url = localeUrl(locale, `/contato`)

  return {
    title,
    description,
    openGraph: { title, description, url, type: 'website', images: OG_IMAGES },
    alternates: {
      canonical: url,
      languages: {
        pt: localeUrl('pt', '/contato'),
        en: localeUrl('en', '/contato'),
        es: localeUrl('es', '/contato'),
      },
    },
  }
}

export default function ContatoLayout({ children }: ContatoLayoutProps) {
  return <>{children}</>
}
