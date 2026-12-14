/**
 * src/lib/local-metadata.ts
 *
 * Lo que leen Google y WhatsApp de una página pública de un local: el título,
 * la descripción, su dirección canónica (canonical y og:url) y la tarjeta para
 * compartir. La imagen la dibuja app/[local]/opengraph-image.tsx.
 *
 * Next junta la metadata de cada nivel "por arriba": si una página define
 * openGraph, pisa entero el del layout, imagen incluida. Por eso las páginas
 * que tienen su propia dirección (reservar, tienda) arman la tarjeta completa
 * con esta función, y nombran la imagen del local a mano.
 */

import type { Metadata } from 'next'
import type { LocalPublico } from '@/lib/local-datos'

/** "Roble | Barbería en Mataderos" */
export function tituloDelLocal(local: LocalPublico): string {
  const lugar = local.ciudad ? ` en ${local.ciudad}` : ''
  return `${local.nombre} | ${local.palabras.negocio}${lugar}`
}

export function descripcionDelLocal(local: LocalPublico): string {
  return local.descripcion || `Reservá tu turno online en ${local.nombre}.`
}

type Opciones = {
  /** La parte de la dirección después del local: '' (su página), '/reservar', '/tienda'. */
  ruta?: string
  titulo?: string
  descripcion?: string
}

export function metadataDelLocal(local: LocalPublico, { ruta = '', titulo, descripcion }: Opciones = {}): Metadata {
  const url = `/${local.slug}${ruta}`
  const title = titulo ?? tituloDelLocal(local)
  const description = descripcion ?? descripcionDelLocal(local)
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      locale: 'es_AR',
      siteName: local.nombre,
      title,
      description,
      url,
      // En su página la suma Next sola (el archivo opengraph-image del local). En las de más
      // adentro hay que nombrarla: si no, la tarjeta de esa página queda sin imagen.
      ...(ruta && {
        images: [{ url: `/${local.slug}/opengraph-image`, width: 1200, height: 630, alt: local.nombre }],
      }),
    },
    twitter: { card: 'summary_large_image' },
  }
}
