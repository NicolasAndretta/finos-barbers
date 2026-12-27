'use client'

import React, { useState, useTransition, useEffect, useRef } from 'react'
import Link from 'next/link'
import { getDisponibilidad, crearReserva, type MetodoPago, type ResultadoReserva } from '@/app/actions/reservas'
import { ahoraEnZona, sumarDias, MENSAJE_SIN_HORARIOS, type MotivoSinHorarios } from '@/lib/horarios'
import { Spinner } from '@/components/ui/Spinner'
import { useLocal } from '@/components/local/LocalProvider'
import { rutaLocal, whatsappLink } from '@/lib/local-datos'
import { conMayuscula } from '@/lib/rubros'
import { formatPrecio } from '@/lib/format'
import { plazoEnPalabras } from '@/lib/turnos-datos'
import { LinkDelTurno, guardarLinkDelTurno } from '@/components/client/LinkDelTurno'
import { anotarReservaHecha } from '@/components/ui/PwaInstallPrompt'
import { iniciales } from '@/lib/icono'
import type { ModoDeCobro } from '@/lib/cobros'

type Servicio = { id: string; nombre: string; duracion_minutos: number; precio: number; descripcion: string }
type Barbero = { id: string; nombre: string; apellido: string }
type Listo = Extract<ResultadoReserva, { ok: true }>

/** Los rubros donde la tijera es lo de siempre. En los demás, las iniciales de quien atiende. */
const RUBROS_CON_TIJERA = ['barberia', 'peluqueria']

/**
 * El dibujo de cada profesional en "¿Con quién te atendés?" (26/12/2026): la tijera era la
 * misma en todos los rubros, y en un local de uñas o de estética no va.
 */
function AvatarProfesional({ rubro, nombre, apellido }: { rubro: string; nombre: string; apellido: string }) {
  const conTijera = RUBROS_CON_TIJERA.includes(rubro)
  return (
    <div
      aria-hidden="true"
      className={`w-16 h-16 rounded-full mb-3 flex items-center justify-center ${
        conTijera ? 'bg-zinc-800 text-2xl' : 'bg-amber-400/10 border border-amber-400/30 text-amber-400 font-bold text-xl tracking-tight'
      }`}
    >
      {conTijera ? '✂️' : iniciales(`${nombre} ${apellido}`.trim()) || '·'}
    </div>
  )
}

/**
 * Reservar un turno, con cuenta o sin ella (Fase 7b).
 *
 * `cobro` dice cómo cobra la seña este local (lo decide el servidor, ver
 * lib/cobros.ts):
 *   online          → Mercado Pago o transferencia;
 *   muestra         → una demo: se puede elegir Mercado Pago para verlo, pero
 *                     no se cobra nada;
 *   sin_mercadopago → solo transferencia.
 *
 * `cliente`: si hay sesión, el nombre y el mail de la cuenta (para completar
 * los datos). El WhatsApp se pide siempre: no está en la cuenta.
 */
