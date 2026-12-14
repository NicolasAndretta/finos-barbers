/**
 * src/lib/plataforma-datos.ts
 *
 * La forma de los datos de la plataforma (Fase 6) y cuentas chicas sobre
 * ellos. No habla con la base: por eso lo pueden importar el servidor y el
 * navegador. La lectura está en `lib/plataforma.ts`.
 */

export type RolEquipo = 'admin' | 'comercial'

export type DuenoDelLocal = { id: string; email: string; nombre: string; entro: boolean }

/** Una fila de `resumen_de_locales()` (migraciones 0014 y 0015), con la forma que usa la web. */
export type ResumenLocal = {
  id: string
  slug: string
  nombre: string
  estado: 'demo' | 'activo' | 'suspendido' | 'archivado'
  rubro: string
  creadoEn: string
  creadoPor: string | null
  activadoEn: string | null
  servicios: number
  profesionales: number
  tramosHorario: number
  tieneWhatsapp: boolean
  tieneDireccion: boolean
  duenos: number
  /** null si quien mira no los puede ver (la comercial, en un local activo). */
  duenosDetalle: DuenoDelLocal[] | null
  mpConectado: boolean
  /** Solo en las muestras. */
  turnosDePrueba: number | null
  /** Hasta cuándo dura la muestra (después se archiva sola). null: no vence (Roble) o no es muestra. */
  muestraHasta: string | null
  /** El plan (Fase 7; el Individual desde la 0026): individual · basico · pro · premium. */
  plan: 'individual' | 'basico' | 'pro' | 'premium'
  /** Hasta qué día no paga (0026: 30 días desde que se activó). En un local activo o pausado. */
  gratisHasta: string | null
  /** Quién lo creó (0028): el equipo, o el dueño solo, desde /empezar. */
  origen: 'equipo' | 'alta'
  /** Por qué está pausado (0028): por el pago, o para revisarlo. null si no está pausado. */
  pausaMotivo: 'pago' | 'revision' | null
  pausadoEn: string | null
  /** Hasta qué día está pago el plan (0028). null: nunca pagó (rige gratisHasta). */
  pagadoHasta: string | null
  /** El último pago (solo lo ve el admin). */
  ultimoPago: { monto: number; medio: string; meses: number; hasta: string; creado: string } | null
  /** El WhatsApp del local (público: está en su página), para avisarle. */
  whatsapp: string | null
}

/** Un pago del plan de un local (0028), del más nuevo al más viejo. */
export type PagoDeLocal = {
  id: string
  monto: number
  medio: string
  meses: number
  desde: string
  hasta: string
  nota: string | null
  registradoPor: string | null
  creado: string
}

export const NOMBRE_MEDIO: Record<string, string> = {
  transferencia: 'Transferencia',
  mercadopago: 'Mercado Pago',
  efectivo: 'Efectivo',
  otro: 'Otro',
}

/** Hoy, en la hora de Buenos Aires: "2026-12-14". */
export function hoyEnArgentina(ahora: number = Date.now()): string {
  return new Date(ahora).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
}

/** Un pedido de baja o de arrepentimiento (migración 0019), con la forma que usa la web. */
export type Solicitud = {
  id: string
  tipo: 'baja' | 'arrepentimiento'
  codigo: string
  nombre: string
  mail: string
  local: string
  detalle: string | null
  creadaAt: string
  venceAt: string
  respondidaAt: string | null
  respondidaPor: string | null
  nota: string | null
}

/**
 * "te quedan 5 h" / "te quedan 40 min" / "venció hace 2 h": cuánto falta para
 * responder un pedido (tiene 24 horas).
 */
export function cuantoFaltaParaResponder(vence: string, ahora: number = Date.now()): { texto: string; urgente: boolean; vencido: boolean } {
  const minutos = Math.round((new Date(vence).getTime() - ahora) / 60_000)
  const enPalabras = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h` : `${Math.max(m, 1)} min`)
  if (minutos <= 0) return { texto: `venció hace ${enPalabras(-minutos)}`, urgente: true, vencido: true }
  return { texto: `quedan ${enPalabras(minutos)}`, urgente: minutos < 6 * 60, vencido: false }
}

/** Lo que la plataforma necesita de cada plan para elegirlo. */
export type OpcionDePlan = { codigo: ResumenLocal['plan']; nombre: string; precio: number; maxProfesionales: number | null }

/** "en 12 días" / "mañana" / "hoy": cuánto le queda a una muestra. */
export function cuantoLeQueda(hasta: string, ahora: number = Date.now()): string {
  const dias = Math.ceil((new Date(hasta).getTime() - ahora) / 86_400_000)
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'mañana'
  return `en ${dias} días`
}

/**
 * Los 30 días gratis de un local activo (0026). `hasta` es un día (AAAA-MM-DD),
 * incluido: "gratis hasta el 06/01 · quedan 30 días" / "la prueba gratis terminó
 * el 06/01: ya paga".
 */
export function textoGratis(hasta: string, ahora: number = Date.now()): { texto: string; termino: boolean } {
  const [a, m, d] = hasta.slice(0, 10).split('-').map(Number)
  const hoy = new Date(ahora).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
  const [ha, hm, hd] = hoy.split('-').map(Number)
  const dias = Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86_400_000)
  const fecha = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
  if (dias < 0) return { texto: `la prueba gratis terminó el ${fecha}: ya paga`, termino: true }
  if (dias === 0) return { texto: `gratis hasta hoy (${fecha})`, termino: false }
  return { texto: `gratis hasta el ${fecha} · ${dias === 1 ? 'queda 1 día' : `quedan ${dias} días`}`, termino: false }
}

/** La fecha en Argentina: "28/11". */
export function diaYMes(fecha: string): string {
  return new Date(fecha).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' })
}

/** Lo que le falta a un local para activarlo (lo obligatorio y lo recomendado). */
export function loQueFalta(r: ResumenLocal): { obligatorio: string[]; recomendado: string[] } {
  const obligatorio: string[] = []
  const recomendado: string[] = []
  if (r.duenos === 0) obligatorio.push('el dueño')
  if (r.servicios === 0) obligatorio.push('servicios')
  if (r.profesionales === 0) obligatorio.push('profesionales')
  if (r.tramosHorario === 0) obligatorio.push('horario')
  if (!r.tieneWhatsapp) recomendado.push('WhatsApp')
  if (!r.tieneDireccion) recomendado.push('dirección')
  if (!r.mpConectado) recomendado.push('Mercado Pago')
  return { obligatorio, recomendado }
}

export const NOMBRE_ESTADO: Record<ResumenLocal['estado'], string> = {
  demo: 'Muestra',
  activo: 'Activo',
  suspendido: 'Pausado',
  archivado: 'Archivado',
}
