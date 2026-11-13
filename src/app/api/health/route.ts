import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase'
import { urlPublica } from '@/lib/sitio'

/**
 * /api/health — ¿anda lo que hace falta para tomar reservas? Para UptimeRobot
 * (cada 5 minutos) y para revisar después de cada deploy: Hostinger puede
 * borrar las variables en un redeploy, y sin ellas el sitio "abre" pero no
 * reserva.
 *
 *   db        la base contesta (y, de paso, el pedido cada 5 minutos evita que
 *             Supabase la pause por falta de uso);
 *   servidor  está la llave del servidor (sin ella no se puede reservar);
 *   url       está la dirección pública (sin ella no hay links en los mails ni
 *             cobros online).
 *
 * 200 si está todo; 503 si falta algo. No dice ningún valor, solo ok o falta.
 */
export const dynamic = 'force-dynamic'

export async function GET() {
  const estado = { db: 'falta', servidor: 'falta', url: urlPublica() ? 'ok' : 'falta' }
  try {
    // La llave del servidor y la base, en un solo pedido barato (cuenta los planes, sin traerlos).
    const { error } = await createServiceClient().from('planes').select('codigo', { count: 'exact', head: true })
    estado.servidor = 'ok'
    estado.db = error ? 'falta' : 'ok'
  } catch {
    // createServiceClient tira si falta la llave: la base no se llegó a probar.
  }
  const ok = estado.db === 'ok' && estado.servidor === 'ok' && estado.url === 'ok'
  return NextResponse.json({ ok, ...estado }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
}
