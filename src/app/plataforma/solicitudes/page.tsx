/**
 * /plataforma/solicitudes — los pedidos de baja y de arrepentimiento (0019).
 *
 * Cada pedido tiene 24 horas para responderse (el compromiso de la página
 * /baja y /arrepentimiento). Arriba, los que faltan, el que vence antes primero;
 * abajo, los ya respondidos, con quién y qué se hizo.
 *
 * Responder es escribirle a la persona (al mail que dejó) con el código. Acá
 * solo se anota que se hizo: la base guarda cuándo y quién.
 */

import Link from 'next/link'
import { cuantoFaltaParaResponder, getSolicitudes, type Solicitud } from '@/lib/plataforma'
import { Responder } from './Responder'

export const dynamic = 'force-dynamic'

const fechaYHora = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    timeZone: 'America/Argentina/Buenos_Aires',
  })

export default async function SolicitudesPage() {
  const solicitudes = await getSolicitudes()
  const sinResponder = solicitudes.filter((s) => !s.respondidaAt)
  const respondidas = solicitudes.filter((s) => s.respondidaAt)

  return (
    <>
      <div>
        <Link href="/plataforma" className="text-sm text-zinc-500 hover:text-white">← Locales</Link>
        <h1 className="text-3xl font-extrabold text-white tracking-tight mt-2">Pedidos de baja y de arrepentimiento</h1>
        <p className="text-zinc-400 text-sm mt-1 max-w-2xl">
          Los que llegan desde los botones de la página. Cada uno se responde dentro de las 24 horas, al mail que dejó la
          persona, con su código. Cuando lo respondas, anotalo acá.
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-white">
          Sin responder <span className="text-zinc-500 font-medium">({sinResponder.length})</span>
        </h2>
        {sinResponder.length ? (
          <div className="flex flex-col gap-3">
            {sinResponder.map((s) => <Tarjeta key={s.id} solicitud={s} />)}
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No hay pedidos para responder.</p>
        )}
      </section>

      {respondidas.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-white">
            Respondidos <span className="text-zinc-500 font-medium">({respondidas.length})</span>
          </h2>
          <div className="flex flex-col gap-3">
            {respondidas.map((s) => <Tarjeta key={s.id} solicitud={s} />)}
          </div>
        </section>
      )}
    </>
  )
}

function Tarjeta({ solicitud: s }: { solicitud: Solicitud }) {
  const plazo = cuantoFaltaParaResponder(s.venceAt)
  const tono = s.respondidaAt
    ? 'border-zinc-800'
    : plazo.urgente ? 'border-red-500/40' : 'border-amber-500/30'
  return (
    <article className={`bg-zinc-900/60 border ${tono} rounded-xl p-4 sm:p-5 flex flex-col gap-3`}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {s.tipo === 'baja' ? 'Baja' : 'Arrepentimiento'}
          </p>
          <p className="font-mono text-lg font-bold text-amber-400 break-all">{s.codigo}</p>
        </div>
        {s.respondidaAt ? (
          <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-500/10 text-emerald-400 border-emerald-500/20">
            Respondido
          </span>
        ) : (
          <span className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${plazo.urgente ? 'bg-red-500/10 text-red-400 border-red-500/20' : 'bg-amber-500/10 text-amber-400 border-amber-500/20'}`}>
            {plazo.vencido ? `⚠ ${plazo.texto}` : plazo.texto}
          </span>
        )}
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
        <div className="min-w-0"><dt className="inline text-zinc-500">Nombre: </dt><dd className="inline text-zinc-200 break-words">{s.nombre}</dd></div>
        <div className="min-w-0"><dt className="inline text-zinc-500">Mail: </dt><dd className="inline text-zinc-200 break-all">{s.mail}</dd></div>
        <div className="min-w-0"><dt className="inline text-zinc-500">Local: </dt><dd className="inline text-zinc-200 break-words">{s.local}</dd></div>
        <div className="min-w-0"><dt className="inline text-zinc-500">Llegó: </dt><dd className="inline text-zinc-200">{fechaYHora(s.creadaAt)}</dd></div>
      </dl>
      {s.detalle && <p className="text-sm text-zinc-300 whitespace-pre-wrap break-words border-l-2 border-white/10 pl-3">{s.detalle}</p>}

      {s.respondidaAt ? (
        <p className="text-xs text-zinc-500">
          Respondido el {fechaYHora(s.respondidaAt)}{s.respondidaPor ? ` por ${s.respondidaPor}` : ''}
          {s.nota ? <> · <span className="text-zinc-300">{s.nota}</span></> : null}
        </p>
      ) : (
        <Responder solicitud={s.id} codigo={s.codigo} mail={s.mail} tipo={s.tipo} />
      )}
    </article>
  )
}
