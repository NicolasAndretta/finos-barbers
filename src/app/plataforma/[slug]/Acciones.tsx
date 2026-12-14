'use client'

/**
 * Los botones de la ficha de un local (Fase 6). Cada uno llama a una acción
 * de app/actions/plataforma.ts, que pasa por una función de la base que
 * revisa el permiso. Las acciones refrescan la página solas (revalidatePath).
 */

import React, { useActionState, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  activarLocal, cambiarEstadoLocal, cambiarPlan, extenderMuestra, invitarDueno, otroLinkDeDueno, pausarLocal, quitarDueno,
  registrarPagoLocal, type EstadoInvitar, type EstadoPago, type ResultadoActivar,
} from '@/app/actions/plataforma'
import { cuantoLeQueda, diaYMes, NOMBRE_MEDIO, type DuenoDelLocal, type OpcionDePlan, type ResumenLocal } from '@/lib/plataforma-datos'
import { diaYMesCorto } from '@/lib/cobro'
import { formatPrecio } from '@/lib/format'
import { Spinner } from '@/components/ui/Spinner'
import { Confirmacion } from '@/components/ui/Confirmacion'

const inputCls = 'w-full bg-zinc-900 border border-zinc-800 text-white rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-amber-500/20'
const botonCls = 'bg-amber-500 hover:bg-amber-400 disabled:bg-amber-500/40 disabled:cursor-not-allowed text-black text-sm font-bold px-5 py-2.5 rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer'
const botonSecundarioCls = 'border border-zinc-800 hover:border-zinc-600 text-zinc-200 text-sm font-semibold px-4 py-2 rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50'

function Aviso({ ok, texto }: { ok: boolean; texto?: string }) {
  if (!texto) return null
  return (
    <p role={ok ? 'status' : 'alert'} className={`text-sm rounded-lg px-4 py-2.5 border ${ok ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' : 'text-red-400 bg-red-500/10 border-red-500/20'}`}>
      {texto}
    </p>
  )
}

const conLocal = (slug: string, extra: Record<string, string> = {}) => {
  const fd = new FormData()
  fd.append('local', slug)
  for (const [k, v] of Object.entries(extra)) fd.append(k, v)
  return fd
}

// ─── Un link, para copiar o mandar por WhatsApp ─────────────────────────────

function LinkParaCompartir({ link, mensaje, etiqueta }: { link: string; mensaje: string; etiqueta: string }) {
  const [copiado, setCopiado] = useState(false)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      // Sin permiso para el portapapeles: queda el campo para copiarlo a mano.
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <input readOnly value={link} aria-label={etiqueta} onFocus={(e) => e.currentTarget.select()} className={`${inputCls} text-xs sm:text-sm font-mono`} />
      <div className="flex flex-col sm:flex-row gap-2">
        <button type="button" onClick={copiar} className={botonSecundarioCls}>{copiado ? '✓ Copiado' : 'Copiar el link'}</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener noreferrer" className={botonSecundarioCls}>
          Mandarlo por WhatsApp
        </a>
      </div>
    </div>
  )
}

export function CompartirLink({ link, nombre, muestra }: { link: string; nombre: string; muestra: boolean }) {
  const mensaje = muestra
    ? `¡Hola! Te armé una muestra de cómo se vería la página de turnos de ${nombre}: ${link}\nPodés probar reservar un turno: es de prueba.`
    : `Reservá tu turno en ${nombre}: ${link}`
  return <LinkParaCompartir link={link} mensaje={mensaje} etiqueta="El link de la página" />
}

// ─── Los dueños ──────────────────────────────────────────────────────────────

function mensajeDeInvitacion(nombreLocal: string, link: string) {
  return `¡Hola! Este es tu link para entrar al panel de ${nombreLocal}: elegís tu contraseña y listo.\nSirve una sola vez y vence en una hora.\n${link}`
}

