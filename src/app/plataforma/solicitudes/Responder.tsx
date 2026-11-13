'use client'

/**
 * Responder un pedido: un botón que abre el mail de la persona con el código
 * ya escrito, y "Marcar como respondido" con una nota corta de qué se hizo.
 */

import React, { useState, useTransition } from 'react'
import { marcarSolicitudRespondida } from '@/app/actions/solicitudes'
import { Spinner } from '@/components/ui/Spinner'

const botonCls = 'bg-amber-500 hover:bg-amber-400 disabled:bg-amber-500/40 disabled:cursor-not-allowed text-black text-sm font-bold px-5 py-2.5 rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer'
const secundarioCls = 'border border-zinc-800 hover:border-zinc-600 text-zinc-200 text-sm font-semibold px-4 py-2.5 rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50'

export function Responder({ solicitud, codigo, mail, tipo }: { solicitud: string; codigo: string; mail: string; tipo: 'baja' | 'arrepentimiento' }) {
  const [abierto, setAbierto] = useState(false)
  const [nota, setNota] = useState('')
  const [error, setError] = useState('')
  const [pendiente, startTransition] = useTransition()

  const asunto = `${tipo === 'baja' ? 'Tu pedido de baja' : 'Tu pedido de arrepentimiento'} ${codigo}`
  const cuerpo = `Hola,\n\nRecibimos tu ${tipo === 'baja' ? 'pedido de baja' : 'pedido de arrepentimiento'}, con el código ${codigo}.\n\n`

  const marcar = () => startTransition(async () => {
    const fd = new FormData()
    fd.append('solicitud', solicitud)
    fd.append('nota', nota)
    const r = await marcarSolicitudRespondida(fd)
    setError(r.error ?? '')
  })

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <a href={`mailto:${mail}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`} className={secundarioCls}>
          Escribirle
        </a>
        {!abierto && (
          <button type="button" onClick={() => setAbierto(true)} className={secundarioCls}>Marcar como respondido</button>
        )}
      </div>
      {abierto && (
        <div className="flex flex-col gap-2 bg-zinc-950/60 border border-zinc-800 rounded-lg p-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-zinc-400">Qué se hizo (opcional)</span>
            <input
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={500}
              placeholder="Por ejemplo: baja hecha, se le confirmó por mail"
              className="w-full bg-zinc-900 border border-zinc-800 text-white text-sm rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <button type="button" disabled={pendiente} onClick={marcar} className={botonCls}>
              {pendiente && <Spinner className="h-4 w-4" />}
              Listo, respondido
            </button>
            <button type="button" disabled={pendiente} onClick={() => setAbierto(false)} className={secundarioCls}>Todavía no</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-2.5">{error}</p>}
    </div>
  )
}
