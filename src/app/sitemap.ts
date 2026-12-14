import type { MetadataRoute } from 'next'
import { createServiceClient } from '@/lib/supabase'
import { urlPublica } from '@/lib/sitio'
import { RUBROS_DEL_PRODUCTO } from '@/lib/producto-rubros'

/**
 * sitemap.xml: la página del producto, la de cada rubro (/para/...), sus páginas
 * legales y la página de cada local ACTIVO (las muestras no van a Google). Se arma en cada pedido: un local
 * que se activa aparece solo.
 *
 * La lista de locales activos se lee con la llave del servidor (la tabla de
 * locales no la ve un visitante), pero de acá sale solo su dirección: es
 * pública, está en su página.
 */
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = urlPublica() ?? ''
  const fijas: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'weekly', priority: 1 },
    // La página del producto para cada rubro (14/12/2026).
    ...RUBROS_DEL_PRODUCTO.map((r) => ({ url: `${base}/para/${r.ruta}`, changeFrequency: 'weekly' as const, priority: 0.9 })),
    ...['/terminos', '/privacidad', '/arrepentimiento', '/baja'].map((ruta) => ({ url: `${base}${ruta}`, changeFrequency: 'monthly' as const, priority: 0.3 })),
  ]
  try {
    const { data, error } = await createServiceClient()
      .from('locales')
      .select('slug, activado_en')
      .eq('estado', 'activo')
      .order('activado_en', { ascending: true })
    if (error) throw new Error(error.message)
    const locales: MetadataRoute.Sitemap = (data ?? []).flatMap((l) => [
      { url: `${base}/${l.slug}`, lastModified: l.activado_en ? new Date(l.activado_en) : undefined, changeFrequency: 'weekly' as const, priority: 0.8 },
      { url: `${base}/${l.slug}/reservar`, changeFrequency: 'weekly' as const, priority: 0.6 },
    ])
    return [...fijas, ...locales]
  } catch (err) {
    // Sin la lista de locales, el sitemap sale igual con lo fijo.
    console.error('[sitemap] No se pudo leer la lista de locales activos:', err instanceof Error ? err.message : err)
    return fijas
  }
}
