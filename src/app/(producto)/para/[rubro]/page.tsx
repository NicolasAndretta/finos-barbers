/**
 * /para/<rubro> — la página del producto para un rubro (14/12/2026): barberías,
 * peluquerías, uñas, pestañas y cejas, y estética. La misma página que "/", con
 * lo que dice arriba, los problemas y la demo de ese rubro, para que Google la
 * encuentre cuando alguien busca turnos online para su rubro.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PaginaDelProducto } from '@/components/producto/PaginaDelProducto'
import { enfoqueDe, RUBROS_DEL_PRODUCTO } from '@/lib/producto-rubros'
import { PRODUCTO } from '@/lib/producto'

type Props = { params: Promise<{ rubro: string }> }

/** Solo los 5 rubros: cualquier otra dirección es "no existe". */
export const dynamicParams = false

export function generateStaticParams() {
  return RUBROS_DEL_PRODUCTO.map((r) => ({ rubro: r.ruta }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const enfoque = enfoqueDe((await params).rubro)
  if (!enfoque) return {}
  const ruta = `/para/${enfoque.ruta}`
  return {
    title: enfoque.titulo,
    description: enfoque.descripcion,
    alternates: { canonical: ruta },
    openGraph: {
      type: 'website',
      locale: 'es_AR',
      siteName: PRODUCTO.nombre,
      url: ruta,
      title: `${enfoque.titulo} | ${PRODUCTO.nombre}`,
      description: enfoque.descripcion,
    },
  }
}

export default async function PaginaDelRubro({ params }: Props) {
  const enfoque = enfoqueDe((await params).rubro)
  if (!enfoque) notFound()
  return <PaginaDelProducto enfoque={enfoque} />
}
