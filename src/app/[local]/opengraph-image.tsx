/**
 * src/app/[local]/opengraph-image.tsx
 *
 * La imagen que muestra WhatsApp (o Instagram, o Facebook) al compartir el link
 * de un local: su nombre, su rubro, su barrio y su color de acento. Next la arma
 * para cada dirección (/roble/opengraph-image) y la suma sola a la página del
 * local; reservar y la tienda la nombran a mano (src/lib/local-metadata.ts).
 *
 * El color sale de HEX_DEL_ACENTO: el dibujo (satori) no entiende oklch.
 */

import { ImageResponse } from 'next/og'
import { getLocal } from '@/lib/local'
import { HEX_DEL_ACENTO } from '@/lib/acentos'
import { PRODUCTO } from '@/lib/producto'
import { urlPublica } from '@/lib/sitio'

export const alt = 'Reservá tu turno online'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

/**
 * El acento mezclado con el fondo (#09090b): '#a78bfa' al 22 % → un violeta oscuro. Sin
 * transparencias: el dibujo de next/og las pinta mal en los degradés (deja una mancha en el centro).
 */
function mezclado(hex: string, cuanto: number): string {
  const n = parseInt(hex.slice(1), 16)
  const fondo = [9, 9, 11]
  const canal = (c: number, i: number) => Math.round(fondo[i] + (c - fondo[i]) * cuanto)
  return `rgb(${canal((n >> 16) & 255, 0)}, ${canal((n >> 8) & 255, 1)}, ${canal(n & 255, 2)})`
}

export default async function Imagen({ params }: { params: Promise<{ local: string }> }) {
  const local = await getLocal((await params).local)
  const nombre = local?.nombre ?? PRODUCTO.nombre
  const color = HEX_DEL_ACENTO[local?.acento ?? 'madera']
  const rubro = local?.palabras.negocio ?? 'Turnos online'
  const direccion = local ? `${(urlPublica() ?? '').replace(/^https?:\/\//, '')}/${local.slug}` : ''
  // Un nombre corto va enorme; uno largo baja de tamaño y, si hace falta, ocupa dos renglones.
  const tamano = Math.max(76, Math.min(140, Math.floor(1900 / Math.max(nombre.length, 1))))

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '72px 96px',
          background: `radial-gradient(70% 90% at 85% 15%, ${mezclado(color, 0.22)} 0%, #09090b 70%)`,
          backgroundColor: '#09090b',
          color: '#fafafa',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ width: 64, height: 6, background: color }} />
          <div style={{ fontSize: 30, letterSpacing: 8, color: '#a1a1aa' }}>{rubro.toUpperCase()}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: tamano, letterSpacing: -2, lineHeight: 1.05, maxWidth: 1008 }}>{nombre}</div>
          <div style={{ display: 'flex', fontSize: 44, marginTop: 28, color: '#d4d4d8' }}>
            <span style={{ color }}>Reservá tu turno online</span>
            {local?.ciudad ? <span style={{ marginLeft: 16 }}>{`· ${local.ciudad}`}</span> : null}
          </div>
        </div>

        <div style={{ display: 'flex', fontSize: 28, color: '#71717a' }}>{direccion}</div>
      </div>
    ),
    { ...size },
  )
}
