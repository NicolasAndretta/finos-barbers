/**
 * src/lib/recordatorios.ts — SOLO SERVIDOR.
 *
 * El recordatorio por mail, 24 horas antes del turno (0027). Lo dispara el
 * reloj de la base: cada 10 minutos le pide a /api/recordatorios que mande los
 * que tocan, con la llave que guarda en su Vault. Acá:
 *
 *   1. Si falta algo para que el mail llegue (EMAIL_FROM, la clave de
 *      Resend, la dirección del sitio para los links), no se toma nada: los
 *      turnos quedan esperando a que esté.
 *   2. tomar_recordatorios revisa la llave, marca los que tocan (nadie más los
 *      puede tomar) y le da a cada uno un link nuevo: el de la reserva no está
 *      guardado en ningún lado.
 *   3. Sale un mail por turno, con "Sí, voy" y "No puedo ir".
 *   4. Los que no salieron vuelven a la cola (hasta 3 intentos por turno).
 *
 * Al registro del servidor van solo los ids de los turnos, nunca los mails.
 */

import 'server-only'
import { createServiceClient } from '@/lib/supabase'
import { urlPublica } from '@/lib/sitio'
import { getLocal } from '@/lib/local'
import type { LocalPublico } from '@/lib/local-datos'
import { formatPrecio } from '@/lib/format'
import { diaDeLaSemana, sumarDias } from '@/lib/horarios'
import { conMayuscula } from '@/lib/rubros'
import { cuandoEsElTurno, plazoEnPalabras } from '@/lib/turnos-datos'
import { linkDelTurno } from '@/lib/turnos-servidor'
import { motivoParaNoRecordar, sendRecordatorios, type DatosRecordatorio } from '@/lib/resend'

/** La llave que mandó el reloj no es la de la base. */
export class LlaveInvalida extends Error {}

/** Lo que devuelve tomar_recordatorios por cada turno (0027). */
type TurnoARecordar = {
  id: string
  local_id: string
  slug: string
  /** El link nuevo: vuelve solo acá, en la base queda su huella. */
  token: string
  email: string
  cliente: string
  fecha: string
  hora: string
  /** Hoy, en la zona del local. */
  hoy: string
  servicio: string
  profesional: string
  cancelacion_horas: number
  en_plazo: boolean
  falta_sena: boolean
  sena_monto: number | null
}

export type Corrida = {
  /** Por qué no se mandó nada (falta configurar algo). */
  apagado?: string
  tomados: number
  salieron: number
  fallaron: number
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** "hoy", "mañana" o, si el reloj se atrasó mucho, "el sábado 13/12". */
function cuandoDesdeHoy(fecha: string, hoy: string): string {
  if (fecha === hoy) return 'hoy'
  if (fecha === sumarDias(hoy, 1)) return 'mañana'
  return cuandoEsElTurno(fecha, hoy)
}

/** "2026-12-13" → "sábado 13/12/2026" */
function fechaLarga(fecha: string): string {
  const [a, m, d] = fecha.split('-')
  return `${DIAS[diaDeLaSemana(fecha)]} ${Number(d)}/${Number(m)}/${a}`
}

export async function mandarRecordatorios(llave: string): Promise<Corrida> {
  const motivo = motivoParaNoRecordar()
    ?? (urlPublica() ? null : 'Falta NEXT_PUBLIC_APP_URL (la dirección del sitio, para los links del mail).')
  if (motivo) return { apagado: motivo, tomados: 0, salieron: 0, fallaron: 0 }

  const servidor = createServiceClient()
  const { data, error } = await servidor.rpc('tomar_recordatorios', { p_llave: llave, p_tope: 100 })
  if (error) {
    if (error.code === '42501') throw new LlaveInvalida('La llave de los recordatorios no es válida.')
    throw new Error(`No se pudieron tomar los recordatorios: ${error.message}`)
  }
  const turnos = (data ?? []) as TurnoARecordar[]
  if (turnos.length === 0) return { tomados: 0, salieron: 0, fallaron: 0 }

  const locales = new Map<string, LocalPublico | null>()
  for (const slug of new Set(turnos.map((t) => t.slug))) {
    locales.set(slug, await getLocal(slug).catch(() => null))
  }

  const lista: DatosRecordatorio[] = []
  const sinLocal: string[] = []
  for (const t of turnos) {
    const local = locales.get(t.slug)
    if (!local || local.id !== t.local_id) {
      sinLocal.push(t.id)
      continue
    }
    const link = linkDelTurno(local.slug, t.token)
    lista.push({
      id: t.id,
      negocio: local.nombre,
      profesional: conMayuscula(local.palabras.profesional),
      nombreCliente: t.cliente,
      emailCliente: t.email,
      nombreBarbero: t.profesional,
      servicio: t.servicio,
      cuando: cuandoDesdeHoy(t.fecha, t.hoy),
      fecha: fechaLarga(t.fecha),
      hora: t.hora,
      linkVoy: `${link}?voy=1`,
      linkNoPuedo: `${link}?cancelar=1`,
      enPlazo: t.en_plazo,
      plazo: plazoEnPalabras(t.cancelacion_horas),
      ...(t.falta_sena && { senaPendiente: formatPrecio(Number(t.sena_monto)) }),
      ...(local.email ? { responderA: local.email } : {}),
    })
  }

  const envio = await sendRecordatorios(lista)
  const vuelven = [...sinLocal, ...envio.fallaron.map((f) => f.id)]
  if (sinLocal.length) console.error(`[recordatorios] No encontré el local de ${sinLocal.length} turno(s): ${sinLocal.join(', ')}`)
  for (const f of envio.fallaron) console.error(`[recordatorios] No salió el del turno ${f.id}: ${f.error}`)
  if (vuelven.length) {
    const { error: errorVuelta } = await servidor.rpc('recordatorio_no_salio', { p_turnos: vuelven })
    if (errorVuelta) console.error('[recordatorios] No pude devolverlos a la cola:', errorVuelta.message)
  }
  return { tomados: turnos.length, salieron: envio.salieron.length, fallaron: vuelven.length }
}
