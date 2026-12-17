/**
 * src/lib/cobro.ts
 *
 * Cómo paga un local (decidido el 13/12/2026): 30 días gratis, sin tarjeta;
 * después, por mes, por transferencia o con un link de Mercado Pago (el anual,
 * una sola transferencia). Aviso a los 25 días; si a los 35 no pagó, la página
 * se pausa sin borrar nada y vuelve apenas paga.
 *
 * Nada se pausa ni se avisa solo: la plataforma muestra en qué etapa está cada
 * local, y el equipo avisa (con el mensaje ya armado) y pausa con un botón. Acá
 * están las cuentas, para la plataforma y para el panel del dueño. No habla con
 * la base: la usan también las pantallas del navegador.
 */

/** El aviso, a los 25 días de 30: cuando faltan 5 o menos para que venza. */
export const DIAS_DE_AVISO = 5
/** La pausa, a los 35 días: cuando hace 5 o más que venció. */
export const DIAS_DE_GRACIA = 5

export type EtapaDeCobro =
  | 'prueba'      // en los 30 días gratis, con tiempo
  | 'al-dia'      // pagó, con tiempo
  | 'avisar'      // vence en 5 días o menos (o vence hoy): toca avisarle
  | 'vencido'     // venció hace menos de 5 días: todavía no se pausa
  | 'pausar'      // venció hace 5 días o más: toca pausarlo
  | 'pausado'     // pausado por el pago: vuelve apenas paga
  | 'en-revision' // pausado por el admin, para revisarlo
  | 'sin-fecha'   // activo sin prueba ni pago anotados (activado antes de la 0026)
  | 'no-paga'     // una muestra o un local archivado

export type DatosDeCobro = {
  estado: string
  gratisHasta: string | null
  pagadoHasta: string | null
  pausaMotivo: string | null
  /** AAAA-MM-DD, en la hora del local (la base lo dice). */
  hoy: string
}

export type Cobro = {
  etapa: EtapaDeCobro
  /** Hasta cuándo está cubierto: lo pagado o, si nunca pagó, la prueba gratis (AAAA-MM-DD). */
  vence: string | null
  /** Cuántos días faltan para que venza (negativo: hace cuántos que venció). */
  dias: number | null
  /** Ya pagó alguna vez (vence es lo pagado, no la prueba). */
  pago: boolean
}

/** Días de `desde` a `hasta` (las dos AAAA-MM-DD). */
export function diasEntre(desde: string, hasta: string): number {
  const [a1, m1, d1] = desde.slice(0, 10).split('-').map(Number)
  const [a2, m2, d2] = hasta.slice(0, 10).split('-').map(Number)
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000)
}

/** AAAA-MM-DD más (o menos) unos días. */
export function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10)
}

export function cobroDe(d: DatosDeCobro): Cobro {
  const vence = d.pagadoHasta ?? d.gratisHasta
  const pago = Boolean(d.pagadoHasta)
  const dias = vence ? diasEntre(d.hoy, vence) : null
  if (d.estado === 'suspendido') return { etapa: d.pausaMotivo === 'pago' ? 'pausado' : 'en-revision', vence, dias, pago }
  if (d.estado !== 'activo') return { etapa: 'no-paga', vence: null, dias: null, pago }
  if (dias === null) return { etapa: 'sin-fecha', vence: null, dias: null, pago }
  if (dias > DIAS_DE_AVISO) return { etapa: pago ? 'al-dia' : 'prueba', vence, dias, pago }
  if (dias >= 0) return { etapa: 'avisar', vence, dias, pago }
  if (dias > -DIAS_DE_GRACIA) return { etapa: 'vencido', vence, dias, pago }
  return { etapa: 'pausar', vence, dias, pago }
}

/**
 * Los apartados del mail diario de cobros (0030), en el orden en que salen: lo más urgente
 * arriba. Salen de la misma etapa que muestra la plataforma (cobroDe); acá solo se decide qué
 * toca HOY, para que el mail no repita lo mismo todos los días:
 *   - avisar-hoy: hoy es el día del aviso (faltan 5 días: el día 25 de 30). Los días
 *     siguientes, hasta que vence, no vuelve a salir: ya se le avisó.
 *   - vence-hoy: vence hoy (segundo toque).
 *   - vencido: venció y todavía no se pausa. Sale todos los días: falta el pago.
 *   - pausar: pasaron los 35 días. Sale todos los días hasta que se pausa o paga.
 */
export const APARTADOS_DEL_MAIL = ['pausar', 'vencido', 'vence-hoy', 'avisar-hoy'] as const
export type ApartadoDelMail = (typeof APARTADOS_DEL_MAIL)[number]

