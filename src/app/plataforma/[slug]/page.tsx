/**
 * /plataforma/<local> — la ficha de un local (Fase 6): el link para mostrarlo,
 * la lista de lo que necesita para activarse, los dueños y los botones de
 * estado. Cada botón llama a una función de la base que revisa otra vez quién
 * la usa (migración 0014): esconder un botón acá no es lo que protege.
 */

import Link from 'next/link'
import { notFound, unstable_rethrow } from 'next/navigation'
import { getPagosDelLocal, getResumenLocales, hoyEnArgentina, loQueFalta, NOMBRE_MEDIO, requireEquipo, type PagoDeLocal } from '@/lib/plataforma'
import { RUBROS } from '@/lib/plantillas'
import { urlPublica } from '@/lib/sitio'
import { rutaLocal } from '@/lib/local-datos'
import { esDemoDelProducto, PRODUCTO } from '@/lib/producto'
import { getPlanes } from '@/lib/planes'
import { formatPrecio } from '@/lib/format'
import { cobroDe, diaYMesCorto, fechaLarga, mensajeDeCobro, sumarDias, DIAS_DE_GRACIA, type Cobro } from '@/lib/cobro'
import { Chip, EstadoLocal, EtapaDeCobro, Origen } from '@/components/plataforma/Insignias'
import { Activar, AvisarCobro, CambiarEstado, CambiarPlan, CompartirLink, Duenos, RegistrarPago } from './Acciones'

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ nueva?: string; activado?: string; cambio?: string }> }

/** Lo que se avisa después de cambiar el estado desde "Estado" (más abajo). */
const AVISO_DEL_CAMBIO: Record<string, string> = {
  archivado: 'Archivada. El link ya no anda: muestra "Esta página ya no está disponible". La podés revivir cuando quieras.',
  demo: 'Revivida: el link vuelve a andar, con todo lo que tenía, por 30 días más.',
  suspendido: 'Pausado: su página muestra un aviso y no toma reservas. El dueño sigue entrando a su panel, y no se borró nada.',
  activo: 'Reactivado: su página vuelve a tomar reservas.',
}

