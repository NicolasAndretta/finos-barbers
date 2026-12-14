/**
 * src/app/(producto)/page.tsx — la página de Retoque, en "/": todos los rubros.
 *
 * Cada rubro tiene además la suya, en /para/<rubro>. La página es la misma
 * (src/components/producto/PaginaDelProducto.tsx): cambia lo que dice arriba.
 */

import type { Metadata } from 'next'
import { PaginaDelProducto } from '@/components/producto/PaginaDelProducto'
import { GENERAL } from '@/lib/producto-rubros'
import { PRODUCTO } from '@/lib/producto'

const TITULO = `${PRODUCTO.nombre}: ${GENERAL.titulo.charAt(0).toLowerCase()}${GENERAL.titulo.slice(1)}`

// La tarjeta para compartir va entera: Next no junta el openGraph de una página con el
// del layout, lo reemplaza. La imagen la suma sola (./opengraph-image.tsx).
export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'es_AR',
    siteName: PRODUCTO.nombre,
    url: '/',
    title: TITULO,
    description: GENERAL.descripcion,
  },
}

export default function PaginaPrincipal() {
  return <PaginaDelProducto enfoque={GENERAL} />
}
