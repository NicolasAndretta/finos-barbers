'use client'

import React, { useState, useTransition, useCallback, useEffect } from 'react'
import { useLocal } from '@/components/local/LocalProvider'
import {
  adminGetTurnos, adminConfirmarTurno, adminConfirmarSena, adminCancelarTurno, adminMarcarAsistencia,
  adminCobrarSaldo, adminGetSenasPorDevolver, adminReintentarDevolucion, adminMarcarSenaDevuelta,
  type Asistencia, type MotivoCancelacion, type FiltroFechaTurnos,
} from '@/app/actions/admin'
import { sumarDias } from '@/lib/horarios'
import { AdminNuevoTurnoModal } from '@/components/admin/AdminNuevoTurnoModal'
import { Spinner } from '@/components/ui/Spinner'
import { formatPrecio } from '@/lib/format'
import { conMayuscula } from '@/lib/rubros'
import { clienteDelTurno, ESTADO_SENA, plazoDelTurno, plazoEnPalabras, whatsappDe } from '@/lib/turnos-datos'

type Turno = {
  id: string
  fecha: string
  hora: string
  estado: string
  metodo_pago: string | null
  sena_monto: number | null
  sena_estado: string | null
  no_vino: boolean
  completado_at: string | null
  cobrado_at: string | null
  cancelado_por: string | null
  cancelacion_horas: number | null
  mp_payment_id: string | null
  /** Le llegó el recordatorio por mail (0027). */
  recordatorio_mail_at: string | null
  /** Tocó "Sí, voy" en el recordatorio (0027). */
  asistencia_confirmada_at: string | null
  cliente_id: string | null
  cliente_nombre: string | null
  cliente_telefono: string | null
  cliente_email: string | null
  profiles: { nombre: string; apellido: string; email: string } | null
  barberos: { nombre: string; apellido: string } | null
  servicios: { nombre: string; duracion_minutos: number; precio: number } | null
}

type SenaPorDevolver = Awaited<ReturnType<typeof adminGetSenasPorDevolver>>[number]

const METODO_LABEL: Record<string, string> = {
  mercadopago: 'Mercado Pago',
  transferencia: 'Transferencia',
  efectivo: 'Efectivo',
}

const COLOR_SENA: Record<string, string> = {
  pagada: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  devuelta: 'bg-zinc-500/10 text-zinc-300 border-zinc-500/20',
  a_devolver: 'bg-red-500/10 text-red-400 border-red-500/20',
  pendiente: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  no_se_pago: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20',
}

const boton = 'flex-1 sm:flex-none text-xs font-bold px-4 py-2 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50'

