/**
 * /plataforma — todos los locales, por estado, con lo que le falta a cada uno
 * (Fase 6). Cada tarjeta lleva a la ficha del local.
 */

import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { cuantoFaltaParaResponder, cuantoLeQueda, getResumenLocales, getSolicitudes, loQueFalta, textoGratis, type ResumenLocal, type Solicitud } from '@/lib/plataforma'
import { RUBROS } from '@/lib/plantillas'
import { getPlanes } from '@/lib/planes'
import { Chip, EstadoLocal } from '@/components/plataforma/Insignias'

const SECCIONES: { estado: ResumenLocal['estado']; titulo: string; vacio: string }[] = [
  { estado: 'demo', titulo: 'Muestras', vacio: 'No hay muestras. Creá una para mostrarle a un local.' },
  { estado: 'activo', titulo: 'Activos', vacio: 'Todavía no hay locales activos.' },
  { estado: 'suspendido', titulo: 'Suspendidos', vacio: '' },
  { estado: 'archivado', titulo: 'Archivados', vacio: '' },
]

/**
 * Los pedidos sin responder, para el aviso de arriba. Si la lista no se puede
 * leer (por ejemplo, la migración 0019 todavía no se corrió), no se muestra el
 * aviso: la lista de locales tiene que andar igual.
 */
async function pedidosSinResponder(): Promise<Solicitud[] | null> {
  try {
    return (await getSolicitudes()).filter((s) => !s.respondidaAt)
  } catch (err) {
    // Lo que es de Next (la página usa cookies, una redirección) sigue su camino: si no, el build
    // lo anotaba como error y la página podía quedar armada de antemano con el aviso.
    unstable_rethrow(err)
    console.error('[plataforma] No se pudieron leer los pedidos de baja y arrepentimiento:', err instanceof Error ? err.message : err)
    return null
  }
}

export default async function PlataformaPage() {
  const [locales, planes, pedidos] = await Promise.all([getResumenLocales(), getPlanes(), pedidosSinResponder()])
  const nombreDelPlan = (codigo: string) => planes.find((p) => p.codigo === codigo)?.nombre ?? codigo

  return (
    <>
      {pedidos === null ? (
        <p role="alert" className="text-sm rounded-xl px-4 py-3 border text-amber-200 bg-amber-500/10 border-amber-500/30">
          No se pudo leer la lista de pedidos de baja y de arrepentimiento. Revisá que esté corrida la migración 0019.
        </p>
      ) : pedidos.length > 0 && <AvisoDePedidos pedidos={pedidos} />}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">Locales</h1>
          <p className="text-zinc-400 text-sm mt-1">Las muestras para mostrar, y los locales que ya usan el sistema.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <Link
            href="/plataforma/solicitudes"
            className="border border-zinc-800 hover:border-zinc-600 text-zinc-200 text-sm font-semibold px-5 py-3 rounded-lg text-center"
          >
            Pedidos de baja
          </Link>
          <Link
            href="/plataforma/nuevo"
            className="bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold px-5 py-3 rounded-lg text-center"
          >
            + Nueva muestra
          </Link>
        </div>
      </div>

      {SECCIONES.map(({ estado, titulo, vacio }) => {
        const deEsteEstado = locales.filter((l) => l.estado === estado)
        if (!deEsteEstado.length && !vacio) return null
        return (
          <section key={estado} className="flex flex-col gap-3">
            <h2 className="text-lg font-bold text-white">
              {titulo} <span className="text-zinc-500 font-medium">({deEsteEstado.length})</span>
            </h2>
            {deEsteEstado.length ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {deEsteEstado.map((l) => <Tarjeta key={l.id} local={l} plan={nombreDelPlan(l.plan)} />)}
              </div>
            ) : (
              <p className="text-sm text-zinc-500">{vacio}</p>
            )}
          </section>
        )
      })}
    </>
  )
}

/** "2 pedidos sin responder · el más urgente: quedan 5 h". Rojo si alguno vence en menos de 6 horas. */
function AvisoDePedidos({ pedidos }: { pedidos: Solicitud[] }) {
  // La lista ya viene ordenada: el primero es el que vence antes.
  const urgente = cuantoFaltaParaResponder(pedidos[0].venceAt)
  const tono = urgente.urgente
    ? 'border-red-500/40 bg-red-500/10 text-red-200'
    : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
  return (
    <Link href="/plataforma/solicitudes" className={`block rounded-xl border px-4 py-3 text-sm hover:brightness-125 transition ${tono}`}>
      <span className="font-bold">
        {pedidos.length === 1 ? '1 pedido de baja o arrepentimiento sin responder' : `${pedidos.length} pedidos de baja o arrepentimiento sin responder`}
      </span>
      {' · '}el más urgente: {urgente.texto}. <span className="underline underline-offset-2">Ver los pedidos</span>
    </Link>
  )
}

/** "hace 3 días" (fuera del componente: la hora no es parte de lo que se dibuja). */
function haceCuanto(fecha: string): string {
  const dias = Math.floor((Date.now() - new Date(fecha).getTime()) / 86_400_000)
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'ayer'
  return `hace ${dias} días`
}

function Tarjeta({ local, plan }: { local: ResumenLocal; plan: string }) {
  const { obligatorio, recomendado } = loQueFalta(local)
  const rubro = RUBROS.find((r) => r.valor === local.rubro)?.nombre ?? local.rubro
  return (
    <Link
      href={`/plataforma/${local.slug}`}
      className="block bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 sm:p-5 transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-white truncate">{local.nombre}</p>
          <p className="text-xs text-zinc-500 truncate">/{local.slug} · {rubro} · {local.estado === 'demo' ? `se ve en ${plan}` : `plan ${plan}`}</p>
        </div>
        <EstadoLocal estado={local.estado} />
      </div>
      {local.estado === 'demo' && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {obligatorio.length === 0 && <Chip tono="ok">Lista para activar</Chip>}
          {obligatorio.map((f) => <Chip key={f} tono="falta">Falta {f}</Chip>)}
          {recomendado.map((f) => <Chip key={f} tono="suave">Sin {f}</Chip>)}
        </div>
      )}
      <p className="mt-3 text-xs text-zinc-500">
        {local.estado === 'activo' && local.activadoEn
          ? `Activo desde el ${new Date(local.activadoEn).toLocaleDateString('es-AR')}`
          : `Creada ${haceCuanto(local.creadoEn)}${local.creadoPor ? ` por ${local.creadoPor}` : ''}`}
        {local.turnosDePrueba ? ` · ${local.turnosDePrueba} turno(s) de prueba` : ''}
        {local.estado === 'demo' && local.muestraHasta ? ` · se archiva sola ${cuantoLeQueda(local.muestraHasta)}` : ''}
        {local.estado === 'activo' && local.gratisHasta ? ` · ${textoGratis(local.gratisHasta).texto}` : ''}
      </p>
    </Link>
  )
}