export function Duenos({ slug, nombreLocal, duenos, cantidad, puedeManejar }: {
  slug: string; nombreLocal: string; duenos: DuenoDelLocal[] | null; cantidad: number; puedeManejar: boolean
}) {
  const [estado, invitar, invitando] = useActionState<EstadoInvitar, FormData>(invitarDueno, {})
  const [, startTransition] = useTransition()
  const [otro, setOtro] = useState<{ link?: string; error?: string; de?: string }>({})
  const [errorQuitar, setErrorQuitar] = useState('')
  const [trabajando, setTrabajando] = useState<string | null>(null)
  const [aSacar, setASacar] = useState<string | null>(null)

  const sacarOtroLink = async (d: DuenoDelLocal) => {
    setTrabajando(d.id)
    const r = await otroLinkDeDueno(conLocal(slug, { usuario: d.id }))
    setOtro({ ...r, de: d.id })
    setTrabajando(null)
  }
  const quitar = async (d: DuenoDelLocal) => {
    setTrabajando(d.id)
    const r = await quitarDueno(conLocal(slug, { usuario: d.id }))
    setErrorQuitar(r.error ?? '')
    setTrabajando(null)
    setASacar(null)
  }

  return (
    <div className="flex flex-col gap-5">
      {duenos === null ? (
        <p className="text-sm text-zinc-400">
          {cantidad ? `Tiene ${cantidad} dueño(s).` : 'No tiene dueño.'} En un local activo, los dueños los maneja el admin.
        </p>
      ) : duenos.length === 0 ? (
        <p className="text-sm text-zinc-400">Todavía no tiene dueño.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {duenos.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 bg-zinc-900/60 border border-zinc-800 rounded-lg p-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white break-all">{d.nombre || d.email}</p>
                  <p className="text-xs text-zinc-500 break-all">
                    {d.email} · {d.entro ? 'ya entró' : 'todavía no entró'}
                  </p>
                </div>
                {puedeManejar && (
                  <div className="flex gap-2 shrink-0">
                    {!d.entro && (
                      <button type="button" disabled={trabajando === d.id} onClick={() => sacarOtroLink(d)} className={botonSecundarioCls}>
                        Sacar otro link
                      </button>
                    )}
                    <button type="button" disabled={trabajando === d.id} onClick={() => setASacar(d.id)} className={`${botonSecundarioCls} text-red-400`}>
                      Sacar
                    </button>
                  </div>
                )}
              </div>
              {aSacar === d.id && (
                <Confirmacion
                  pregunta={`¿Sacar a ${d.email} como dueño?`}
                  detalle="La cuenta no se borra: deja de administrar este local."
                  si="Sí, sacarlo"
                  onSi={() => quitar(d)}
                  onNo={() => setASacar(null)}
                  pendiente={trabajando === d.id}
                />
              )}
              {otro.de === d.id && otro.error && <Aviso ok={false} texto={otro.error} />}
              {otro.de === d.id && otro.link && (
                <LinkParaCompartir link={otro.link} mensaje={mensajeDeInvitacion(nombreLocal, otro.link)} etiqueta={`El link de ${d.email}`} />
              )}
            </li>
          ))}
        </ul>
      )}
      <Aviso ok={false} texto={errorQuitar} />

      {puedeManejar && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const datos = new FormData(e.currentTarget)
            startTransition(() => invitar(datos))
          }}
          className="flex flex-col gap-3 border-t border-zinc-900 pt-5"
        >
          <p className="text-sm font-semibold text-white">Invitar a un dueño</p>
          <input type="hidden" name="local" value={slug} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input name="nombre" required placeholder="Nombre" aria-label="Nombre del dueño" className={inputCls} />
            <input name="apellido" placeholder="Apellido" aria-label="Apellido del dueño" className={inputCls} />
            <input name="email" type="email" required placeholder="Mail" aria-label="Mail del dueño" className={inputCls} />
          </div>
          <div>
            <button type="submit" disabled={invitando} className={botonCls}>
              {invitando && <Spinner className="h-4 w-4" />}
              Invitar
            </button>
          </div>
          {!invitando && estado.error && <Aviso ok={false} texto={estado.error} />}
          {!invitando && estado.yaTeniaCuenta && (
            <Aviso ok texto={`Listo: ${estado.email} ya tenía cuenta, así que entra con su contraseña de siempre (si no se acuerda, "¿Olvidaste tu contraseña?" en el login).`} />
          )}
          {!invitando && estado.link && (
            <div className="flex flex-col gap-2">
              <Aviso ok texto={`Listo: ${estado.email} es dueño. Pasale este link para que elija su contraseña (sirve una vez y vence en una hora):`} />
              <LinkParaCompartir link={estado.link} mensaje={mensajeDeInvitacion(nombreLocal, estado.link)} etiqueta="El link de invitación" />
            </div>
          )}
        </form>
      )}
    </div>
  )
}

