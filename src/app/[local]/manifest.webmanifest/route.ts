/**
 * El manifiesto de la app instalable de un local (/roble/manifest.webmanifest).
 *
 * Es lo que lee el celular cuando alguien "instala" la página en su pantalla
 * de inicio: nombre, ícono y a dónde abre. Antes había uno solo, con Roble
 * escrito a mano; ahora cada local tiene el suyo, con sus datos de la base.
 * El layout del local lo enlaza (generateMetadata → manifest).
 *
 * Cada app toma como suyas SOLO las páginas de su local (scope /roble). Hasta
 * el 07/12/2026 tomaba todo el sitio ("/"): instalada una, los links a otros
 * locales y a la página del producto se abrían adentro de ella. Con muchos
 * locales en el mismo dominio, el cliente de una barbería veía la de otra
 * dentro de la app de la suya. El login, que es de toda la plataforma, se abre
 * igual: el celu lo muestra con su barra, y al entrar vuelve al local.
 * `id` la distingue de las apps de los otros locales (y de la vieja "FB").
 *
 * Va sin la barra final a propósito: el inicio (/roble) tiene que quedar
 * adentro, y Next manda /roble/ a /roble. El celu compara el comienzo del
 * texto, así que un local que se llame igual más algo (roble-norte) también
 * entraría en la de Roble: es un caso raro, y mucho menos que todo el sitio.
 */

import { getLocal } from '@/lib/local'
import { rutaLocal } from '@/lib/local-datos'

export async function GET(_req: Request, { params }: { params: Promise<{ local: string }> }) {
  const local = await getLocal((await params).local)
  if (!local) return new Response('No existe', { status: 404 })

  const ruta = (r: string = '') => rutaLocal(local.slug, r)
  const manifiesto = {
    name: local.nombre,
    short_name: local.nombreCorto,
    description: `Reservá tu turno en ${local.nombre} desde cualquier dispositivo.`,
    id: ruta(),
    start_url: ruta(),
    scope: ruta(),
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#09090b',
    theme_color: '#f59e0b',
    icons: [
      { src: ruta('/icon'), sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: ruta('/icon'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: ruta('/apple-icon'), sizes: '180x180', type: 'image/png' },
    ],
    shortcuts: [
      { name: 'Reservar turno', short_name: 'Reservar', url: ruta('/reservar'), description: 'Reservá un turno rápido' },
      { name: 'Mis turnos', short_name: 'Mis turnos', url: ruta('/turnos'), description: 'Mirá tus reservas' },
    ],
    categories: ['business', 'lifestyle'],
    lang: 'es',
  }

  return Response.json(manifiesto, { headers: { 'Content-Type': 'application/manifest+json' } })
}
