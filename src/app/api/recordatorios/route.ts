import { NextResponse, type NextRequest } from 'next/server'
import { LlaveInvalida, mandarRecordatorios, type Corrida } from '@/lib/recordatorios'
import { mandarMailDeCobros, type CorridaCobros } from '@/lib/mail-de-cobros'

// Los recordatorios por mail, 24 horas antes (0027), y el mail diario de cobros
// para el equipo (0030). Lo llama el reloj de la base cada 10 minutos (pg_cron +
// pg_net), con la llave que guarda en su Vault:
//   POST /api/recordatorios   Authorization: Bearer <llave>
// La llave la revisa la base (tomar_recordatorios, tomar_mail_de_cobros). Sin la
// llave no se toma nada; con ella, lo único que se puede hacer es mandar ahora lo
// que ya tocaba, una sola vez: llamarlo de más no manda nada de más.
//
// Uno no frena al otro: si fallan los recordatorios, el mail de cobros sale igual
// (y al revés).

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const encabezado = req.headers.get('authorization') ?? ''
  const llave = encabezado.startsWith('Bearer ') ? encabezado.slice(7).trim() : ''
  if (!/^[0-9a-f]{64}$/.test(llave)) {
    return NextResponse.json({ error: 'Sin permiso.' }, { status: 401 })
  }

  let recordatorios: Corrida | null = null
  try {
    recordatorios = await mandarRecordatorios(llave)
  } catch (err) {
    if (err instanceof LlaveInvalida) return NextResponse.json({ error: 'Sin permiso.' }, { status: 401 })
    console.error('[recordatorios]', err instanceof Error ? err.message : err)
  }

  let cobros: CorridaCobros
  try {
    cobros = await mandarMailDeCobros(llave)
  } catch (err) {
    if (err instanceof LlaveInvalida) return NextResponse.json({ error: 'Sin permiso.' }, { status: 401 })
    console.error('[mail de cobros]', err instanceof Error ? err.message : err)
    cobros = { error: 'No se pudo armar el mail de cobros.' }
  }

  if (!recordatorios) {
    return NextResponse.json({ error: 'No se pudieron mandar los recordatorios.', cobros }, { status: 500 })
  }
  return NextResponse.json({ ...recordatorios, cobros })
}