/** En qué apartado del mail diario va un local, o null si hoy no hay nada que hacer con él. */
export function apartadoDelMail(cobro: Cobro): ApartadoDelMail | null {
  switch (cobro.etapa) {
    case 'avisar':
      if (cobro.dias === 0) return 'vence-hoy'
      return cobro.dias === DIAS_DE_AVISO ? 'avisar-hoy' : null
    case 'vencido':
      return 'vencido'
    case 'pausar':
      return 'pausar'
    default:
      return null
  }
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** "13/01" */
export function diaYMesCorto(fecha: string): string {
  const [, m, d] = fecha.slice(0, 10).split('-')
  return `${d}/${m}`
}

/** "13 de enero" (con el año si no es el de `hoy`: "13 de enero de 2027"). */
export function fechaLarga(fecha: string, hoy?: string): string {
  const [a, m, d] = fecha.slice(0, 10).split('-').map(Number)
  const anio = hoy && Number(hoy.slice(0, 4)) === a ? '' : ` de ${a}`
  return `${d} de ${MESES[m - 1]}${anio}`
}

/** Cómo se ve cada etapa en la plataforma: la etiqueta corta y su tono. */
export const ETIQUETA_DE_ETAPA: Record<EtapaDeCobro, { texto: string; tono: 'ok' | 'aviso' | 'peligro' | 'suave' }> = {
  'prueba': { texto: 'En la prueba gratis', tono: 'ok' },
  'al-dia': { texto: 'Al día', tono: 'ok' },
  'avisar': { texto: 'Avisarle: vence pronto', tono: 'aviso' },
  'vencido': { texto: 'Vencido', tono: 'aviso' },
  'pausar': { texto: 'Pausar: no pagó', tono: 'peligro' },
  'pausado': { texto: 'Pausado por el pago', tono: 'peligro' },
  'en-revision': { texto: 'Pausado para revisarlo', tono: 'peligro' },
  'sin-fecha': { texto: 'Sin fecha de cobro', tono: 'suave' },
  'no-paga': { texto: 'No paga', tono: 'suave' },
}

/**
 * El mensaje para avisarle al local (por WhatsApp o por mail), ya armado. null
 * si en esa etapa no hay nada que avisar. Lo de cómo pagar sale de lo decidido:
 * transferencia al alias, o un link de Mercado Pago si quiere usar tarjeta.
 */
export function mensajeDeCobro(o: {
  cobro: Cobro
  producto: string
  local: string
  plan: string
  /** "$13.900", o vacío si los precios no se muestran. */
  precio: string
  hoy: string
  /** El alias para transferir. Vacío: el mensaje ofrece pasar los datos. */
  alias: string
}): string | null {
  const { cobro, producto, local, plan, precio, hoy, alias } = o
  if (!cobro.vence && cobro.etapa !== 'pausado') return null
  const comoPagar = alias
    ? `Lo podés pagar por transferencia al alias ${alias}, o con un link de Mercado Pago si querés usar tarjeta. Cuando pagues, mandanos el comprobante por acá.`
    : 'Lo podés pagar por transferencia, o con un link de Mercado Pago si querés usar tarjeta. ¿Te paso los datos?'
  const elPlan = precio ? `el plan ${plan} sale ${precio} por mes` : `hay que pagar el plan ${plan}`
  const [sujeto, futuro, pasado] = cobro.pago
    ? [`El plan de ${local}`, 'vence', 'venció']
    : [`La prueba gratis de ${local}`, 'termina', 'terminó']
  const fecha = cobro.vence ? fechaLarga(cobro.vence, hoy) : ''
  const hola = `¡Hola! Te escribimos de ${producto}.`
  switch (cobro.etapa) {
    case 'avisar':
      return `${hola} ${sujeto} ${futuro} ${cobro.dias === 0 ? 'hoy' : `el ${fecha}`}. Para que tu página siga tomando turnos, ${elPlan}. ${comoPagar}`
    case 'vencido':
      return `${hola} ${sujeto} ${pasado} el ${fecha}. Para que tu página siga tomando turnos, ${elPlan}. Si no está pago para el ${fechaLarga(sumarDias(cobro.vence!, DIAS_DE_GRACIA), hoy)}, la página se pausa: no se borra nada y vuelve apenas pagás. ${comoPagar}`
    case 'pausar':
      return `${hola} ${sujeto} ${pasado} el ${fecha}. Para que tu página siga tomando turnos, ${elPlan}. Si no está pago, la página se pausa en estos días: no se borra nada y vuelve apenas pagás. ${comoPagar}`
    case 'pausado':
      return `${hola} Pausamos la página de ${local} porque no registramos el pago del plan ${plan}${precio ? ` (${precio} por mes)` : ''}. No se borró nada: apenas pagás, vuelve. ${comoPagar}`
    default:
      return null
  }
}
