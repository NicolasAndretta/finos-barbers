'use server'

import { createClient } from '@/lib/supabase'
import { exigirPermiso, exigirPlan, requireProfile } from '@/lib/auth'
import { localDeAccion } from '@/lib/local'
import { refrescarLocales } from '@/lib/refrescar'
import { ahoraEnZona } from '@/lib/horarios'
import { todasLasFilas } from '@/lib/paginar'
import type { Transaccion } from '@/types'

// La caja de un local la ve y la toca solo quien lo administra (el dueño y el
// admin de la plataforma). La comercial no (Fase 2).

export type ResumenDeCaja = {
  /** Ingresos menos egresos de toda la historia del local. */
  acumulado: number
  /** Desde 5 meses antes del mes actual: { mes: 'AAAA-MM', ingresos, egresos }. */
  porMes: { mes: string; ingresos: number; egresos: number }[]
}

/**
 * La caja de un mes (`mes` = 'AAAA-MM'): sus movimientos, y las cuentas que la
 * pantalla muestra siempre (el balance acumulado y los últimos seis meses).
 *
 * Antes se traían TODOS los movimientos y se sumaban en el navegador. La API
 * corta cada pedido en 1000 filas: pasado eso, el balance daba mal sin avisar.
 * Ahora las sumas las hace la base (resumen_de_caja, 0023) y viaja solo el mes,
 * de a tramos (un local con mucho movimiento pasa los 1000 en un mes).
 */
export async function adminGetCaja(slug: string, mes: string): Promise<{ movimientos: Transaccion[]; resumen: ResumenDeCaja }> {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'administra')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('Mes inválido')
  const supabase = await createClient()

  const [anio, m] = mes.split('-').map(Number)
  const primero = `${mes}-01`
  const ultimo = new Date(Date.UTC(anio, m, 0)).toISOString().slice(0, 10)
  // Los seis meses del gráfico terminan en el mes de hoy (en la zona del local).
  const [anioHoy, mesHoy] = ahoraEnZona(local.zonaHoraria).fecha.split('-').map(Number)
  const desdeSeisMeses = new Date(Date.UTC(anioHoy, mesHoy - 6, 1)).toISOString().slice(0, 10)

  const [movimientos, resumen] = await Promise.all([
    todasLasFilas<Transaccion>((desde, hasta) => supabase
      .from('transacciones')
      .select('*')
      .eq('local_id', local.id)
      .gte('fecha', primero)
      .lte('fecha', ultimo)
      .order('fecha', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(desde, hasta)),
    supabase.rpc('resumen_de_caja', { p_local: local.id, p_desde: desdeSeisMeses }),
  ])
  if (resumen.error) throw new Error(resumen.error.message)
  const r = resumen.data as { acumulado: number | string; por_mes: { mes: string; ingresos: number | string; egresos: number | string }[] }
  return {
    movimientos: movimientos.map((t) => ({ ...t, monto: Number(t.monto) })),
    resumen: {
      acumulado: Number(r.acumulado ?? 0),
      porMes: (r.por_mes ?? []).map((x) => ({ mes: x.mes, ingresos: Number(x.ingresos), egresos: Number(x.egresos) })),
    },
  }
}

export async function adminCrearTransaccion(formData: FormData) {
  const local = await localDeAccion(formData.get('local'))
  const profile = await exigirPermiso(local, 'administra')
  await exigirPlan(local, 'finanzas')

  const tipo        = formData.get('tipo') as string
  const categoria   = formData.get('categoria') as string
  const montoStr    = formData.get('monto') as string
  const descripcion = formData.get('descripcion') as string
  const fecha       = formData.get('fecha') as string

  if (!tipo || !categoria || !montoStr || !descripcion || !fecha) {
    return { error: 'Faltan campos requeridos' }
  }

  const monto = parseFloat(montoStr)
  if (isNaN(monto) || monto <= 0) return { error: 'El monto debe ser mayor a 0' }

  const supabase = await createClient()
  const { error } = await supabase.from('transacciones').insert({
    local_id:   local.id,
    tipo,
    categoria,
    monto,
    descripcion: descripcion.trim(),
    fecha,
    origen:     'manual',
    created_by: profile.id,
  })

  if (error) return { error: error.message }

  refrescarLocales()
  return { success: true }
}

// Por id: la base solo deja tocar movimientos de un local que administrás.

export async function adminActualizarTransaccion(formData: FormData) {
  await requireProfile()

  const id          = formData.get('id') as string
  const tipo        = formData.get('tipo') as string
  const categoria   = formData.get('categoria') as string
  const montoStr    = formData.get('monto') as string
  const descripcion = formData.get('descripcion') as string
  const fecha       = formData.get('fecha') as string

  if (!id || !tipo || !categoria || !montoStr || !descripcion || !fecha) {
    return { error: 'Faltan campos requeridos' }
  }

  const monto = parseFloat(montoStr)
  if (isNaN(monto) || monto <= 0) return { error: 'El monto debe ser mayor a 0' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('transacciones')
    .update({ tipo, categoria, monto, descripcion: descripcion.trim(), fecha })
    .eq('id', id)
    .select('id')

  if (error) return { error: error.message }
  if (!data?.length) return { error: 'No se encontró el movimiento o no tenés permiso para cambiarlo.' }

  refrescarLocales()
  return { success: true }
}

export async function adminEliminarTransaccion(id: string) {
  await requireProfile()
  const supabase = await createClient()
  const { data, error } = await supabase.from('transacciones').delete().eq('id', id).select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'No se encontró el movimiento o no tenés permiso para borrarlo.' }
  refrescarLocales()
  return { success: true }
}
