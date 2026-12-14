/**
 * src/app/(producto)/page.tsx — la página de Retoque, en "/": todos los rubros.
 *
 * Cada rubro tiene además la suya, en /para/<rubro>. La página es la misma
 * (src/components/producto/PaginaDelProducto.tsx): cambia lo que dice arriba.
 */

import type { Metadata } from 'next'
import { PaginaDelProducto } from '@/components/producto/PaginaDelProducto'
import { GENERAL } from '@/lib/producto-rubros'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: { url: '/' },
}

export default function PaginaPrincipal() {
  return <PaginaDelProducto enfoque={GENERAL} />
}
