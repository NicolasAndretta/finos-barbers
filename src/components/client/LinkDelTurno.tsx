'use client'

/**
 * El link propio de un turno, para que el cliente se lo guarde (Fase 7b).
 *
 * Siempre a la vista, con dos formas de guardarlo:
 *  - Copiar.
 *  - "Guardarlo en mi WhatsApp": abre SU WhatsApp con el link escrito, para que
 *    se lo mande a sí mismo (o a quien quiera). No hay ningún envío automático
 *    por WhatsApp: lo manda él.
 * Nunca se arma un mensaje con el link hacia el WhatsApp del local: el link es
 * la llave para cancelar y reseñar.
 *
 * También se guarda en este navegador (para la vuelta de Mercado Pago, que
 * vuelve sin datos en la dirección): ver guardarLinkDelTurno.
 */

import React, { useState } from 'react'

const CLAVE = (slug: string) => `retoque:ultimo-turno:${slug}`

/** Guarda el link en este navegador, para mostrarlo a la vuelta de Mercado Pago. */
export function guardarLinkDelTurno(slug: string, link: string): void {
  try {
    localStorage.setItem(CLAVE(slug), JSON.stringify({ link, guardado: Date.now() }))
  } catch {
    // Sin permiso para guardar (navegación privada): la pantalla ya lo mostró y el mail lo lleva.
  }
}

/** El último link guardado en este navegador para este local (de las últimas 48 horas), o null. */
export function leerLinkDelTurno(slug: string): string | null {
  try {
    const crudo = localStorage.getItem(CLAVE(slug))
    if (!crudo) return null
    const { link, guardado } = JSON.parse(crudo) as { link?: string; guardado?: number }
    if (typeof link !== 'string' || !link || Date.now() - Number(guardado) > 48 * 3_600_000) return null
    return link
  } catch {
    return null
  }
}

export function LinkDelTurno({ link, nombreLocal }: { link: string; nombreLocal: string }) {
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
  const mensaje = `Mi turno en ${nombreLocal} (para verlo o cancelarlo): ${link}`
  const boton = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-3 text-sm font-semibold text-white transition-colors'
  return (
    <div className="w-full flex flex-col gap-3 text-left">
      <p className="text-sm font-semibold text-white">El link de tu turno</p>
      <p className="text-xs text-zinc-400">
        Con este link lo ves y lo cancelás, sin cuenta. Es tuyo: no lo compartas.
      </p>
      <input
        readOnly
        value={link}
        aria-label="El link de tu turno"
        onFocus={(e) => e.currentTarget.select()}
        className="w-full bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-lg px-3 py-2.5 text-xs sm:text-sm font-mono"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button type="button" onClick={copiar} className={boton}>{copiado ? '✓ Copiado' : 'Copiar el link'}</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener noreferrer" className={boton}>
          Guardarlo en mi WhatsApp
        </a>
      </div>
    </div>
  )
}
