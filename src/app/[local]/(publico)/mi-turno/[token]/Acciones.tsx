'use client'

/**
 * Los botones de la página del link de un turno: confirmar que va (el
 * recordatorio, 0027), pagar la seña que falta, cancelar (dentro del plazo) y
 * dejar la reseña (cuando el local marcó que vino). La base revisa todo igual:
 * esto solo arma el pedido y muestra la respuesta.
 */

import React, { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { cancelarPorLink, confirmarAsistenciaPorLink, dejarResenaPorLink, pagarSenaPorLink } from '@/app/actions/mi-turno'
import { guardarLinkDelTurno } from '@/components/client/LinkDelTurno'
import { Confirmacion } from '@/components/ui/Confirmacion'
import { Spinner } from '@/components/ui/Spinner'

const conToken = (slug: string, token: string, extra: Record<string, string> = {}) => {
  const fd = new FormData()
  fd.append('local', slug)
  fd.append('token', token)
  for (const [k, v] of Object.entries(extra)) fd.append(k, v)
  return fd
}

/**
 * "Sí, voy" (0027): llega desde el botón del mail de recordatorio. Pide un
 * toque más a propósito: algunos correos abren los links solos para revisarlos,
 * y eso no tiene que contar como que el cliente confirmó.
 */
export function ConfirmarQueVoy({ slug, token }: { slug: string; token: string }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [pendiente, startTransition] = useTransition()

  const confirmar = () => startTransition(async () => {
    setError('')
    const r = await confirmarAsistenciaPorLink(conToken(slug, token))
    if (r.error) {
      setError(r.error)
      return
    }
    router.refresh()
  })

  return (
    <section aria-label="Confirmar que venís" className="bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-5 sm:p-6 flex flex-col gap-3">
      <h2 className="text-base font-bold text-white">¿Venís?</h2>
      <p className="text-sm text-zinc-400">Confirmalo y el local ya sabe que te espera.</p>
      <button type="button" onClick={confirmar} disabled={pendiente}
        className="self-start text-sm font-bold text-zinc-950 bg-white hover:bg-zinc-200 disabled:opacity-60 px-5 py-2.5 rounded-lg cursor-pointer flex items-center gap-2">
        {pendiente && <Spinner className="w-4 h-4 text-zinc-950" />}Sí, voy
      </button>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
    </section>
  )
}

export function CancelarTurno({ slug, token, plazo, conSena, whatsappDelLocal, abierto = false }: {
  slug: string; token: string; plazo: string; conSena: boolean; whatsappDelLocal: string
  /** Llega desde "No puedo ir" del recordatorio: la pregunta ya está abierta. */
  abierto?: boolean
}) {
  const router = useRouter()
  const [confirmando, setConfirmando] = useState(abierto)
  const [error, setError] = useState<{ texto: string; fueraDePlazo: boolean } | null>(null)
  const [pendiente, startTransition] = useTransition()
  const caja = useRef<HTMLDivElement>(null)

  // Desde "No puedo ir", en el celu la pregunta puede quedar abajo: se la trae a la vista.
  useEffect(() => {
    if (abierto) caja.current?.scrollIntoView({ block: 'center' })
  }, [abierto])

  const cancelar = () => startTransition(async () => {
    const r = await cancelarPorLink(conToken(slug, token))
    setConfirmando(false)
    if (r.error) {
      setError({ texto: r.error, fueraDePlazo: Boolean(r.fueraDePlazo) })
      return
    }
    router.refresh()
  })

  return (
    <div ref={caja} className="flex flex-col gap-3">
      {!confirmando ? (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => setConfirmando(true)}
            className="self-start text-sm font-bold text-red-400 hover:text-red-300 bg-red-400/10 hover:bg-red-400/20 px-5 py-2.5 rounded-lg cursor-pointer">
            Cancelar el turno
          </button>
          <p className="text-xs text-zinc-500">Se puede cancelar desde acá hasta {plazo}.</p>
        </div>
      ) : (
        <Confirmacion
          pregunta="¿Cancelar este turno?"
          detalle={conSena
            ? 'El horario queda libre para otra persona y se te devuelve la seña.'
            : 'El horario queda libre para otra persona.'}
          si="Sí, cancelar"
          no="No, lo mantengo"
          onSi={cancelar}
          onNo={() => setConfirmando(false)}
          pendiente={pendiente}
        />
      )}
      {error && (
        <div role="alert" className="text-sm rounded-lg px-4 py-3 border text-red-300 bg-red-500/10 border-red-500/20 flex flex-col gap-2">
          <p>{error.texto}</p>
          {error.fueraDePlazo && whatsappDelLocal && (
            <a href={whatsappDelLocal} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
              Escribile al local por WhatsApp
            </a>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Pagar la seña con Mercado Pago desde el link. Antes de salir guarda el link
 * en este navegador: la vuelta de Mercado Pago (/reserva-lista) no trae datos
 * en la dirección y lo muestra desde ahí.
 */
export function PagarSena({ slug, token, link, monto }: { slug: string; token: string; link: string; monto: string }) {
  const [error, setError] = useState('')
  const [pendiente, startTransition] = useTransition()

  const pagar = () => startTransition(async () => {
    setError('')
    const r = await pagarSenaPorLink(conToken(slug, token))
    if (r.error || !r.urlCheckout) {
      setError(r.error ?? 'No pudimos abrir Mercado Pago. Probá de nuevo en un rato.')
      return
    }
    guardarLinkDelTurno(slug, link)
    window.location.href = r.urlCheckout
  })

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={pagar} disabled={pendiente}
        className="self-start text-sm font-bold text-zinc-950 bg-white hover:bg-zinc-200 disabled:opacity-60 px-5 py-2.5 rounded-lg cursor-pointer flex items-center gap-2">
        {pendiente && <Spinner className="w-4 h-4 text-zinc-950" />}Pagar la seña de {monto} con Mercado Pago
      </button>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
    </div>
  )
}

export function ResenaDelTurno({ slug, token }: { slug: string; token: string }) {
  const router = useRouter()
  const [rating, setRating] = useState(5)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [pendiente, startTransition] = useTransition()

  const enviar = () => startTransition(async () => {
    const r = await dejarResenaPorLink(conToken(slug, token, { rating: String(rating), texto }))
    if (r.error) {
      setError(r.error)
      return
    }
    router.refresh()
  })

  return (
    <section className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-5 sm:p-6 flex flex-col gap-3">
      <h2 className="text-base font-bold text-white">¿Cómo te fue?</h2>
      <p className="text-xs text-zinc-500">Tu reseña sale en la página del local, con tu nombre y la inicial del apellido.</p>
      <div role="radiogroup" aria-label="Estrellas" className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} estrella${n > 1 ? 's' : ''}`}
            onClick={() => setRating(n)} className={`text-3xl leading-none cursor-pointer ${n <= rating ? 'text-amber-400' : 'text-zinc-700'}`}>★</button>
        ))}
      </div>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={500} aria-label="Tu reseña"
        placeholder="Contá en pocas palabras cómo te fue"
        className="w-full bg-zinc-950 border border-zinc-800 text-white text-sm rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500/20 resize-none" />
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      <button type="button" onClick={enviar} disabled={pendiente || texto.trim().length < 3}
        className="self-start text-sm font-bold text-black bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-5 py-2.5 rounded-lg cursor-pointer flex items-center gap-2">
        {pendiente && <Spinner className="w-4 h-4 text-black" />}Publicar reseña
      </button>
    </section>
  )
}
