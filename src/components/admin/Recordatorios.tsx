'use client'

/**
 * Los recordatorios del próximo día con turnos (0025), en el inicio del panel.
 *
 * Un botón de WhatsApp por cliente, con el mensaje ya escrito: al tocarlo se
 * abre el WhatsApp del local y queda anotado que se le recordó (lo ve cualquiera
 * del local, desde cualquier celu). No sale nada solo: lo manda el local.
 *
 * Si al cliente ya le llegó el recordatorio automático por mail (0027), o si
 * tocó "Sí, voy", la fila lo dice: a ese no hace falta escribirle.
 */

import React, { useState, useTransition } from 'react'
import { adminMarcarRecordado, type TurnoParaRecordar } from '@/app/actions/admin'

/** "mañana" → "de mañana"; "el lunes 8/12" → "del lunes 8/12". */
const deCuando = (cuando: string) => (cuando.startsWith('el ') ? `del ${cuando.slice(3)}` : `de ${cuando}`)

export function Recordatorios({ cuando, turnos: iniciales }: { cuando: string; turnos: TurnoParaRecordar[] }) {
  const [turnos, setTurnos] = useState(iniciales)
  const [error, setError] = useState('')
  const [, startTransition] = useTransition()
  const hechos = turnos.filter((t) => t.recordado).length

  const marcar = (id: string, recordado: boolean) => {
    setError('')
    setTurnos((ts) => ts.map((t) => (t.id === id ? { ...t, recordado } : t)))
    startTransition(async () => {
      const r = await adminMarcarRecordado(id, recordado)
      if (r.error) {
        setError(r.error)
        setTurnos((ts) => ts.map((t) => (t.id === id ? { ...t, recordado: !recordado } : t)))
      }
    })
  }

  return (
    <section aria-labelledby="recordatorios-titulo" className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-5 sm:p-6 shadow-xl flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="recordatorios-titulo" className="text-lg font-bold text-white">Recordatorios · turnos {deCuando(cuando)}</h2>
        <p className="text-sm text-zinc-400">{hechos} de {turnos.length} recordados</p>
      </div>
      <p className="text-xs text-zinc-500">Tocá &quot;Recordar&quot; y se abre tu WhatsApp con el mensaje escrito. Lo mandás vos.</p>
      <ul className="flex flex-col divide-y divide-zinc-800">
        {turnos.map((t) => (
          <li key={t.id} data-recordatorio={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
            <div className="min-w-0">
              <p className="text-sm text-white font-semibold break-words">
                <span className="font-mono text-amber-400 mr-2">{t.hora}</span>{t.cliente}
              </p>
              <p className="text-xs text-zinc-500 break-words">
                {t.servicio}{t.profesional ? ` · ${t.profesional}` : ''}{t.faltaLaSena ? ' · falta la seña' : ''}
              </p>
              {(t.confirmo || t.porMail) && (
                <p className={`text-xs ${t.confirmo ? 'font-semibold text-emerald-400' : 'text-zinc-400'}`}>
                  {t.confirmo ? '✓ Confirmó que viene (desde el mail)' : 'Le llegó el recordatorio por mail'}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0">
              {!t.whatsapp ? (
                <span className="text-xs text-zinc-500">No dejó WhatsApp</span>
              ) : t.recordado ? (
                <>
                  <span className="text-xs font-semibold text-emerald-400">✓ Recordado</span>
                  <a href={t.whatsapp} target="_blank" rel="noopener noreferrer" className="text-xs text-zinc-400 hover:text-white underline underline-offset-2">
                    Mandar de nuevo
                  </a>
                  <button type="button" onClick={() => marcar(t.id, false)} className="text-xs text-zinc-500 hover:text-zinc-300 underline underline-offset-2 cursor-pointer">
                    Deshacer
                  </button>
                </>
              ) : (
                <a href={t.whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => marcar(t.id, true)}
                  className="inline-flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-bold text-white transition-colors">
                  Recordar por WhatsApp
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </section>
  )
}