export default function AdminTurnosPage() {
  // El local del panel (el de la dirección): todo lo que se lee o se crea es de él.
  const local = useLocal()
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [senas, setSenas] = useState<SenaPorDevolver[]>([])
  const [loading, setLoading] = useState(true)
  const [isPending, startTransition] = useTransition()
  const [filtroEstado, setFiltroEstado] = useState('todos')
  const [filtroFecha, setFiltroFecha] = useState<FiltroFechaTurnos>('todos')
  // En "Recientes y próximos": desde qué fecha se pide (vacío = 14 días atrás).
  const [desde, setDesde] = useState('')
  const [lista, setLista] = useState<{ desde: string; cortada: boolean; tope: number } | null>(null)
  const [modalAbierto, setModalAbierto] = useState(false)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set())
  const [aCancelar, setACancelar] = useState<string | null>(null)

  const loadTurnos = useCallback(async () => {
    setLoading(true)
    try {
      const [data, porDevolver] = await Promise.all([
        adminGetTurnos(local.slug, { estado: filtroEstado, fechaFiltro: filtroFecha, desde: desde || undefined }),
        adminGetSenasPorDevolver(local.slug),
      ])
      setTurnos(data.turnos as Turno[])
      setLista({ desde: data.desde, cortada: data.cortada, tope: data.tope })
      setSenas(porDevolver)
    } catch (error) {
      console.error('Error loading turnos:', error)
      setAviso({ ok: false, texto: 'No se pudieron cargar los turnos. Probá de nuevo.' })
    } finally {
      setLoading(false)
    }
  }, [local.slug, filtroEstado, filtroFecha, desde])

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    loadTurnos()
  }, [loadTurnos])
  /* eslint-enable react-hooks/set-state-in-effect */

  /** Corre una acción; si sale bien, avisa y recarga. */
  const hacer = (accion: () => Promise<{ error?: string }>, listo?: string) => {
    startTransition(async () => {
      const res = await accion()
      if (res.error) {
        setAviso({ ok: false, texto: res.error })
        return
      }
      if (listo) setAviso({ ok: true, texto: listo })
      await loadTurnos()
    })
  }

  const marcar = (ids: string[], marca: Asistencia) => hacer(async () => {
    const r = await adminMarcarAsistencia(ids, marca, local.slug)
    if (r.error) return r
    setSeleccion(new Set())
    return {}
  }, ids.length > 1 ? 'Listo: turnos marcados.' : undefined)

  const yaPaso = (t: Turno) => plazoDelTurno(t, local.zonaHoraria).yaPaso
  const seleccionables = turnos.filter((t) => t.estado !== 'cancelado' && yaPaso(t))
  const alternar = (id: string) => setSeleccion((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })

  const statusColors: Record<string, string> = {
    pendiente: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
    confirmado: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
    cancelado: 'bg-red-500/10 text-red-500 border-red-500/20',
  }

  const formatFecha = (fecha: string) => {
    const [year, month, day] = fecha.split('-')
    return `${day}/${month}/${year}`
  }

  const formatHora = (hora: string) => hora.slice(0, 5)

  return (
    <>
      {/* Con turnos elegidos, lugar abajo para que la barra no tape el último. */}
      <div className={`w-full ${seleccion.size > 0 ? 'pb-40 sm:pb-24' : ''}`}>
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-white tracking-tight">
              Agenda de Turnos
            </h1>
            <p className="text-zinc-400 text-sm mt-1">
              Gestioná todos los turnos del local
            </p>
          </div>

          <div className="flex flex-wrap gap-3 w-full sm:w-auto">
            <select
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value)}
              className="bg-zinc-900 border border-zinc-800 text-white text-sm rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500/20 cursor-pointer"
            >
              <option value="todos">Todos los estados</option>
              <option value="pendiente">Pendientes</option>
              <option value="confirmado">Confirmados</option>
              <option value="cancelado">Cancelados</option>
            </select>

            <select
              value={filtroFecha}
              aria-label="Qué fechas mostrar"
              onChange={(e) => { setFiltroFecha(e.target.value as FiltroFechaTurnos); setDesde('') }}
              className="bg-zinc-900 border border-zinc-800 text-white text-sm rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500/20 cursor-pointer"
            >
              <option value="todos">Recientes y próximos</option>
              <option value="hoy">Hoy</option>
              <option value="semana">Esta semana</option>
            </select>

            <button
              onClick={() => setModalAbierto(true)}
              className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-black font-bold text-sm px-4 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              Nueva Reserva
            </button>
          </div>
        </div>

        {aviso && (
          <div role={aviso.ok ? 'status' : 'alert'} className={`flex items-start justify-between gap-3 rounded-xl px-4 py-3 mb-6 border text-sm ${aviso.ok ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-red-500/10 border-red-500/20 text-red-300'}`}>
            <p>{aviso.texto}</p>
            <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar el aviso" className="shrink-0 text-current opacity-70 hover:opacity-100 cursor-pointer">✕</button>
          </div>
        )}

        {/* Las señas que hay que devolver */}
        {senas.length > 0 && (
          <section className="mb-8 rounded-xl border border-red-500/30 bg-red-500/5 p-4 sm:p-5 flex flex-col gap-3">
            <h2 className="text-base font-bold text-white">Señas por devolver ({senas.length})</h2>
            <p className="text-xs text-zinc-400">
              Turnos cancelados con la seña pagada. Las de Mercado Pago se devuelven solas; si una no salió, dice por qué.
              Las de transferencia o efectivo las devolvés vos: cuando lo hagas, marcalo.
            </p>
            <ul className="flex flex-col gap-2">
              {senas.map((s) => (
                <li key={s.id} className="bg-zinc-950/70 border border-zinc-800 rounded-lg p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0 text-sm">
                    <p className="text-white font-semibold break-words">
                      {formatPrecio(s.monto)} · {s.cliente.nombre} · {s.servicio}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Turno del {formatFecha(s.fecha)} a las {s.hora} · {s.porMercadoPago ? 'Mercado Pago' : 'transferencia o efectivo'}
                    </p>
                    {s.detalle && <p className="text-xs text-zinc-300 mt-1">{s.detalle}</p>}
                    {!s.porMercadoPago && s.cliente.telefono && (
                      <a href={whatsappDe(s.cliente.telefono)} target="_blank" rel="noopener noreferrer" className="text-xs text-zinc-400 underline underline-offset-2">
                        Escribirle por WhatsApp
                      </a>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {s.porMercadoPago ? (
                      <button type="button" disabled={isPending}
                        onClick={() => hacer(async () => {
                          const r = await adminReintentarDevolucion(s.id, local.slug)
                          if (r.error) return r
                          setAviso({
                            ok: r.resultado === 'devuelta' || r.resultado === 'en_curso',
                            texto: r.resultado === 'devuelta' ? 'Listo: la seña quedó devuelta.'
                              : r.resultado === 'en_curso' ? 'Mercado Pago la está procesando: se marca sola cuando la confirme.'
                              : 'No salió: el motivo quedó escrito en la seña.',
                          })
                          return {}
                        })}
                        className={`${boton} text-zinc-200 bg-zinc-800 hover:bg-zinc-700`}>
                        {isPending && <Spinner className="w-3 h-3" />}Reintentar
                      </button>
                    ) : null}
                    <button type="button" disabled={isPending}
                      onClick={() => hacer(() => adminMarcarSenaDevuelta(s.id), 'Listo: la seña quedó como devuelta y salió de la caja.')}
                      className={`${boton} text-emerald-400 bg-emerald-400/10 hover:bg-emerald-400/20`}>
                      Ya la devolví
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Los seleccionados, para marcar varios juntos. Fija abajo de la pantalla: pegada
            arriba quedaba debajo del encabezado del panel (sticky, z-40) y no se veía al bajar
            hasta los turnos elegidos (capturas del 02/12). */}
        {seleccion.size > 0 && (
          <div className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-3xl rounded-xl border border-amber-500/30 bg-zinc-950/95 backdrop-blur shadow-2xl shadow-black/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-white font-semibold">
              {seleccion.size === 1 ? '1 turno seleccionado' : `${seleccion.size} turnos seleccionados`}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={isPending} onClick={() => marcar([...seleccion], 'vino')} className={`${boton} text-emerald-400 bg-emerald-400/10 hover:bg-emerald-400/20`}>
                Marcar que vinieron
              </button>
              <button type="button" disabled={isPending} onClick={() => marcar([...seleccion], 'no_vino')} className={`${boton} text-zinc-200 bg-zinc-800 hover:bg-zinc-700`}>
                Marcar que no vinieron
              </button>
              <button type="button" onClick={() => setSeleccion(new Set())} className={`${boton} text-zinc-400 hover:text-white`}>
                Limpiar
              </button>
            </div>
          </div>
        )}

        {/* Lista de turnos */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Spinner className="h-8 w-8 text-amber-400" />
          </div>
        ) : (
          <div className="space-y-3">
            {/* La lista trae un tramo de fechas, no la historia entera (ver adminGetTurnos). */}
            {filtroFecha === 'todos' && lista && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-500">
                <p>Turnos desde el {formatFecha(lista.desde)} en adelante.</p>
                <button
                  type="button"
                  onClick={() => setDesde(sumarDias(lista.desde, -30))}
                  className="self-start sm:self-auto text-zinc-300 hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Ver un mes más atrás
                </button>
              </div>
            )}
            {lista?.cortada && (
              <p role="status" className="text-xs rounded-lg px-3 py-2 border border-amber-500/30 bg-amber-500/10 text-amber-200">
                Se muestran los primeros {lista.tope} turnos. Para ver el resto, elegí &quot;Hoy&quot; o &quot;Esta semana&quot;, o exportá la lista.
              </p>
            )}
            {turnos.length === 0 && (
              <div className="bg-zinc-950 border border-zinc-900 rounded-xl p-8 text-center">
                <p className="text-zinc-400">No hay turnos para mostrar</p>
              </div>
            )}
            {seleccionables.length > 1 && (
              <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer w-fit">
                <input type="checkbox" className="accent-amber-500 w-4 h-4"
                  checked={seleccionables.every((t) => seleccion.has(t.id))}
                  onChange={(e) => setSeleccion(e.target.checked ? new Set(seleccionables.map((t) => t.id)) : new Set())} />
                Seleccionar todos los que ya pasaron ({seleccionables.length})
              </label>
            )}
            {turnos.map((turno) => {
              const cliente = clienteDelTurno(turno)
              const plazo = plazoDelTurno(turno, local.zonaHoraria)
              const activo = turno.estado !== 'cancelado'
              const vino = Boolean(turno.completado_at)
              // Un turno cancelado con la seña sin pagar no tiene nada pendiente:
              // la seña ya no se va a pagar.
              const sena = (turno.sena_monto ?? 0) > 0
                ? (!activo && turno.sena_estado === 'pendiente' ? 'no_se_pago' : turno.sena_estado)
                : null
              return (
                <div
                  key={turno.id}
                  data-turno={turno.id}
                  className="bg-zinc-950 border border-zinc-900 rounded-xl p-4 sm:p-5 shadow-lg flex flex-col lg:flex-row lg:flex-wrap justify-between items-start lg:items-center gap-4"
                >
                  <div className="flex-1 min-w-0 w-full lg:w-auto flex gap-3">
                    {activo && plazo.yaPaso && (
                      <input type="checkbox" aria-label="Seleccionar este turno" className="accent-amber-500 w-4 h-4 mt-1.5 shrink-0"
                        checked={seleccion.has(turno.id)} onChange={() => alternar(turno.id)} />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <h3 className="text-lg font-bold text-white">
                          {turno.servicios?.nombre || 'Servicio'}
                        </h3>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize ${statusColors[turno.estado] || 'bg-zinc-800 text-zinc-400'}`}>
                          {turno.estado}
                        </span>
                        {vino && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-emerald-500/10 text-emerald-300 border-emerald-500/20">Vino</span>
                        )}
                        {turno.no_vino && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-zinc-500/10 text-zinc-300 border-zinc-500/20">No vino</span>
                        )}
                        {turno.cobrado_at && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-sky-500/10 text-sky-300 border-sky-500/20">Cobrado</span>
                        )}
                        {activo && !vino && !turno.no_vino && turno.asistencia_confirmada_at && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-emerald-500/10 text-emerald-300 border-emerald-500/20">Confirmó que viene</span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-sm">
                        <div className="min-w-0">
                          <span className="text-zinc-500">Cliente:</span>{' '}
                          <span className="text-zinc-300 font-medium break-words">{cliente.nombre}</span>
                          {!cliente.conCuenta && <span className="text-zinc-600 text-xs"> (sin cuenta)</span>}
                        </div>
                        <div className="min-w-0">
                          <span className="text-zinc-500">{conMayuscula(local.palabras.profesional)}:</span>{' '}
                          <span className="text-zinc-300 font-medium">{turno.barberos?.nombre} {turno.barberos?.apellido}</span>
                        </div>
                        <div>
                          <span className="text-zinc-500">Fecha:</span>{' '}
                          <span className="text-zinc-300 font-medium">{formatFecha(turno.fecha)}</span>
                        </div>
                        <div>
                          <span className="text-zinc-500">Hora:</span>{' '}
                          <span className="text-zinc-300 font-medium">{formatHora(turno.hora)}</span>
                        </div>
                      </div>

                      {(cliente.telefono || cliente.email) && (
                        <p className="mt-2 text-xs text-zinc-500 break-all">
                          {cliente.telefono && (
                            <a href={whatsappDe(cliente.telefono)} target="_blank" rel="noopener noreferrer" className="text-zinc-300 underline underline-offset-2 mr-3">
                              WhatsApp
                            </a>
                          )}
                          {cliente.email}
                        </p>
                      )}
                      {activo && !plazo.yaPaso && turno.recordatorio_mail_at && !turno.asistencia_confirmada_at && (
                        <p className="mt-1 text-xs text-zinc-500">Le llegó el recordatorio por mail.</p>
                      )}

                      {/* Seña / método de pago */}
                      {sena && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-zinc-500">Seña:</span>
                          <span className="text-zinc-300 font-medium">
                            {formatPrecio(turno.sena_monto)}
                            {turno.metodo_pago ? ` · ${METODO_LABEL[turno.metodo_pago] ?? turno.metodo_pago}` : ''}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full font-semibold border ${COLOR_SENA[sena] ?? COLOR_SENA.pendiente}`}>
                            {sena === 'no_se_pago' ? 'No se pagó' : ESTADO_SENA[sena] ?? sena}
                          </span>
                        </div>
                      )}
                      {turno.estado === 'cancelado' && turno.cancelado_por && (
                        <p className="mt-2 text-xs text-zinc-500">
                          {turno.cancelado_por === 'cliente' ? 'Lo canceló el cliente.'
                            : turno.cancelado_por === 'local' ? 'Lo canceló el local.'
                            : 'Lo pidió el cliente fuera de plazo y el local lo canceló.'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
                    <p className="font-bold text-amber-400 text-lg sm:mr-1">{formatPrecio(turno.servicios?.precio)}</p>

                    <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                      {turno.estado === 'pendiente' && (
                        <button onClick={() => hacer(() => adminConfirmarTurno(turno.id, local.slug))} disabled={isPending}
                          className={`${boton} text-emerald-400 hover:text-emerald-300 bg-emerald-400/10 hover:bg-emerald-400/20`}>
                          Confirmar
                        </button>
                      )}

                      {sena === 'pendiente' && turno.metodo_pago !== 'mercadopago' && activo && (
                        <button onClick={() => hacer(() => adminConfirmarSena(turno.id))} disabled={isPending}
                          className={`${boton} text-amber-400 hover:text-amber-300 bg-amber-400/10 hover:bg-amber-400/20`}>
                          Confirmar seña
                        </button>
                      )}

                      {activo && plazo.yaPaso && (
                        <>
                          <button onClick={() => marcar([turno.id], vino ? 'ninguna' : 'vino')} disabled={isPending}
                            className={`${boton} ${vino ? 'text-emerald-300 bg-emerald-500/20' : 'text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700'}`}>
                            {vino ? '✓ Vino' : 'Vino'}
                          </button>
                          <button onClick={() => marcar([turno.id], turno.no_vino ? 'ninguna' : 'no_vino')} disabled={isPending}
                            className={`${boton} ${turno.no_vino ? 'text-zinc-200 bg-zinc-600' : 'text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700'}`}>
                            {turno.no_vino ? '✓ No vino' : 'No vino'}
                          </button>
                        </>
                      )}

                      {activo && local.plan.finanzas && (
                        <button onClick={() => hacer(() => adminCobrarSaldo(turno.id, !turno.cobrado_at), turno.cobrado_at ? 'Listo: se sacó el cobro de la caja.' : 'Listo: el saldo entró a la caja.')}
                          disabled={isPending}
                          title="El precio menos la seña pagada entra a la caja"
                          className={`${boton} ${turno.cobrado_at ? 'text-sky-300 bg-sky-500/20' : 'text-sky-300 bg-sky-500/10 hover:bg-sky-500/20'}`}>
                          {turno.cobrado_at ? '✓ Cobrado' : 'Cobrado'}
                        </button>
                      )}

                      {activo && aCancelar !== turno.id && (
                        <button onClick={() => setACancelar(turno.id)} disabled={isPending}
                          className={`${boton} text-red-400 hover:text-red-300 bg-red-400/10 hover:bg-red-400/20`}>
                          Cancelar
                        </button>
                      )}
                    </div>
                  </div>
                  {aCancelar === turno.id && (
                    <CancelarTurno
                      turno={turno}
                      fueraDePlazo={!plazo.enPlazo}
                      plazo={plazoEnPalabras(plazo.horas)}
                      pendiente={isPending}
                      onNo={() => setACancelar(null)}
                      onSi={(motivo, devolver) => hacer(async () => {
                        const r = await adminCancelarTurno(turno.id, local.slug, motivo, devolver)
                        setACancelar(null)
                        if (r.error) return r
                        setAviso({
                          ok: true,
                          texto: r.sena === 'a_devolver'
                            ? (r.devolucion === 'devuelta' ? 'Cancelado. La seña se devolvió por Mercado Pago.'
                              : r.devolucion === 'la_devuelve_el_local' ? 'Cancelado. La seña quedó en "Señas por devolver": devolvela y marcala.'
                              : 'Cancelado. La seña quedó en "Señas por devolver".')
                            : 'Cancelado.',
                        })
                        return {}
                      })}
                    />
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Modal de nueva reserva */}
      {modalAbierto && (
        <AdminNuevoTurnoModal
          onClose={() => setModalAbierto(false)}
          onSuccess={() => {
            loadTurnos()
            setAviso({ ok: true, texto: 'Turno creado y confirmado.' })
          }}
        />
      )}
    </>
  )
}

/**
 * Cancelar desde el panel (D2): si cancela el local, la seña pagada se devuelve
 * siempre. Si el cliente lo pidió cuando ya había pasado el plazo y el local
 * acepta, el local elige si se la devuelve.
 */
function CancelarTurno({ turno, fueraDePlazo, plazo, pendiente, onSi, onNo }: {
  turno: Turno
  fueraDePlazo: boolean
  plazo: string
  pendiente: boolean
  onSi: (motivo: MotivoCancelacion, devolver: boolean) => void
  onNo: () => void
}) {
  const [motivo, setMotivo] = useState<MotivoCancelacion>('local')
  const [devolver, setDevolver] = useState(false)
  const senaPagada = turno.sena_estado === 'pagada' && (turno.sena_monto ?? 0) > 0
  const [y, m, d] = turno.fecha.split('-')
  return (
    <div role="alertdialog" aria-label="¿Cancelar este turno?" className="w-full flex flex-col gap-3 border rounded-lg p-4 bg-red-500/5 border-red-500/20">
      <p className="text-sm font-semibold text-white">¿Cancelar este turno?</p>
      <p className="text-sm text-zinc-300">El {d}/{m}/{y} a las {turno.hora.slice(0, 5)} queda libre, y al cliente le llega un mail.</p>

      {fueraDePlazo && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-xs text-zinc-400 mb-1">¿Quién lo cancela?</legend>
          <label className="flex items-start gap-2 text-sm text-zinc-200 cursor-pointer">
            <input type="radio" name={`motivo-${turno.id}`} className="mt-0.5 accent-amber-500" checked={motivo === 'local'} onChange={() => setMotivo('local')} />
            El local
          </label>
          <label className="flex items-start gap-2 text-sm text-zinc-200 cursor-pointer">
            <input type="radio" name={`motivo-${turno.id}`} className="mt-0.5 accent-amber-500" checked={motivo === 'cliente_fuera_de_plazo'} onChange={() => setMotivo('cliente_fuera_de_plazo')} />
            Lo pidió el cliente, cuando ya había pasado el plazo ({plazo} del turno)
          </label>
        </fieldset>
      )}

      {senaPagada && (motivo === 'local' ? (
        <p className="text-xs text-zinc-400">
          {turno.mp_payment_id
            ? 'La seña se le devuelve por Mercado Pago, sola.'
            : 'La seña se pagó por transferencia o efectivo: queda en "Señas por devolver" para que se la devuelvas.'}
        </p>
      ) : (
        <label className="flex items-start gap-2 text-sm text-zinc-200 cursor-pointer">
          <input type="checkbox" className="mt-0.5 accent-amber-500" checked={devolver} onChange={(e) => setDevolver(e.target.checked)} />
          Devolverle la seña igual
        </label>
      ))}

      <div className="flex flex-col sm:flex-row gap-2">
        <button type="button" disabled={pendiente} onClick={() => onSi(motivo, motivo === 'local' ? true : devolver)}
          className="bg-red-500 hover:bg-red-400 text-white disabled:opacity-50 text-sm font-bold px-5 py-2.5 rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer">
          {pendiente && <Spinner className="h-4 w-4" />}
          Sí, cancelar
        </button>
        <button type="button" disabled={pendiente} onClick={onNo}
          className="border border-zinc-800 hover:border-zinc-600 text-zinc-200 text-sm font-semibold px-4 py-2.5 rounded-lg inline-flex items-center justify-center cursor-pointer disabled:opacity-50">
          No, lo mantengo
        </button>
      </div>
    </div>
  )
}