export function ReservaForm({ servicios, barberos, cobro, cliente }: {
  servicios: Servicio[]
  barberos: Barbero[]
  cobro: ModoDeCobro
  cliente: { nombre: string; email: string } | null
}) {
  // El local de la página: su seña, su alias y sus palabras ("barbero", "manicura").
  const local = useLocal()
  const Profesional = conMayuscula(local.palabras.profesional)
  const [step, setStep] = useState(1)
  const [servicioSeleccionado, setServicioSeleccionado] = useState<Servicio | null>(null)
  const [barberoSeleccionado, setBarberoSeleccionado] = useState<Barbero | null>(null)
  const [fecha, setFecha] = useState<string>('')
  const [horarios, setHorarios] = useState<string[]>([])
  // Por qué no hay horarios ese día (cerrado, de licencia...), para explicarlo.
  const [motivo, setMotivo] = useState<MotivoSinHorarios | undefined>()
  const [horaSeleccionada, setHoraSeleccionada] = useState<string>('')
  const [isPending, startTransition] = useTransition()
  const [isLoadingHorarios, setIsLoadingHorarios] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [tope, setTope] = useState(false)
  const [metodoPago, setMetodoPago] = useState<MetodoPago>(cobro === 'sin_mercadopago' ? 'transferencia' : 'mercadopago')
  const [listo, setListo] = useState<Listo | null>(null)
  const avisoRef = useRef<HTMLDivElement>(null)

  // El aviso de error está arriba del formulario y el botón de confirmar
  // abajo: en el celu quedaba fuera de la vista. Se lo trae al centro.
  useEffect(() => {
    if (errorMsg) avisoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [errorMsg])

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (step === 3 && fecha && barberoSeleccionado && servicioSeleccionado) {
      setHoraSeleccionada('')
      setIsLoadingHorarios(true)
      getDisponibilidad(barberoSeleccionado.id, fecha, servicioSeleccionado.id)
        .then((d) => { setHorarios(d.horarios); setMotivo(d.motivo) })
        .catch(() => { setHorarios([]); setMotivo(undefined) })
        .finally(() => setIsLoadingHorarios(false))
    }
  }, [fecha, barberoSeleccionado, servicioSeleccionado, step])
  /* eslint-enable react-hooks/set-state-in-effect */

  // Qué días se pueden elegir: de hoy hasta los días adelante que permite el
  // local, contando en la hora del local (no la del celular de quien reserva).
  const today = ahoraEnZona(local.zonaHoraria).fecha
  const maxDateStr = sumarDias(today, local.diasReserva)

  async function handleConfirmar(formData: FormData) {
    setErrorMsg('')
    setTope(false)
    startTransition(async () => {
      const res = await crearReserva(formData)
      if ('error' in res) {
        setErrorMsg(res.error)
        setTope(Boolean(res.tope))
        // Si otro ocupó el horario mientras el cliente decidía, se vuelve a
        // pedir la lista para que elija entre los que de verdad quedan libres.
        if (res.horarioOcupado && barberoSeleccionado && servicioSeleccionado) {
          setHoraSeleccionada('')
          getDisponibilidad(barberoSeleccionado.id, fecha, servicioSeleccionado.id)
            .then((d) => { setHorarios(d.horarios); setMotivo(d.motivo) })
            .catch(() => { setHorarios([]); setMotivo(undefined) })
        }
        return
      }
      // Antes de ir a Mercado Pago: el link queda guardado en este navegador,
      // porque la vuelta no trae datos en la dirección.
      guardarLinkDelTurno(local.slug, res.link)
      if (res.urlCheckout) {
        window.location.href = res.urlCheckout
        return
      }
      setListo(res)
    })
  }

  const campo = 'w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2.5 text-white placeholder:text-zinc-600 focus:ring-2 focus:ring-white/20 focus:border-white outline-none'

  if (listo) return <Confirmacion listo={listo} />

  return (
    <div className="w-full max-w-2xl mx-auto bg-zinc-950 border border-zinc-900 rounded-2xl p-5 sm:p-6 md:p-8 shadow-xl text-left">
      <div className="flex items-center justify-between mb-8">
        {[1, 2, 3].map((num) => (
          <div key={num} className="flex flex-col items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-colors ${step >= num ? 'bg-white border-white text-zinc-950' : 'bg-transparent border-zinc-800 text-zinc-600'}`}>
              {num}
            </div>
            <span className={`text-xs ${step >= num ? 'text-white font-medium' : 'text-zinc-600'}`}>
              {num === 1 ? 'Servicio' : num === 2 ? Profesional : 'Fecha'}
            </span>
          </div>
        ))}
      </div>

      {errorMsg && (
        <div ref={avisoRef} className="mb-6 p-4 rounded-lg bg-red-950/30 border border-red-800/50 text-red-400 text-sm">
          {errorMsg}
          {tope && local.whatsapp && (
            <a href={whatsappLink(local)} target="_blank" rel="noopener noreferrer" className="block mt-2 font-semibold text-red-300 underline underline-offset-2">
              Escribile al local por WhatsApp
            </a>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <h2 className="text-xl font-bold text-white mb-4">Elegí tu servicio</h2>
          {servicios.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setServicioSeleccionado(s)
                setStep(2)
              }}
              className="w-full text-left p-4 rounded-xl border border-zinc-800 bg-zinc-900/50 hover:bg-zinc-900 hover:border-white/30 transition-all flex justify-between items-center gap-3"
            >
              <div className="min-w-0">
                <p className="font-bold text-zinc-100">{s.nombre}</p>
                <p className="text-xs text-zinc-400 mt-1">{s.descripcion}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-bold text-white">{formatPrecio(s.precio)}</p>
                <p className="text-xs text-zinc-500 mt-1">{s.duracion_minutos} min</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="flex items-center gap-4 mb-4">
            <button onClick={() => setStep(1)} className="text-zinc-500 hover:text-white">
              &larr; Volver
            </button>
            <h2 className="text-xl font-bold text-white">¿Con quién te atendés?</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {barberos.map((b) => (
              <button
                key={b.id}
                onClick={() => {
                  setBarberoSeleccionado(b)
                  setStep(3)
                }}
                className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/50 hover:bg-zinc-900 hover:border-white/30 transition-all flex flex-col items-center text-center"
              >
                <AvatarProfesional rubro={local.rubro} nombre={b.nombre} apellido={b.apellido} />
                <p className="font-bold text-zinc-100">{b.nombre}</p>
                <p className="text-xs text-zinc-500">{b.apellido}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 3 && servicioSeleccionado && barberoSeleccionado && (
        <div className="space-y-6">
          <div className="flex items-center gap-4 mb-4">
            <button onClick={() => setStep(2)} className="text-zinc-500 hover:text-white">
              &larr; Volver
            </button>
            <h2 className="text-xl font-bold text-white">Elegí fecha y hora</h2>
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-2">Fecha</label>
            <input
              type="date"
              min={today}
              max={maxDateStr}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-3 text-white focus:ring-2 focus:ring-white/20 focus:border-white outline-none"
            />
          </div>

          {fecha && (
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-2">Horarios disponibles</label>
              {isLoadingHorarios ? (
                <div className="py-8 flex justify-center">
                  <Spinner className="w-6 h-6 text-white" />
                </div>
              ) : horarios.length > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-3">
                  {horarios.map((h) => (
                    <button
                      key={h}
                      onClick={() => setHoraSeleccionada(h)}
                      className={`py-2 rounded-lg text-sm font-medium transition-colors ${horaSeleccionada === h ? 'bg-white text-zinc-950' : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-white/30'}`}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-zinc-900/50 rounded-lg border border-zinc-800 text-center text-sm text-zinc-500">
                  {motivo ? MENSAJE_SIN_HORARIOS[motivo] : 'No hay horarios disponibles para esta fecha.'}
                </div>
              )}
            </div>
          )}

          {horaSeleccionada && (() => {
            const sena = Math.round((servicioSeleccionado.precio * local.senaPorcentaje) / 100)
            // La seña se paga siempre por adelantado — sin opción de pagar en el local.
            // Mercado Pago aparece solo si el local cobra online (o, en una demo, para mostrarlo).
            const metodos: { value: MetodoPago; label: string; desc: string }[] = [
              ...(cobro !== 'sin_mercadopago'
                ? [{ value: 'mercadopago' as const, label: 'Mercado Pago', desc: cobro === 'muestra' ? 'Tarjeta o dinero en cuenta (en la muestra no se cobra)' : 'Tarjeta o dinero en cuenta' }]
                : []),
              { value: 'transferencia', label: 'Transferencia', desc: local.aliasPago ? `Alias ${local.aliasPago}` : 'El local te pasa los datos para transferir' },
            ]
            return (
            <form action={handleConfirmar} className="pt-6 border-t border-zinc-900 flex flex-col gap-5">
              <div>
                <h3 className="text-lg font-bold text-white mb-4">Resumen</h3>
                <div className="space-y-2 text-sm text-zinc-400 bg-zinc-900/50 p-4 rounded-xl">
                  <p><strong className="text-zinc-200">Servicio:</strong> {servicioSeleccionado.nombre} ({formatPrecio(servicioSeleccionado.precio)})</p>
                  <p><strong className="text-zinc-200">{Profesional}:</strong> {barberoSeleccionado.nombre} {barberoSeleccionado.apellido}</p>
                  <p><strong className="text-zinc-200">Fecha:</strong> {fecha.split('-').reverse().join('/')}</p>
                  <p><strong className="text-zinc-200">Hora:</strong> {horaSeleccionada}</p>
                  {sena > 0 && (
                    <>
                      <div className="pt-2 mt-2 border-t border-zinc-800 flex justify-between items-center gap-3">
                        <span>Seña ({local.senaPorcentaje}%) para reservar</span>
                        <span className="text-amber-400 font-bold text-base">{formatPrecio(sena)}</span>
                      </div>
                      <p className="text-xs text-zinc-600">El resto ({formatPrecio(servicioSeleccionado.precio - sena)}) se abona en el local.</p>
                    </>
                  )}
                </div>
              </div>

              <fieldset className="flex flex-col gap-3">
                <legend className="text-sm font-semibold text-white mb-1">Tus datos</legend>
                {!cliente && (
                  <p className="text-xs text-zinc-500">
                    No hace falta crear una cuenta.{' '}
                    <Link href={`/login?local=${local.slug}&next=${encodeURIComponent(rutaLocal(local.slug, '/reservar'))}`} className="text-zinc-300 underline underline-offset-2">
                      ¿Ya tenés cuenta? Entrá
                    </Link>
                  </p>
                )}
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs text-zinc-400">Nombre y apellido</span>
                  <input name="nombre" required minLength={2} maxLength={80} autoComplete="name" defaultValue={cliente?.nombre ?? ''} className={campo} />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs text-zinc-400">WhatsApp (con código de área)</span>
                    <input name="telefono" type="tel" required inputMode="tel" autoComplete="tel" maxLength={30} placeholder="11 2345-6789" className={campo} />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs text-zinc-400">Mail (te mandamos el turno)</span>
                    <input name="email" type="email" required maxLength={200} autoComplete="email" defaultValue={cliente?.email ?? ''} className={campo} />
                  </label>
                </div>
                {/* Campo trampa para robots: una persona no lo ve ni lo completa. */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label>No completar<input name="sitio" tabIndex={-1} autoComplete="off" /></label>
                </div>
              </fieldset>

              {sena > 0 && (
                <div>
                  <p className="text-sm font-semibold text-white mb-3">¿Cómo querés dejar la seña?</p>
                  <div className="space-y-2">
                    {metodos.map(m => (
                      <label key={m.value}
                        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                          metodoPago === m.value ? 'border-amber-500/60 bg-amber-500/5' : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                        }`}>
                        <input type="radio" name="metodo_radio" value={m.value} checked={metodoPago === m.value}
                          onChange={() => setMetodoPago(m.value)} className="mt-0.5 accent-amber-500" />
                        <div className="min-w-0">
                          <p className="text-white text-sm font-semibold">{m.label}</p>
                          <p className="text-zinc-500 text-xs break-words">{m.desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-xs text-zinc-500">
                Podés cancelarlo hasta {plazoEnPalabras(local.cancelacionHoras)} del turno, con el link que te damos al
                reservar{sena > 0 ? '. Si lo cancelás a tiempo, se te devuelve la seña' : ''}.
              </p>

              <input type="hidden" name="local" value={local.slug} />
              <input type="hidden" name="servicio_id" value={servicioSeleccionado.id} />
              <input type="hidden" name="barbero_id" value={barberoSeleccionado.id} />
              <input type="hidden" name="fecha" value={fecha} />
              <input type="hidden" name="hora" value={horaSeleccionada} />
              <input type="hidden" name="metodo_pago" value={sena > 0 ? metodoPago : 'transferencia'} />
              <button
                type="submit"
                disabled={isPending}
                className="w-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold py-3 rounded-xl transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg"
              >
                {isPending && <Spinner className="w-5 h-5 text-zinc-950" />}
                {sena > 0 && metodoPago === 'mercadopago' ? `Pagar seña ${formatPrecio(sena)}` : 'Confirmar reserva'}
              </button>
            </form>
            )
          })()}
        </div>
      )}
    </div>
  )
}

/** La pantalla de "listo": el estado del turno, la seña si falta, y el link, siempre. */
function Confirmacion({ listo }: { listo: Listo }) {
  const local = useLocal()
  const pendiente = listo.estado === 'pendiente'
  // Ya reservó: desde ahora se le puede ofrecer instalar la app (fuera de la reserva).
  useEffect(() => anotarReservaHecha(local.slug), [local.slug])
  return (
    <div className="w-full max-w-2xl mx-auto bg-zinc-950 border border-zinc-900 rounded-2xl p-5 sm:p-6 md:p-8 shadow-xl flex flex-col items-center gap-5 text-center" role="status">
      <div className="w-16 h-16 rounded-full bg-emerald-500/15 flex items-center justify-center">
        <svg className="w-8 h-8 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
        </svg>
      </div>
      <div>
        <h3 className="text-xl font-bold text-white">{pendiente ? '¡Turno reservado!' : '¡Turno confirmado!'}</h3>
        {pendiente && !listo.muestra && <p className="text-sm text-zinc-400 mt-1">Queda confirmado cuando entra la seña.</p>}
      </div>

      {listo.muestra ? (
        // Una demo: se muestra cómo sería el pago, sin cobrar nada.
        <div className="text-sm text-zinc-400 max-w-md space-y-2">
          <p className="inline-block rounded-full bg-amber-500/10 border border-amber-500/30 px-3 py-1 text-xs font-semibold text-amber-300">Es una muestra: no se cobró nada</p>
          <p>
            En tu local, acá se abre Mercado Pago, se paga la seña de <span className="text-amber-400 font-bold">{formatPrecio(listo.sena)}</span> y
            la plata te cae directo en tu cuenta.
          </p>
        </div>
      ) : pendiente ? (
        <div className="text-sm text-zinc-400 max-w-md">
          {listo.sinMercadoPago && <p className="mb-2">No pudimos abrir el pago de Mercado Pago en este momento.</p>}
          {listo.alias ? (
            <>
              <p>Para confirmarlo, transferí la seña de <span className="text-amber-400 font-bold">{formatPrecio(listo.sena)}</span> al alias:</p>
              <p className="mt-2 inline-block max-w-full break-all bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-2 text-white font-mono">{listo.alias}</p>
              <p className="mt-2 text-xs text-zinc-600">Mandale el comprobante al local por WhatsApp y listo.</p>
            </>
          ) : (
            <p>Para confirmarlo, el local te pasa los datos para transferir la seña de <span className="text-amber-400 font-bold">{formatPrecio(listo.sena)}</span>.</p>
          )}
        </div>
      ) : null}

      <LinkDelTurno link={listo.link} nombreLocal={local.nombre} />

      <p className="text-xs text-zinc-500 max-w-md">
        {local.estado === 'demo'
          // En una muestra no sale ningún mail (con o sin seña): no mostrar el aviso de
          // falla, que el dueño lee como un error, y contarle lo que pasaría en su local.
          ? 'En tu local, a tu cliente le llega este turno por mail, con el link para verlo o cancelarlo, y a vos te avisamos por mail.'
          : listo.mail
            ? 'También te lo mandamos por mail.'
            : 'No pudimos mandarte el mail: guardate el link ahora.'}{' '}
        Podés cancelarlo hasta {plazoEnPalabras(listo.cancelacionHoras)} del turno.
      </p>

      <a href={listo.link} className="bg-white hover:bg-zinc-200 text-zinc-950 font-bold px-6 py-3 rounded-xl transition-colors">
        Ver mi turno
      </a>
    </div>
  )
}
