/**
 * /<local>/reserva-lista — a donde vuelve el cliente después de pagar la seña
 * en Mercado Pago (Fase 7b).
 *
 * La dirección no trae el link del turno (nunca viaja a Mercado Pago): la
 * pantalla de reserva lo guardó en este navegador antes de salir, y acá se
 * vuelve a mostrar. También va en el mail.
 *
 * Lo que trae la dirección (estado, número de pago) NO se cree: el pago se le
 * pregunta a Mercado Pago con la cuenta del local (lib/cobros.ts), igual que
 * hace el aviso de pago. Si Mercado Pago no contesta, el aviso lo termina después.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLocal } from '@/lib/local'
import { verificarPago } from '@/lib/cobros'
import { refrescarLocales } from '@/lib/refrescar'
import { UltimoTurno } from './UltimoTurno'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Tu reserva',
  robots: { index: false, follow: false },
}

type Props = {
  params: Promise<{ local: string }>
  searchParams: Promise<{ [clave: string]: string | string[] | undefined }>
}

const uno = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

export default async function ReservaListaPage({ params, searchParams }: Props) {
  const local = await getLocal((await params).local)
  if (!local) notFound()
  const pagoId = uno((await searchParams).payment_id)

  let pago: 'pagada' | 'confirmando' | 'rechazada' | null = null
  if (pagoId) {
    const { resultado, referencia } = await verificarPago(local.id, pagoId)
    if (referencia?.tipo === 'turno' || resultado === 'reintentar') {
      if (resultado === 'confirmado' || resultado === 'ya_estaba') pago = 'pagada'
      else if (resultado === 'rechazado') pago = 'rechazada'
      else if (resultado === 'pendiente' || resultado === 'reintentar') pago = 'confirmando'
    }
    if (resultado === 'confirmado') refrescarLocales()
  }

  return (
    <div className="max-w-xl mx-auto flex flex-col gap-6">
      {pago === 'pagada' && (
        <div className="rounded-xl bg-emerald-950/30 border border-emerald-800/50 text-emerald-300 p-4 text-sm" role="status">
          <p className="font-bold">¡Seña pagada! Tu turno quedó confirmado.</p>
        </div>
      )}
      {pago === 'confirmando' && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 p-4 text-sm" role="status">
          <p className="font-bold">Estamos confirmando el pago de tu seña.</p>
          <p className="text-amber-200/80 text-xs mt-1">Si ya pagaste, en unos minutos tu turno aparece confirmado. No hace falta que pagues de nuevo.</p>
        </div>
      )}
      {pago === 'rechazada' && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 p-4 text-sm" role="alert">
          <p className="font-bold">El pago no salió.</p>
          <p className="text-red-300/80 text-xs mt-1">
            Tu turno quedó reservado, pero sin la seña no se confirma. Desde el link de tu turno ves cómo pagarla, o escribile al local.
          </p>
        </div>
      )}
      {!pago && (
        <div className="rounded-xl bg-zinc-900/50 border border-zinc-800 text-zinc-300 p-4 text-sm" role="status">
          <p className="font-bold text-white">Tu turno quedó reservado.</p>
        </div>
      )}

      <UltimoTurno slug={local.slug} nombreLocal={local.nombre} />
    </div>
  )
}
