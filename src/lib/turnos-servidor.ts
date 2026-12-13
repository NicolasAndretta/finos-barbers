/**
 * src/lib/turnos-servidor.ts — SOLO SERVIDOR.
 *
 * Lo que necesita la llave del servidor alrededor de un turno (0020 y 0021):
 *
 *  - El link propio de cada turno: el token se arma acá, en la base va solo su
 *    huella. Con el token se ve, se cancela y se reseña el turno, sin cuenta.
 *    El mail de recordatorio (0027) lleva otro link, que arma la base: sirve
 *    igual que este.
 *  - trasCancelar: lo que pasa después de cancelar, venga de donde venga (el
 *    link, la cuenta del cliente o el panel del local): devolver la seña si
 *    corresponde y avisarle al cliente por mail.
 *
 * Cada uso de la llave filtra por el turno Y por su local
 * (scripts/verificar-llave-servidor.mjs).
 */

import 'server-only'
import { randomBytes } from 'node:crypto'
import { createServiceClient } from '@/lib/supabase'
import { urlPublica } from '@/lib/sitio'
import { devolverSena, type ResultadoDevolucion } from '@/lib/cobros'
import { sendCancelacionTurno, datosDelLocal } from '@/lib/resend'
import { clienteDelTurno } from '@/lib/turnos-datos'
import { rutaLocal, type LocalPublico } from '@/lib/local-datos'

// ─── El link de un turno ─────────────────────────────────────────────────────

/** 32 bytes al azar, en texto que entra en una dirección web: 43 caracteres. */
export function nuevoToken(): string {
  return randomBytes(32).toString('base64url')
}

/** ¿Tiene forma de token? (lo que no la tiene ni se le pregunta a la base) */
export function esToken(valor: unknown): valor is string {
  return typeof valor === 'string' && /^[A-Za-z0-9_-]{43}$/.test(valor)
}

/** La página del turno: /<local>/mi-turno/<token>. Completa si se sabe la dirección del sitio. */
export function linkDelTurno(slug: string, token: string): string {
  return `${urlPublica() ?? ''}${rutaLocal(slug, `/mi-turno/${token}`)}`
}

/** Lo que muestra la página del link (turno_por_link, migración 0021). */
export type TurnoPorLink = {
  id: string
  local_id: string
  estado: 'pendiente' | 'confirmado' | 'cancelado'
  fecha: string
  hora: string
  servicio: string
  precio: number
  duracion: number
  profesional: string
  cliente: string
  metodo_pago: string | null
  sena_monto: number | null
  sena_estado: 'pendiente' | 'pagada' | 'a_devolver' | 'devuelta'
  sena_por_mercadopago: boolean
  cancelacion_horas: number
  cancelado_por: 'cliente' | 'local' | 'cliente_fuera_de_plazo' | null
  ya_paso: boolean
  en_plazo: boolean
  /** El cliente confirmó que va ("Sí, voy" del recordatorio, 0027). */
  va: boolean
  vino: boolean
  no_vino: boolean
  resenado: boolean
  puede_resenar: boolean
}

/**
 * El turno de un link, o null si el link no es de ningún turno. La función de
 * la base busca por la huella del token: no hay forma de listar turnos.
 */
export async function turnoPorLink(token: string): Promise<TurnoPorLink | null> {
  if (!esToken(token)) return null
  const { data, error } = await createServiceClient().rpc('turno_por_link', { p_token: token })
  if (error) throw new Error(`No se pudo leer el turno: ${error.message}`)
  return (data as TurnoPorLink | null) ?? null
}

// ─── Después de cancelar ─────────────────────────────────────────────────────

/** Qué pasó con la seña al cancelar (lo devuelven las funciones de cancelar de la 0021). */
export type SenaAlCancelar = 'a_devolver' | 'no_se_devuelve' | 'sin_pagar' | 'ya_estaba'

export type TrasCancelar = {
  /** Qué pasó con la devolución, si había que devolver. */
  devolucion: ResultadoDevolucion | null
  /** Si salió el mail al cliente. */
  mail: boolean
}

/**
 * Devuelve la seña si corresponde (por Mercado Pago: sola; por transferencia:
 * queda para el local) y le avisa al cliente por mail. El turno ya está
 * cancelado en la base: nada de esto lo puede deshacer, y si algo falla queda
 * anotado (la devolución, a la vista del local; el mail, en el registro).
 */
export async function trasCancelar(local: LocalPublico, turnoId: string, sena: SenaAlCancelar): Promise<TrasCancelar> {
  const devolucion = sena === 'a_devolver' ? await devolverSena(local.id, turnoId) : null

  const { data: t, error } = await createServiceClient()
    .from('turnos')
    .select(`
      fecha, hora, cliente_id, cliente_nombre, cliente_email, mp_payment_id,
      profiles ( nombre, apellido, email ),
      barberos ( nombre, apellido ),
      servicios ( nombre )
    `)
    .eq('id', turnoId)
    .eq('local_id', local.id)
    .maybeSingle()
  if (error || !t) {
    console.error(`[turnos] No se pudo leer el turno ${turnoId} para avisar la cancelación:`, error?.message ?? 'no existe')
    return { devolucion, mail: false }
  }

  const cliente = clienteDelTurno(t)
  const barbero = (Array.isArray(t.barberos) ? t.barberos[0] : t.barberos) as { nombre: string; apellido: string } | null
  const servicio = (Array.isArray(t.servicios) ? t.servicios[0] : t.servicios) as { nombre: string } | null
  const [a, m, d] = String(t.fecha).split('-')
  const envio = await sendCancelacionTurno({
    ...datosDelLocal(local),
    nombreCliente: cliente.nombre,
    emailCliente: cliente.email,
    nombreBarbero: barbero ? `${barbero.nombre} ${barbero.apellido}`.trim() : '',
    servicio: servicio?.nombre ?? '',
    fecha: `${d}/${m}/${a}`,
    hora: String(t.hora).slice(0, 5),
    devolucion: sena === 'a_devolver' ? (t.mp_payment_id ? 'mercadopago' : 'local') : sena === 'no_se_devuelve' ? 'no' : undefined,
  })
  if (!envio.ok) console.error('[turnos] No se pudo mandar el mail de la cancelación:', envio.error)
  return { devolucion, mail: envio.ok }
}
