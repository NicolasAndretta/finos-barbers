/**
 * src/lib/mail-de-cobros.ts — SOLO SERVIDOR.
 *
 * El mail diario de cobros (0030): todas las mañanas, a la casilla del equipo
 * (AVISOS_MAIL), los locales a los que hay que avisarles hoy (día 25), los que
 * vencen hoy, los vencidos y los que hay que pausar (día 35), cada uno con el
 * link a su ficha en /plataforma. Si no hay nada, no se manda.
 *
 * No tiene reloj propio: lo llama /api/recordatorios, que el reloj de la base
 * pide cada 10 minutos con su llave (0027). Acá:
 *
 *   1. Si falta algo para que el mail llegue (AVISOS_MAIL, EMAIL_FROM, la
 *      clave de Resend, la dirección del sitio), no se toma nada.
 *   2. Antes de la hora del mail (las 9 de Argentina), no se toma nada.
 *   3. tomar_mail_de_cobros revisa la llave y toma el día: si ya salió (o lo
 *      está mandando otro pedido), devuelve null y no se hace nada. Por eso
 *      llamarlo de más no manda dos mails.
 *   4. Las etapas salen de cobroDe, la misma cuenta que usa /plataforma.
 *   5. Sale el mail, o no había nada: el día queda resuelto. Si no salió, se
 *      suelta y lo intenta la vuelta siguiente (hasta 3 veces).
 */

import 'server-only'
import { createServiceClient } from '@/lib/supabase'
import { urlPublica } from '@/lib/sitio'
import { esDemoDelProducto } from '@/lib/producto'
import { diaDeLaSemana } from '@/lib/horarios'
import { APARTADOS_DEL_MAIL, DIAS_DE_GRACIA, apartadoDelMail, cobroDe, fechaLarga, sumarDias, type ApartadoDelMail, type Cobro } from '@/lib/cobro'
import { motivoParaNoMandarCobros, sendMailDeCobros, type DatosMailDeCobros, type LocalDelMailDeCobros } from '@/lib/resend'
import { LlaveInvalida } from '@/lib/recordatorios'

/**
 * Desde qué hora (de Argentina) sale el mail: la primera vuelta del reloj
 * después de las 9. MAIL_COBROS_DESDE_HORA lo cambia (0 a 23); en producción
 * no hace falta cargarla. Las pruebas la ponen en 0.
 */
function horaDelMail(): number {
  const valor = Number(process.env.MAIL_COBROS_DESDE_HORA)
  return Number.isInteger(valor) && valor >= 0 && valor <= 23 && process.env.MAIL_COBROS_DESDE_HORA?.trim() ? valor : 9
}

function horaEnArgentina(ahora: number): number {
  return Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' }).format(ahora))
}

/** Lo que devuelve tomar_mail_de_cobros (0030). */
type DiaTomado = {
  fecha: string
  locales: {
    id: string; slug: string; nombre: string; estado: string; plan: string
    gratis_hasta: string | null; pagado_hasta: string | null; pausa_motivo: string | null
  }[]
}

export type CorridaCobros = {
  /** Por qué no se intentó (falta configurar algo). */
  apagado?: string
  /** Todavía no es la hora del mail. */
  esperando?: string
  /** El día ya estaba resuelto (o lo está mandando otro pedido). */
  yaResuelto?: boolean
  /** Salió el mail. */
  salio?: boolean
  /** Cuántos locales iban (0: no había nada y no se mandó). */
  locales?: number
  /** Por qué no salió (vuelve a intentarlo en 10 minutos). */
  error?: string
}

const TEXTOS: Record<ApartadoDelMail, { titulo: string; ayuda: string; tono: 'peligro' | 'aviso' }> = {
  'pausar': { titulo: 'Para pausar', tono: 'peligro', ayuda: 'Pasaron los 35 días y no está el pago. Fijate si entró; si no, pausalo desde su ficha.' },
  'vencido': { titulo: 'Vencidos', tono: 'aviso', ayuda: 'Todavía no se pausan. Fijate si entró la transferencia: si pagó, anotalo en su ficha.' },
  'vence-hoy': { titulo: 'Vencen hoy', tono: 'aviso', ayuda: 'Hoy es el último día. Mandales el aviso desde su ficha.' },
  'avisar-hoy': { titulo: 'Para avisar hoy', tono: 'aviso', ayuda: 'Faltan 5 días para que venza (el día 25). Mandales el aviso desde su ficha.' },
}

