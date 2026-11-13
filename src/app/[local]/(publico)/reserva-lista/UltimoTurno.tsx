'use client'

/**
 * El link del turno que se acaba de reservar en este navegador (lo guardó la
 * pantalla de reserva antes de ir a Mercado Pago). Si no está (otro navegador,
 * navegación privada), se avisa que también está en el mail.
 */

import React, { useSyncExternalStore } from 'react'
import { LinkDelTurno, leerLinkDelTurno } from '@/components/client/LinkDelTurno'

const sinCambios = () => () => {}

export function UltimoTurno({ slug, nombreLocal }: { slug: string; nombreLocal: string }) {
  // Se lee del navegador al dibujar (en el servidor no hay nada guardado).
  const link = useSyncExternalStore(sinCambios, () => leerLinkDelTurno(slug), () => null)

  if (!link) {
    return (
      <p className="text-sm text-zinc-400">
        El link para ver o cancelar tu turno te llegó por mail. Si no lo encontrás, revisá la carpeta de spam o escribile al local.
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <LinkDelTurno link={link} nombreLocal={nombreLocal} />
      <a href={link} className="self-start bg-white hover:bg-zinc-200 text-zinc-950 font-bold px-6 py-3 rounded-xl transition-colors">
        Ver mi turno
      </a>
    </div>
  )
}