// ─── Activar ─────────────────────────────────────────────────────────────────

/** Las opciones de plan, como tarjetas para tocar (sirve en el celu). */
function ElegirPlan({ planes, elegido, onElegir, nombre }: { planes: OpcionDePlan[]; elegido: string; onElegir: (p: OpcionDePlan['codigo']) => void; nombre: string }) {
  return (
    <div role="radiogroup" aria-label={nombre} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {planes.map((p) => (
        <button
          key={p.codigo}
          type="button"
          role="radio"
          aria-checked={elegido === p.codigo}
          onClick={() => onElegir(p.codigo)}
          className={`text-left rounded-lg border px-4 py-3 cursor-pointer transition-colors ${elegido === p.codigo ? 'border-amber-500 bg-amber-500/10' : 'border-zinc-800 hover:border-zinc-600'}`}
        >
          <span className="block text-sm font-bold text-white">{p.nombre}</span>
          <span className="block text-xs text-zinc-400">{formatPrecio(p.precio)} por mes · {p.maxProfesionales === null ? 'profesionales sin límite' : p.maxProfesionales === 1 ? '1 profesional' : `hasta ${p.maxProfesionales} profesionales`}</span>
        </button>
      ))}
    </div>
  )
}

export function Activar({ slug, faltan, turnosDePrueba, planes, planActual }: { slug: string; faltan: string[]; turnosDePrueba: number; planes: OpcionDePlan[]; planActual: ResumenLocal['plan'] }) {
  const [seguro, setSeguro] = useState(false)
  const [plan, setPlan] = useState<ResumenLocal['plan']>(planActual)
  const [resultado, setResultado] = useState<ResultadoActivar>({})
  const [pendiente, startTransition] = useTransition()
  const router = useRouter()
  const elegido = planes.find((p) => p.codigo === plan)

  // Al activarse, esta sección desaparece (es solo de las muestras): el aviso
  // de cuánto se borró lo muestra la ficha, arriba.
  const activar = () => startTransition(async () => {
    const r = await activarLocal(conLocal(slug, { plan }))
    if (r.borrados) router.replace(`/plataforma/${slug}?activado=${r.borrados.turnos}`)
    else setResultado(r)
  })
  if (faltan.length) {
    return <p className="text-sm text-zinc-400">Para activarla falta: {faltan.join(', ')}.</p>
  }
  return (
    <div className="flex flex-col gap-3">
      {!seguro ? (
        <div>
          <button type="button" onClick={() => setSeguro(true)} className={botonCls}>Activar el local</button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 bg-amber-500/5 border border-amber-500/20 rounded-lg p-4">
          <p className="text-sm font-semibold text-white">¿Con qué plan arranca?</p>
          <ElegirPlan planes={planes} elegido={plan} onElegir={setPlan} nombre="El plan con el que arranca" />
          <p className="text-sm text-zinc-200">
            {elegido ? `Arranca en el plan ${elegido.nombre} (${formatPrecio(elegido.precio)} por mes), con 30 días gratis. ` : ''}
            {turnosDePrueba
              ? `Se van a borrar ${turnosDePrueba} turno(s) de prueba, y los pedidos, la caja y las reseñas de prueba. No se puede deshacer.`
              : 'Se borra lo de prueba que haya (pedidos, caja, reseñas). No se puede deshacer.'}
          </p>
          <p className="text-xs text-zinc-400">
            Antes de activar, el dueño tiene que conocer los{' '}
            <a href="/terminos" target="_blank" rel="noopener" className="text-zinc-200 underline underline-offset-2">términos y condiciones</a>{' '}
            y la <a href="/privacidad" target="_blank" rel="noopener" className="text-zinc-200 underline underline-offset-2">política de privacidad</a>:
            al activar, los acepta.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={pendiente}
              onClick={activar}
              className={botonCls}
            >
              {pendiente && <Spinner className="h-4 w-4" />}
              Sí, activar
            </button>
            <button type="button" disabled={pendiente} onClick={() => setSeguro(false)} className={botonSecundarioCls}>Todavía no</button>
          </div>
        </div>
      )}
      <Aviso ok={false} texto={resultado.error} />
    </div>
  )
}

// ─── Los otros estados ───────────────────────────────────────────────────────

