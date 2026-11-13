'use client'

/**
 * El formulario del botón de arrepentimiento y del botón de baja: sin
 * registrarse ni iniciar sesión.
 *
 * Al mandarlo, el pedido queda guardado (migración 0019) y la página le da a la
 * persona su código en el momento. El equipo lo ve en la plataforma y responde
 * dentro de las 24 horas, al mail que dejó.
 *
 * Los botones de mail y de WhatsApp quedan como una copia para la persona: ya
 * no hacen falta para que el pedido llegue.
 */

import React, { useState, useTransition } from 'react'
import { registrarSolicitud, type TipoDeSolicitud } from '@/app/actions/solicitudes'
import { Spinner } from '@/components/ui/Spinner'

const QUE: Record<TipoDeSolicitud, { titulo: string; boton: string }> = {
  arrepentimiento: { titulo: 'Solicitud de arrepentimiento', boton: 'Pedir el arrepentimiento' },
  baja: { titulo: 'Solicitud de baja', boton: 'Pedir la baja' },
}

export function SolicitudForm({ tipo, producto, mail, whatsapp }: {
  tipo: TipoDeSolicitud
  producto: string
  /** El mail del producto, o null si todavía no está cargado. */
  mail: string | null
  /** El número de WhatsApp del producto (solo dígitos), o null. */
  whatsapp: string | null
}) {
  const [codigo, setCodigo] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [pendiente, startTransition] = useTransition()

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const datos = new FormData(e.currentTarget)
    datos.set('tipo', tipo)
    const valor = (k: string) => String(datos.get(k) ?? '').trim()
    setError('')
    startTransition(async () => {
      const r = await registrarSolicitud(datos)
      if (r.error || !r.codigo) {
        setError(r.error ?? 'No pudimos registrar el pedido. Probá de nuevo.')
        return
      }
      const lineas = [
        `${QUE[tipo].titulo} de ${producto}`,
        `Código: ${r.codigo}`,
        `Nombre: ${valor('nombre')}`,
        `Mail: ${valor('mail')}`,
        `Local: ${valor('local')}`,
        valor('detalle') ? `Detalle: ${valor('detalle')}` : '',
      ].filter(Boolean)
      setTexto(lineas.join('\n'))
      setCodigo(r.codigo)
    })
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
    } catch {
      setCopiado(false)
    }
  }

  if (codigo) {
    const asunto = `${QUE[tipo].titulo} ${codigo}`
    const secundario = 'inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-6 py-3.5 font-semibold text-white transition-colors'
    return (
      <div className="rounded-2xl border border-amber-400/30 bg-zinc-900/60 p-6 sm:p-8 flex flex-col gap-5" role="status">
        <div>
          <p className="text-sm text-zinc-400">Tu pedido quedó registrado. Este es su código:</p>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-amber-400 mt-1 break-all">{codigo}</p>
        </div>
        <p className="text-zinc-200 leading-relaxed">
          <strong className="text-white">No hace falta que hagas nada más.</strong> Te respondemos dentro de las 24
          horas, al mail que dejaste, con este código.
        </p>
        <p className="text-sm text-zinc-400">Si querés, guardate una copia o mandánosla también por acá:</p>
        <div className="flex flex-col sm:flex-row gap-3">
          {mail && (
            <a href={`mailto:${mail}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`} className={secundario}>
              Mandar por mail
            </a>
          )}
          {whatsapp && (
            <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer" className={secundario}>
              Mandar por WhatsApp
            </a>
          )}
          <button type="button" onClick={copiar} className={secundario}>
            {copiado ? 'Copiado' : 'Copiar el texto'}
          </button>
        </div>
        <pre className="whitespace-pre-wrap break-words rounded-xl bg-zinc-950 border border-white/5 p-4 text-sm text-zinc-300 font-mono">{texto}</pre>
      </div>
    )
  }

  const campo = 'w-full rounded-xl bg-zinc-950 border border-zinc-700 px-4 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20'
  return (
    <form onSubmit={enviar} className="rounded-2xl border border-white/10 bg-zinc-900/50 p-6 sm:p-8 flex flex-col gap-5">
      <p className="text-sm text-zinc-400">No hace falta registrarte ni iniciar sesión.</p>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-white">Nombre y apellido</span>
        <input name="nombre" required minLength={2} maxLength={120} autoComplete="name" className={campo} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-white">Tu mail</span>
        <input name="mail" type="email" required maxLength={200} autoComplete="email" className={campo} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-white">Nombre de tu local</span>
        <input name="local" required maxLength={120} className={campo} placeholder="Por ejemplo: Barbería El Tano" />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-white">
          {tipo === 'baja' ? 'Algo que quieras contarnos' : 'Algo que quieras aclarar'}{' '}
          <span className="font-normal text-zinc-500">(opcional)</span>
        </span>
        <textarea name="detalle" rows={3} maxLength={1000} className={campo} />
      </label>
      {/* Campo trampa para robots: una persona no lo ve ni lo completa. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          No completar
          <input name="sitio" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>
      )}
      <button
        type="submit"
        disabled={pendiente}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 px-6 py-3.5 font-bold text-zinc-950 transition-colors"
      >
        {pendiente && <Spinner className="h-4 w-4 text-zinc-950" />}
        {QUE[tipo].boton}
      </button>
    </form>
  )
}
