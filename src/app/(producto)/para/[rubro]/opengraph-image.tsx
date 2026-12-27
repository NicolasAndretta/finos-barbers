import { ImageResponse } from 'next/og'
import { PRODUCTO } from '@/lib/producto'
import { clientelaDe, enfoqueDe, RUBROS_DEL_PRODUCTO } from '@/lib/producto-rubros'

// La imagen que se ve al compartir la página de un rubro (WhatsApp, Instagram).
export const alt = `${PRODUCTO.nombre}: turnos online`
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export function generateStaticParams() {
  return RUBROS_DEL_PRODUCTO.map((r) => ({ rubro: r.ruta }))
}

export default async function Imagen({ params }: { params: Promise<{ rubro: string }> }) {
  const enfoque = enfoqueDe((await params).rubro)
  const etiqueta = (enfoque?.h1 ?? 'Turnos online').toUpperCase()
  const c = enfoque ? clientelaDe(enfoque) : { clientes: 'clientes', solos: 'solos' }
  const linea = `La página de ${enfoque?.tuLocal ?? 'tu local'}, donde tus ${c.clientes} reservan ${c.solos}.`
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '0 96px',
          background: 'radial-gradient(70% 90% at 80% 20%, #27272a 0%, #09090b 65%)',
          color: '#fafafa',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ width: 64, height: 4, background: '#fafafa' }} />
          <div style={{ fontSize: 28, letterSpacing: 6, color: '#a1a1aa', fontWeight: 700 }}>{etiqueta}</div>
        </div>
        <div style={{ fontSize: 150, fontWeight: 800, letterSpacing: -2, marginTop: 18, lineHeight: 1 }}>
          {PRODUCTO.nombre}
        </div>
        <div style={{ fontSize: 44, color: '#d4d4d8', marginTop: 28, lineHeight: 1.25, maxWidth: 980 }}>{linea}</div>
      </div>
    ),
    { ...size },
  )
}
