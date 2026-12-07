/**
 * src/lib/turnos-datos.ts
 *
 * Cuentas chicas sobre un turno, sin base de datos: las usan el servidor y el
 * navegador.
 *
 *  - clienteDelTurno: quién reservó. Desde la 0020 un turno puede no tener
 *    cuenta: el nombre, el WhatsApp y el mail están en el propio turno. Los
 *    turnos con cuenta también los guardan; para los de antes, salen del perfil.
 *  - plazoDelTurno: si todavía se puede cancelar solo (falta más que el plazo
 *    que regía al reservar), en la hora del local.
 *  - mensajeRecordatorio: el WhatsApp para recordarle el turno al cliente (0025).
 */

import { ahoraEnZona, diaDeLaSemana, sumarDias } from '@/lib/horarios'

type Persona = { nombre?: string | null; apellido?: string | null; email?: string | null } | null | undefined

export type ClienteDelTurno = {
  nombre: string
  /** Solo números (para el link de WhatsApp). Vacío en los turnos de antes de la 0020. */
  telefono: string
  email: string
  conCuenta: boolean
}

export function clienteDelTurno(t: {
  cliente_nombre?: string | null
  cliente_telefono?: string | null
  cliente_email?: string | null
  cliente_id?: string | null
  profiles?: Persona | Persona[]
}): ClienteDelTurno {
  const perfil = Array.isArray(t.profiles) ? t.profiles[0] : t.profiles
  const delPerfil = [perfil?.nombre, perfil?.apellido].filter(Boolean).join(' ').trim()
  return {
    nombre: (t.cliente_nombre ?? '').trim() || delPerfil || 'Cliente',
    telefono: (t.cliente_telefono ?? '').replace(/\D/g, ''),
    email: (t.cliente_email ?? '').trim() || perfil?.email || '',
    conCuenta: Boolean(t.cliente_id ?? perfil),
  }
}

/**
 * El número como lo pide WhatsApp: internacional, solo números. La reserva pide el
 * WhatsApp "con código de área" (11 2345-6789) y así se guarda; wa.me/1123456789
 * abría un chat con un número de otro país. Los locales son de Argentina:
 *   1123456789 (10)     → 5491123456789   (le falta el 54 y el 9 de los celulares)
 *   541123456789 (12)   → 5491123456789   (le falta el 9)
 *   01123456789 (0 + 10) → 5491123456789  (el 0 de las llamadas de larga distancia)
 * Lo demás queda como está.
 */
export function whatsappInternacional(telefono: string): string {
  let n = (telefono ?? '').replace(/\D/g, '').replace(/^00/, '')
  if (n.length === 11 && n.startsWith('0')) n = n.slice(1)
  if (n.length === 10) return `549${n}`
  if (n.length === 12 && n.startsWith('54') && !n.startsWith('549')) return `549${n.slice(2)}`
  return n
}

/** "11 2345-6789" → link de WhatsApp a ese número. Vacío si no hay número. */
export function whatsappDe(telefono: string, mensaje = ''): string {
  const numero = whatsappInternacional(telefono)
  if (!numero) return ''
  return `https://wa.me/${numero}${mensaje ? `?text=${encodeURIComponent(mensaje)}` : ''}`
}

/** Minutos desde una fecha fija, para comparar un día y una hora "del calendario" (sin zona). */
function minutosDe(fecha: string, minutosDelDia: number): number {
  const [a, m, d] = fecha.split('-').map(Number)
  return Date.UTC(a, m - 1, d) / 60_000 + minutosDelDia
}

export type PlazoDelTurno = {
  /** El turno ya empezó (en la hora del local). */
  yaPaso: boolean
  /** Todavía falta más que el plazo: el cliente lo puede cancelar solo. */
  enPlazo: boolean
  /** El plazo de este turno, en horas (el que regía al reservar; 2 en los de antes). */
  horas: number
}

export function plazoDelTurno(
  turno: { fecha: string; hora: string; cancelacion_horas?: number | null },
  zona: string,
  ahora: Date = new Date(),
): PlazoDelTurno {
  const horas = turno.cancelacion_horas ?? 2
  const [h, m] = turno.hora.split(':').map(Number)
  const delTurno = minutosDe(turno.fecha, h * 60 + m)
  const hoy = ahoraEnZona(zona, ahora)
  const ahoraMin = minutosDe(hoy.fecha, hoy.minutos)
  return { yaPaso: delTurno <= ahoraMin, enPlazo: delTurno - horas * 60 > ahoraMin, horas }
}

/** "2 horas antes" / "1 día antes" / "2 días antes". */
export function plazoEnPalabras(horas: number): string {
  if (horas === 24) return '1 día antes'
  if (horas === 48) return '2 días antes'
  return `${horas} horas antes`
}

/** Lo que dice una seña, para mostrar. */
export const ESTADO_SENA: Record<string, string> = {
  pendiente: 'Seña pendiente',
  pagada: 'Seña pagada',
  a_devolver: 'Seña a devolver',
  devuelta: 'Seña devuelta',
}

/** ¿Todavía se puede dejar la reseña? Hasta 14 días desde que el local marcó que vino (0021). */
export function resenaVigente(completadoAt: string | null | undefined, ahora: Date = new Date()): boolean {
  if (!completadoAt) return false
  return ahora.getTime() - new Date(completadoAt).getTime() <= 14 * 86_400_000
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** "mañana", o "el lunes 8/12" si es más adelante. `hoy` va en la zona del local. */
export function cuandoEsElTurno(fecha: string, hoy: string): string {
  if (fecha === sumarDias(hoy, 1)) return 'mañana'
  const [, m, d] = fecha.split('-')
  return `el ${DIAS[diaDeLaSemana(fecha)]} ${Number(d)}/${Number(m)}`
}

/**
 * El mensaje para recordarle el turno al cliente por WhatsApp (0025). Lo manda
 * el local desde su celu: no sale nada solo. No lleva el link del turno (en la
 * base queda solo su huella, y el link es la llave del cliente).
 */
export function mensajeRecordatorio(d: {
  cliente: string
  local: string
  cuando: string
  hora: string
  servicio: string
  profesional?: string
  /** El monto, ya escrito ("$4.000"), si todavía falta la seña. */
  senaPendiente?: string
}): string {
  const nombre = d.cliente.trim().split(/\s+/)[0] || ''
  const con = d.profesional?.trim() ? ` con ${d.profesional.trim()}` : ''
  return [
    `¡Hola${nombre ? ` ${nombre}` : ''}! Te recuerdo tu turno en ${d.local} ${d.cuando} a las ${d.hora} (${d.servicio}${con}).`,
    d.senaPendiente ? `Todavía falta la seña de ${d.senaPendiente} para confirmarlo.` : '',
    'Si no podés venir, avisame por acá. ¡Te esperamos!',
  ].filter(Boolean).join(' ')
}
