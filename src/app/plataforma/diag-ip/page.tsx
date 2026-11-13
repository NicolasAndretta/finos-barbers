/**
 * /plataforma/diag-ip — para cargar IP_SALTOS_PROXY (solo el equipo: lo cuida
 * el layout de /plataforma).
 *
 * El tope por conexión (src/lib/limite.ts) necesita saber cuántas direcciones
 * agrega el proxy de Hostinger al final de x-forwarded-for: las del principio
 * las puede inventar quien pide. Abriendo esta página desde un navegador común
 * (que no inventa nada), "cuántas llegan" es justo ese número.
 *
 * Las direcciones se muestran a medias: no hace falta verlas enteras.
 */

import Link from 'next/link'
import { headers } from 'next/headers'
import { diagnosticoIP } from '@/lib/limite'

export const dynamic = 'force-dynamic'

export default async function DiagIpPage() {
  const d = diagnosticoIP(await headers())
  return (
    <>
      <div>
        <Link href="/plataforma" className="text-sm text-zinc-500 hover:text-white">← Locales</Link>
        <h1 className="text-3xl font-extrabold text-white tracking-tight mt-2">De dónde llegan los pedidos</h1>
        <p className="text-zinc-400 text-sm mt-1 max-w-2xl">
          Para el tope de reservas por conexión. Abrí esta página desde el sitio publicado, con un navegador común, y cargá
          en Hostinger la variable <code className="text-zinc-200">IP_SALTOS_PROXY</code> con el número de &quot;cuántas llegan&quot;.
          Después, redeploy.
        </p>
      </div>
      <dl className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div><dt className="text-zinc-500">Cuántas llegan</dt><dd className="text-3xl font-extrabold text-amber-400">{d.cantidad}</dd></div>
        <div><dt className="text-zinc-500">IP_SALTOS_PROXY cargada</dt><dd className="text-3xl font-extrabold text-white">{d.saltosConfigurados || 'no'}</dd></div>
        <div className="sm:col-span-2">
          <dt className="text-zinc-500 mb-1">Las que llegan (a medias)</dt>
          <dd className="font-mono text-zinc-200 break-all">
            {d.entradas.length ? d.entradas.map((e) => `${e.ip}${e.privada ? ' (interna)' : ''}`).join(' → ') : 'ninguna'}
          </dd>
        </div>
        <div><dt className="text-zinc-500">x-real-ip</dt><dd className="font-mono text-zinc-200 break-all">{d.xRealIp ?? '—'}</dd></div>
        <div><dt className="text-zinc-500">La que usa el tope</dt><dd className="font-mono text-zinc-200 break-all">{d.ipQueUsaElLimite ?? '—'}</dd></div>
      </dl>
    </>
  )
}