export default async function FichaDelLocal({ params, searchParams }: Props) {
  const { slug } = await params
  const { nueva, activado, cambio } = await searchParams
  // A la vez: el resumen, para quien no es del equipo, viene vacío.
  const [{ rol }, locales, planes] = await Promise.all([requireEquipo(`/plataforma/${slug}`), getResumenLocales(), getPlanes()])
  const opcionesDePlan = planes.map((p) => ({ codigo: p.codigo, nombre: p.nombre, precio: p.precio, maxProfesionales: p.maxProfesionales }))
  const nombreDelPlan = (codigo: string) => planes.find((p) => p.codigo === codigo)?.nombre ?? codigo
  const local = locales.find((l) => l.slug === slug)
  if (!local) notFound()

  const link = `${urlPublica() ?? ''}/${local.slug}`
  const { obligatorio } = loQueFalta(local)
  const rubro = RUBROS.find((r) => r.valor === local.rubro)?.nombre ?? local.rubro
  const panel = (ruta: string) => rutaLocal(local.slug, `/admin/${ruta}`)
  const manejaDuenos = rol === 'admin' || local.estado === 'demo'
  // Las demos del producto (Roble, Malva): no se activan ni se archivan.
  const esLaDelProducto = esDemoDelProducto(local.slug)

  // El cobro (0028): en qué etapa está, el mensaje para avisarle y sus pagos (solo el admin).
  const enUso = local.estado === 'activo' || local.estado === 'suspendido'
  const hoy = hoyEnArgentina()
  const cobro = cobroDe({ estado: local.estado, gratisHasta: local.gratisHasta, pagadoHasta: local.pagadoHasta, pausaMotivo: local.pausaMotivo, hoy })
  const planDelLocal = planes.find((p) => p.codigo === local.plan)
  const mensaje = enUso ? mensajeDeCobro({
    cobro, producto: PRODUCTO.nombre, local: local.nombre, plan: planDelLocal?.nombre ?? local.plan,
    precio: PRODUCTO.mostrarPrecios && planDelLocal ? formatPrecio(planDelLocal.precio) : '', hoy,
    // El alias para que el local pague su plan (13/12/2026: el de Nico). Va en una variable del
    // servidor y no en el código, que es público. Sin ella, el mensaje ofrece pasar los datos.
    alias: process.env.ALIAS_COBRO_PLANES?.trim() ?? '',
  }) : null
  const mails = (local.duenosDetalle ?? []).map((d) => d.email).filter(Boolean)
  const pagos = enUso && rol === 'admin' ? await pagosDe(local.id) : []

  // En una muestra, el plan solo cambia lo que se ve (el que se paga se elige al
  // activarla); en un local en uso, es lo que se cobra.
  const seccionPlan = (
    <Seccion titulo={local.estado === 'demo' ? 'Cómo se ve en cada plan' : `Plan: ${nombreDelPlan(local.plan)}`}>
      <CambiarPlan slug={local.slug} estado={local.estado} plan={local.plan} planes={opcionesDePlan} esAdmin={rol === 'admin'} />
    </Seccion>
  )

  return (
    <>
      <div className="flex flex-col gap-4">
        <Link href="/plataforma" className="text-sm text-zinc-500 hover:text-white">← Locales</Link>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-3xl font-extrabold text-white tracking-tight break-words">{local.nombre}</h1>
              <EstadoLocal estado={local.estado} />
            </div>
            <p className="text-zinc-500 text-sm mt-1">
              /{local.slug} · {rubro}
              {local.origen === 'alta'
                ? ` · se dio de alta solo el ${new Date(local.creadoEn).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}${local.creadoPor ? ` (${local.creadoPor})` : ''}`
                : local.creadoPor ? ` · la creó ${local.creadoPor}` : ''}
            </p>
            {(local.origen === 'alta' || enUso) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {local.origen === 'alta' && <Origen />}
                {enUso && <EtapaDeCobro etapa={cobro.etapa} />}
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <Link href={rutaLocal(local.slug)} target="_blank" className="flex-1 sm:flex-none text-center text-sm font-semibold border border-zinc-800 hover:border-zinc-600 text-white rounded-lg px-4 py-2.5">Ver la página ↗</Link>
            <Link href={panel('dashboard')} className="flex-1 sm:flex-none text-center text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 rounded-lg px-4 py-2.5">Su panel</Link>
          </div>
        </div>
      </div>

      {nueva && local.estado === 'demo' && !cambio && (
        <p role="status" className="text-sm rounded-lg px-4 py-3 border text-emerald-400 bg-emerald-500/10 border-emerald-500/20">
          ¡Muestra creada! Ya se puede mostrar. Revisá precios y nombres desde su panel cuando quieras.
        </p>
      )}

      {cambio === local.estado && AVISO_DEL_CAMBIO[local.estado] && (
        <p role="status" className="text-sm rounded-lg px-4 py-3 border text-emerald-400 bg-emerald-500/10 border-emerald-500/20">
          {AVISO_DEL_CAMBIO[local.estado]}
        </p>
      )}

      {activado !== undefined && local.estado === 'activo' && (
        <p role="status" className="text-sm rounded-lg px-4 py-3 border text-emerald-400 bg-emerald-500/10 border-emerald-500/20">
          ¡Activado! Se borraron {Number(activado) || 0} turno(s) de prueba. Desde ahora: sin cartel de Muestra, Google la puede encontrar y salen los mails. Tiene 30 días gratis.
        </p>
      )}

      {(local.estado === 'demo' || local.estado === 'activo') && (
        <Seccion titulo={local.estado === 'demo' ? 'Para mostrarla' : 'Su página'}>
          <CompartirLink link={link} nombre={local.nombre} muestra={local.estado === 'demo'} />
        </Seccion>
      )}

      {/* En una muestra, el plan es para mostrar: va pegado a "Para mostrarla". */}
      {local.estado === 'demo' && seccionPlan}

      {local.estado === 'demo' && !esLaDelProducto && (
        <Seccion titulo="Para activarla" detalle="Con el dueño al lado: revisan juntos lo de abajo, lo invitás, conecta su Mercado Pago desde su celular, y se activa.">
          <ul className="flex flex-col divide-y divide-zinc-900">
            <Paso ok={local.servicios > 0} texto={`Servicios y precios (${local.servicios})`} href={panel('servicios')} />
            <Paso ok={local.profesionales > 0} texto={`Quiénes atienden (${local.profesionales})`} href={panel('barberos')} />
            <Paso ok={local.tramosHorario > 0} texto="Horario" href={panel('horarios')} />
            <Paso ok={local.tieneWhatsapp && local.tieneDireccion} texto="WhatsApp y dirección" href={panel('local')} opcional />
            <Paso ok={local.duenos > 0} texto="El dueño (abajo)" />
            <Paso ok={local.mpConectado} texto="Su Mercado Pago (lo conecta el dueño, desde su panel → Cobros)" opcional />
          </ul>
        </Seccion>
      )}

      <Seccion titulo="Dueños">
        <Duenos
          slug={local.slug}
          nombreLocal={local.nombre}
          duenos={local.duenosDetalle}
          cantidad={local.duenos}
          puedeManejar={manejaDuenos}
        />
      </Seccion>

      {local.estado === 'demo' && !esLaDelProducto && (
        <Seccion titulo="Activar" detalle="Se borra lo de prueba (turnos, pedidos, caja y clientes de prueba), se va el cartel de Muestra, Google la puede encontrar y empiezan a salir los mails.">
          <Activar slug={local.slug} faltan={obligatorio} turnosDePrueba={local.turnosDePrueba ?? 0} planes={opcionesDePlan} planActual={local.plan} />
        </Seccion>
      )}

      {local.estado !== 'demo' && seccionPlan}

      {enUso && (
        <Seccion titulo="Cobro" detalle="Aviso a los 25 días; si a los 35 no pagó, se pausa (sin borrar nada) y vuelve apenas paga. Nada pasa solo: lo hacés desde acá.">
          <div className="flex flex-col gap-5">
            <p className="text-sm text-zinc-200">{lineaDelCobro(cobro, hoy, local.pausadoEn)}</p>
            {mensaje && <AvisarCobro mensaje={mensaje} whatsapp={local.whatsapp} mails={mails} nombre={local.nombre} />}
            {rol === 'admin' ? (
              <RegistrarPago slug={local.slug} precio={planDelLocal?.precio ?? 0} plan={planDelLocal?.nombre ?? local.plan} />
            ) : (
              <p className="text-sm text-zinc-400">Los pagos los anota solo el admin.</p>
            )}
            {rol === 'admin' && pagos === null && (
              <p role="alert" className="text-sm text-amber-200">No se pudieron leer los pagos. Revisá que esté corrida la migración 0028.</p>
            )}
            {rol === 'admin' && pagos && pagos.length > 0 && <ListaDePagos pagos={pagos} />}
          </div>
        </Seccion>
      )}

      <Seccion titulo="Estado">
        {esLaDelProducto ? (
          <p className="text-sm text-zinc-400">Es la muestra del producto (la dirección sola lleva acá): no se activa ni se archiva.</p>
        ) : (
          <CambiarEstado slug={local.slug} estado={local.estado} esAdmin={rol === 'admin'} muestraHasta={local.muestraHasta} />
        )}
      </Seccion>
    </>
  )
}

/** Los pagos (null si no se pudieron leer: por ejemplo, sin la migración 0028). */
async function pagosDe(localId: string): Promise<PagoDeLocal[] | null> {
  try {
    return await getPagosDelLocal(localId)
  } catch (err) {
    unstable_rethrow(err)
    console.error('[plataforma] No se pudieron leer los pagos:', err instanceof Error ? err.message : err)
    return null
  }
}

/** En qué está el cobro, dicho en una línea. */
function lineaDelCobro(cobro: Cobro, hoy: string, pausadoEn: string | null): string {
  const vence = cobro.vence ? fechaLarga(cobro.vence, hoy) : ''
  const que = cobro.pago ? 'Pagado hasta' : 'Gratis hasta'
  const dias = cobro.dias ?? 0
  const desde = pausadoEn ? ` desde el ${new Date(pausadoEn).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}` : ''
  switch (cobro.etapa) {
    case 'prueba':
    case 'al-dia':
      return `${que} el ${vence} (${dias === 1 ? 'falta 1 día' : `faltan ${dias} días`}).`
    case 'avisar':
      return `${que} el ${vence} (${dias === 0 ? 'vence hoy' : dias === 1 ? 'vence mañana' : `vence en ${dias} días`}): toca avisarle.`
    case 'vencido':
      return `Venció el ${vence} (hace ${-dias === 1 ? '1 día' : `${-dias} días`}). Si no paga, se pausa el ${fechaLarga(sumarDias(cobro.vence!, DIAS_DE_GRACIA), hoy)}.`
    case 'pausar':
      return `Venció el ${vence} (hace ${-dias} días): ya pasaron los 35. Toca pausarlo (abajo, en Estado).`
    case 'pausado':
      return `Pausado por falta de pago${desde}. Vuelve solo apenas anotás el pago.${vence ? ` Lo pagado o gratis llegaba hasta el ${vence}.` : ''}`
    case 'en-revision':
      return `Pausado para revisarlo${desde}. Vuelve cuando lo reactivás (abajo, en Estado).`
    case 'sin-fecha':
      return 'Activo sin fecha de prueba ni de pago anotada (se activó antes de la 0026). Cuando pague, anotalo acá.'
    default:
      return ''
  }
}

function ListaDePagos({ pagos }: { pagos: PagoDeLocal[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-white">Pagos anotados</h3>
      <ul className="flex flex-col divide-y divide-zinc-900 border border-zinc-900 rounded-lg">
        {pagos.map((p) => (
          <li key={p.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
            <div className="min-w-0">
              <p className="text-sm text-white font-semibold">
                {formatPrecio(p.monto)} · {p.meses === 1 ? '1 mes' : `${p.meses} meses`} · {NOMBRE_MEDIO[p.medio] ?? p.medio}
              </p>
              <p className="text-xs text-zinc-500">
                Cubre del {diaYMesCorto(p.desde)} al {diaYMesCorto(p.hasta)}{p.nota ? ` · ${p.nota}` : ''}
              </p>
            </div>
            <p className="text-xs text-zinc-500 shrink-0">
              {new Date(p.creado).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}
              {p.registradoPor ? ` · ${p.registradoPor}` : ''}
            </p>
          </li>
        ))}
      </ul>
      {/* Chip, para que la lista avise si se usan los 60 que trae la base. */}
      {pagos.length >= 60 && <Chip tono="suave">Se ven los últimos 60</Chip>}
    </div>
  )
}

function Seccion({ titulo, detalle, children }: { titulo: string; detalle?: string; children: React.ReactNode }) {
  return (
    <section className="bg-zinc-950 border border-zinc-900 rounded-xl p-5 sm:p-6">
      <h2 className="text-xl font-bold text-white">{titulo}</h2>
      {detalle ? <p className="text-zinc-500 text-sm mt-1 mb-5">{detalle}</p> : <div className="mb-4" />}
      {children}
    </section>
  )
}

function Paso({ ok, texto, href, opcional }: { ok: boolean; texto: string; href?: string; opcional?: boolean }) {
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <span className="flex items-center gap-3 min-w-0">
        <span aria-hidden className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${ok ? 'bg-emerald-500/15 text-emerald-400' : opcional ? 'bg-zinc-800 text-zinc-500' : 'bg-red-500/15 text-red-400'}`}>
          {ok ? '✓' : opcional ? '·' : '!'}
        </span>
        <span className="text-sm text-zinc-200">
          {texto}
          {!ok && opcional && <span className="text-zinc-500"> (recomendado)</span>}
          <span className="sr-only">{ok ? ': listo' : ': falta'}</span>
        </span>
      </span>
      {href && <Link href={href} className="shrink-0 text-xs font-semibold text-amber-400 hover:text-amber-300">Revisar</Link>}
    </li>
  )
}