type Cambio = {
  id: string; a: ResumenLocal['estado']; texto: string; explicacion: string; soloAdmin: boolean; pregunta: string; detalle: string; si: string
  /** Pausar (0028): por qué. */
  motivo?: 'pago' | 'revision'
}

const CAMBIOS: Record<ResumenLocal['estado'], Cambio[]> = {
  demo: [{
    id: 'archivar', a: 'archivado', texto: 'Archivar la muestra', explicacion: 'Si no se vendió. El link deja de andar; se puede revivir cuando quieras.', soloAdmin: false,
    pregunta: '¿Archivar la muestra?', si: 'Sí, archivar',
    detalle: 'Quien abra el link va a ver "Esta página ya no está disponible". Vos la seguís viendo, con un cartel de archivada, y la podés revivir cuando quieras.',
  }],
  archivado: [{
    id: 'revivir', a: 'demo', texto: 'Revivir la muestra', explicacion: 'Vuelve a ser una muestra, con todo lo que tenía, por 30 días.', soloAdmin: false,
    pregunta: '¿Revivir la muestra?', si: 'Sí, revivir', detalle: 'El link vuelve a andar, con todo lo que tenía, y vence en 30 días.',
  }],
  // La pausa (0028): el público ve un aviso, no se borra nada, el dueño sigue entrando a su panel.
  activo: [{
    id: 'pausar-pago', a: 'suspendido', motivo: 'pago', texto: 'Pausar por falta de pago', soloAdmin: true,
    explicacion: 'A los 35 días sin pagar. Vuelve sola apenas anotás su pago.',
    pregunta: '¿Pausar el local por falta de pago?', si: 'Sí, pausar',
    detalle: 'Su página muestra un aviso y deja de tomar reservas. El dueño sigue entrando a su panel y no se borra nada. Apenas anotás su pago, vuelve sola.',
  }, {
    id: 'pausar-revision', a: 'suspendido', motivo: 'revision', texto: 'Pausar para revisarlo', soloAdmin: true,
    explicacion: 'Si parece trucho o hay algo raro. Vuelve cuando lo reactivás.',
    pregunta: '¿Pausar el local para revisarlo?', si: 'Sí, pausar',
    detalle: 'Su página muestra un aviso y deja de tomar reservas (y de mandar mails). El dueño sigue entrando a su panel y no se borra nada. Vuelve cuando lo reactivás.',
  }],
  suspendido: [{
    id: 'reactivar', a: 'activo', texto: 'Reactivar', soloAdmin: true,
    explicacion: 'Su página vuelve a tomar reservas. Si se pausó por el pago, anotá el pago (en Cobro): vuelve sola.',
    pregunta: '¿Reactivar el local?', si: 'Sí, reactivar', detalle: 'Su página vuelve a tomar reservas.',
  }],
}

export function CambiarEstado({ slug, estado, esAdmin, muestraHasta }: { slug: string; estado: ResumenLocal['estado']; esAdmin: boolean; muestraHasta: string | null }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [pendiente, startTransition] = useTransition()
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const opciones = CAMBIOS[estado]
  const cambiar = (o: Cambio) => startTransition(async () => {
    const r = o.motivo
      ? await pausarLocal(conLocal(slug, { motivo: o.motivo }))
      : await cambiarEstadoLocal(conLocal(slug, { estado: o.a }))
    setError(r.error ?? '')
    setConfirmando(null)
    // Sin el "?nueva" de cuando se creó: el aviso pasa a ser el del cambio.
    if (!r.error) router.replace(`/plataforma/${slug}?cambio=${o.a}`)
  })

  return (
    <div className="flex flex-col gap-3">
      {estado === 'demo' && muestraHasta && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            disabled={pendiente}
            onClick={() => startTransition(async () => setError((await extenderMuestra(conLocal(slug))).error ?? ''))}
            className={`${botonSecundarioCls} shrink-0`}
          >
            {pendiente && <Spinner className="h-4 w-4" />}
            Sumar 30 días
          </button>
          <p className="text-xs text-zinc-500">
            Se archiva sola el {diaYMes(muestraHasta)} ({cuantoLeQueda(muestraHasta)}) si nadie la extiende.
          </p>
        </div>
      )}
      {opciones.map((o) => (
        o.soloAdmin && !esAdmin ? (
          <p key={o.id} className="text-sm text-zinc-400">{o.texto}: lo hace solo el admin.</p>
        ) : confirmando === o.id ? (
          <Confirmacion tono="aviso" key={o.id} pregunta={o.pregunta} detalle={o.detalle} si={o.si} onSi={() => cambiar(o)} onNo={() => setConfirmando(null)} pendiente={pendiente} />
        ) : (
          <div key={o.id} className="flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="button"
              disabled={pendiente}
              onClick={() => setConfirmando(o.id)}
              className={`${botonSecundarioCls} shrink-0`}
            >
              {o.texto}
            </button>
            <p className="text-xs text-zinc-500">{o.explicacion}</p>
          </div>
        )
      ))}
      <Aviso ok={false} texto={error} />
    </div>
  )
}