const EN_EL_ASUNTO: Record<ApartadoDelMail, (n: number) => string> = {
  'pausar': (n) => `${n} para pausar`,
  'vencido': (n) => `${n} ${n === 1 ? 'vencido' : 'vencidos'}`,
  'vence-hoy': (n) => `${n} ${n === 1 ? 'vence' : 'vencen'} hoy`,
  'avisar-hoy': (n) => `${n} para avisar`,
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** "Prueba gratis, plan Básico · venció el 14 de diciembre · se pausa el 19 de diciembre" */
function detalleDe(cobro: Cobro, apartado: ApartadoDelMail, plan: string, hoy: string): string {
  const de = cobro.pago ? `Plan ${plan}` : `Prueba gratis, plan ${plan}`
  const vence = cobro.vence!
  const cuando = {
    'pausar': `venció el ${fechaLarga(vence, hoy)} (hace ${-cobro.dias!} días)`,
    'vencido': `venció el ${fechaLarga(vence, hoy)} · se pausa el ${fechaLarga(sumarDias(vence, DIAS_DE_GRACIA), hoy)}`,
    'vence-hoy': 'vence hoy',
    'avisar-hoy': `vence el ${fechaLarga(vence, hoy)}`,
  }[apartado]
  return `${de} · ${cuando}`
}

/** El mail del día, armado, o null si hoy no hay nada que hacer. Sin base: se puede probar suelto. */
export function armarMailDeCobros(dia: DiaTomado, url: string): (DatosMailDeCobros & { total: number }) | null {
  const hoy = dia.fecha
  const porApartado = new Map<ApartadoDelMail, LocalDelMailDeCobros[]>()
  for (const l of dia.locales) {
    if (esDemoDelProducto(l.slug)) continue
    const cobro = cobroDe({ estado: l.estado, gratisHasta: l.gratis_hasta, pagadoHasta: l.pagado_hasta, pausaMotivo: l.pausa_motivo, hoy })
    const apartado = apartadoDelMail(cobro)
    if (!apartado) continue
    const lista = porApartado.get(apartado) ?? []
    lista.push({ nombre: l.nombre, detalle: detalleDe(cobro, apartado, l.plan, hoy), link: `${url}/plataforma/${l.slug}` })
    porApartado.set(apartado, lista)
  }
  const con = APARTADOS_DEL_MAIL.filter((a) => porApartado.has(a))
  if (con.length === 0) return null
  return {
    hoy: `${DIAS[diaDeLaSemana(hoy)]} ${fechaLarga(hoy, hoy)}`,
    asunto: `Cobros de hoy: ${con.map((a) => EN_EL_ASUNTO[a](porApartado.get(a)!.length)).join(' · ')}`,
    apartados: con.map((a) => ({ ...TEXTOS[a], locales: porApartado.get(a)! })),
    plataforma: `${url}/plataforma`,
    total: con.reduce((s, a) => s + porApartado.get(a)!.length, 0),
  }
}

export async function mandarMailDeCobros(llave: string, ahora: number = Date.now()): Promise<CorridaCobros> {
  const url = urlPublica()
  const motivo = motivoParaNoMandarCobros() ?? (url ? null : 'Falta NEXT_PUBLIC_APP_URL (la dirección del sitio, para los links del mail).')
  if (motivo) return { apagado: motivo }
  const desde = horaDelMail()
  if (horaEnArgentina(ahora) < desde) return { esperando: `Sale desde las ${desde} (hora de Argentina).` }

  const servidor = createServiceClient()
  const { data, error } = await servidor.rpc('tomar_mail_de_cobros', { p_llave: llave })
  if (error) {
    if (error.code === '42501') throw new LlaveInvalida('La llave de los recordatorios no es válida.')
    throw new Error(`No se pudo tomar el mail de cobros: ${error.message}`)
  }
  if (!data) return { yaResuelto: true }
  const dia = data as DiaTomado

  const cerrar = async (salio: boolean, locales: number, detalle: string) => {
    const { error: e } = await servidor.rpc('cerrar_mail_de_cobros', { p_fecha: dia.fecha, p_salio: salio, p_locales: locales, p_detalle: detalle })
    if (e) console.error('[mail de cobros] No pude cerrar el día:', e.message)
  }

  let mail: ReturnType<typeof armarMailDeCobros>
  try {
    mail = armarMailDeCobros(dia, url!)
  } catch (err) {
    await cerrar(false, 0, err instanceof Error ? err.message : 'No se pudo armar.')
    throw err
  }
  if (!mail) {
    await cerrar(true, 0, 'No había nada que avisar: no se mandó.')
    return { salio: false, locales: 0 }
  }
  const envio = await sendMailDeCobros(mail)
  if (envio.ok) {
    await cerrar(true, mail.total, envio.id)
    return { salio: true, locales: mail.total }
  }
  console.error('[mail de cobros] No salió:', envio.error)
  await cerrar(false, mail.total, envio.error)
  return { salio: false, locales: mail.total, error: envio.error }
}
