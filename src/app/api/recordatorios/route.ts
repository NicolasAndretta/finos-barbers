import { NextResponse, type NextRequest } from 'next/server'
import { LlaveInvalida, mandarRecordatorios } from '@/lib/recordatorios'

// Los recordatorios por mail, 24 horas antes (0027). Lo llama el reloj de la
// base cada 10 minutos (pg_cron + pg_net), con la llave que guarda en su Vault:
//   POST /api/recordatorios   Authorization: Bearer <llave>
// La llave la revisa la base (tomar_recordatorios). Sin la llave no se toma
// nada; con ella, lo único que se puede hacer es mandar ahora los que ya
// tocaban, una sola vez cada uno: llamarlo de más no manda nada de más.

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const encabezado = req.headers.get('authorization') ?? ''
  const llave = encabezado.startsWith('Bearer ') ? encabezado.slice(7).trim() : ''
  if (!/^[0-9a-f]{64}$/.test(llave)) {
    return NextResponse.json({ error: 'Sin permiso.' }, { status: 401 })
  }

  try {
    return NextResponse.json(await mandarRecordatorios(llave))
  } catch (err) {
    if (err instanceof LlaveInvalida) return NextResponse.json({ error: 'Sin permiso.' }, { status: 401 })
    console.error('[recordatorios]', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'No se pudieron mandar los recordatorios.' }, { status: 500 })
  }
}