/**
 * El plan (Fase 7). En una muestra, el equipo la muestra en cada plan (lo que
 * se ve cambia en el momento). En un local activo es lo que se cobra: lo
 * cambia solo el admin, y la base revisa que entren sus profesionales.
 */
export function CambiarPlan({ slug, estado, plan, planes, esAdmin }: { slug: string; estado: ResumenLocal['estado']; plan: ResumenLocal['plan']; planes: OpcionDePlan[]; esAdmin: boolean }) {
  const [elegido, setElegido] = useState<ResumenLocal['plan']>(plan)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [pendiente, startTransition] = useTransition()
  const enUso = estado === 'activo' || estado === 'suspendido'
  const actual = planes.find((p) => p.codigo === plan)

  if (enUso && !esAdmin) {
    return <p className="text-sm text-zinc-400">Plan {actual?.nombre ?? plan}. El plan de un local activo lo cambia solo el admin.</p>
  }
  const guardar = () => startTransition(async () => {
    const r = await cambiarPlan(conLocal(slug, { plan: elegido }))
    setAviso(r.error ? { ok: false, texto: r.error } : { ok: true, texto: enUso ? 'Listo: el plan cambió.' : 'Listo: la muestra ya se ve en ese plan.' })
  })
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-zinc-500">
        {enUso
          ? 'Es lo que se cobra. Si baja de plan, no se borra nada: se esconde lo que el plan nuevo no trae.'
          : `Ahora se ve en ${actual?.nombre ?? plan}. Elegí otro para mostrarle al dueño qué trae cada uno: la página cambia en el momento. No es el plan que va a pagar: ese se elige al activarla.`}
      </p>
      <ElegirPlan planes={planes} elegido={elegido} onElegir={(p) => { setElegido(p); setAviso(null) }} nombre={enUso ? 'El plan del local' : 'Mostrarla en el plan'} />
      <div>
        <button type="button" disabled={pendiente || elegido === plan} onClick={guardar} className={botonSecundarioCls}>
          {pendiente && <Spinner className="h-4 w-4" />}
          {enUso ? 'Cambiar el plan' : 'Mostrarla en este plan'}
        </button>
      </div>
      {aviso && <Aviso ok={aviso.ok} texto={aviso.texto} />}
    </div>
  )
}


// ─── El cobro (0028) ─────────────────────────────────────────────────────────

/**
 * Avisarle al local que vence (o que se pausó), con el mensaje ya armado: por
 * su WhatsApp o por mail a sus dueños. Lo puede usar todo el equipo.
 */
export function AvisarCobro({ mensaje, whatsapp, mails, nombre }: { mensaje: string; whatsapp: string | null; mails: string[]; nombre: string }) {
  const [copiado, setCopiado] = useState(false)
  const asunto = `Tu página de ${nombre}: el pago del plan`
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(mensaje)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      // Sin permiso para el portapapeles: el mensaje está a la vista para copiarlo a mano.
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-3 whitespace-pre-line">{mensaje}</p>
      <div className="flex flex-col sm:flex-row flex-wrap gap-2">
        {whatsapp && (
          <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener noreferrer" className={botonCls}>
            Avisarle por WhatsApp
          </a>
        )}
        {mails.length > 0 && (
          <a href={`mailto:${mails.join(',')}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(mensaje)}`} className={botonSecundarioCls}>
            Avisarle por mail
          </a>
        )}
        <button type="button" onClick={copiar} className={botonSecundarioCls}>{copiado ? '✓ Copiado' : 'Copiar el mensaje'}</button>
      </div>
      {!whatsapp && !mails.length && <p className="text-xs text-zinc-500">No tiene WhatsApp cargado: copiá el mensaje y mandáselo por donde hablen.</p>}
    </div>
  )
}

/**
 * Anotar un pago del plan (solo el admin). El monto sale del precio del plan
 * por los meses (el año: pagás 10, usás 12), y se puede cambiar.
 */
export function RegistrarPago({ slug, precio, plan }: { slug: string; precio: number; plan: string }) {
  const [abierto, setAbierto] = useState(false)
  const [meses, setMeses] = useState(1)
  const [monto, setMonto] = useState(String(precio))
  const [montoTocado, setMontoTocado] = useState(false)
  const [medio, setMedio] = useState('transferencia')
  const [nota, setNota] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [resultado, setResultado] = useState<EstadoPago | null>(null)
  const [pendiente, startTransition] = useTransition()

  const sugerido = (m: number) => String(precio * (m === 12 ? 10 : m))
  const cambiarMeses = (m: number) => {
    setMeses(m)
    if (!montoTocado) setMonto(sugerido(m))
  }
  const montoNumero = Number(monto.replace(/[^\d]/g, '')) || 0
  const anotar = () => startTransition(async () => {
    const r = await registrarPagoLocal(conLocal(slug, { meses: String(meses), monto: String(montoNumero), medio, nota }))
    setConfirmando(false)
    setResultado(r)
    if (!r.error) {
      setAbierto(false)
      setNota('')
      setMontoTocado(false)
      setMeses(1)
      setMonto(sugerido(1))
    }
  })

  return (
    <div className="flex flex-col gap-3">
      {resultado && !resultado.error && resultado.hasta && (
        <Aviso ok texto={`Pago anotado: cubre del ${diaYMesCorto(resultado.desde!)} al ${diaYMesCorto(resultado.hasta)}.${resultado.reactivado ? ' Su página volvió a andar.' : ''}`} />
      )}
      {!abierto ? (
        <div>
          <button type="button" onClick={() => { setAbierto(true); setResultado(null) }} className={botonSecundarioCls}>Anotar un pago</button>
        </div>
      ) : (
        <div className="flex flex-col gap-4 bg-zinc-900/60 border border-zinc-800 rounded-lg p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-400">
              Cuántos meses paga
              <select value={meses} onChange={(e) => cambiarMeses(Number(e.target.value))} className={inputCls}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>{m === 1 ? '1 mes' : m === 12 ? '12 meses (el año: paga 10)' : `${m} meses`}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-400">
              Cuánto pagó (pesos)
              <input inputMode="numeric" value={monto} onChange={(e) => { setMonto(e.target.value); setMontoTocado(true) }} className={inputCls} />
            </label>
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-xs font-semibold text-zinc-400 mb-1.5">Cómo pagó</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(NOMBRE_MEDIO).map(([valor, nombreMedio]) => (
                <button key={valor} type="button" role="radio" aria-checked={medio === valor} onClick={() => setMedio(valor)}
                  className={`text-sm rounded-lg border px-3 py-2 cursor-pointer transition-colors ${medio === valor ? 'border-amber-500 bg-amber-500/10 text-white' : 'border-zinc-800 text-zinc-300 hover:border-zinc-600'}`}>
                  {nombreMedio}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-400">
            Nota (opcional)
            <input value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} className={inputCls} placeholder="Ej.: transferencia del 14/12" />
          </label>
          {confirmando ? (
            <Confirmacion
              tono="aviso"
              pregunta={`¿Anotar ${formatPrecio(montoNumero)} por ${meses === 1 ? '1 mes' : `${meses} meses`} del plan ${plan}?`}
              detalle="Corre la fecha hasta la que está pago. Si estaba pausado por no pagar, su página vuelve a andar."
              si="Sí, anotar"
              onSi={anotar}
              onNo={() => setConfirmando(false)}
              pendiente={pendiente}
            />
          ) : (
            <div className="flex flex-col sm:flex-row gap-2">
              <button type="button" disabled={montoNumero <= 0} onClick={() => setConfirmando(true)} className={botonCls}>Anotar el pago</button>
              <button type="button" onClick={() => setAbierto(false)} className={botonSecundarioCls}>Cancelar</button>
            </div>
          )}
        </div>
      )}
      {resultado?.error && <Aviso ok={false} texto={resultado.error} />}
    </div>
  )
}
