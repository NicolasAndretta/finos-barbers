/**
 * src/lib/cobros.ts — SOLO SERVIDOR.
 *
 * Las reglas de cobro de los locales, en un solo lugar:
 *
 *   1. modoDeCobro: cómo cobra un local.
 *        online          → activo y con su Mercado Pago conectado: se cobra de verdad.
 *        muestra         → en demo: el flujo se muestra entero pero NUNCA se
 *                          cobra (decisión 5), aunque tenga una cuenta conectada.
 *        sin_mercadopago → activo sin Mercado Pago (o con la conexión vencida):
 *                          la seña se paga por transferencia y la tienda queda
 *                          como catálogo.
 *
 *   2. Las referencias: cada cobro le dice a Mercado Pago qué se está cobrando
 *      ("turno:<id>" o "pedido:<id>"), y con eso se lo reconoce a la vuelta.
 *
 *   3. verificarPago: lo ÚNICO que decide si algo está pagado. Lo usan el aviso
 *      de Mercado Pago (el webhook) y las páginas a las que vuelve el cliente.
 *      Se le pregunta el pago a Mercado Pago con la cuenta del local, y para
 *      darlo por pagado tienen que coincidir cuatro cosas:
 *        - que esté aprobado;
 *        - que lo haya cobrado la cuenta de ESE local;
 *        - que sea de un turno o un pedido de ese mismo local;
 *        - que el monto sea el de la seña o el del pedido.
 *      Lo que la página de vuelta trae en la dirección (estado, número de
 *      pago) NO se cree: cualquiera la puede escribir a mano.
 *
 *   4. devolverSena: devuelve por Mercado Pago la seña de un turno cancelado a
 *      tiempo (0021). Recién la marca devuelta verificarPago, cuando Mercado
 *      Pago confirma que el pago está devuelto.
 */

import 'server-only'
import { cache } from 'react'
import { createServiceClient } from '@/lib/supabase'
import { urlPublica } from '@/lib/sitio'
import { cuentaDelLocal, estadoConexion } from '@/lib/mp-conexion'
import { consultarPago, ErrorDeMercadoPago, reembolsarPago, type PagoMP } from '@/lib/mercadopago'
import type { LocalPublico } from '@/lib/local-datos'

// ─── 1. Cómo cobra cada local ───────────────────────────────────────────────

export type ModoDeCobro = 'online' | 'muestra' | 'sin_mercadopago'

// `cache`: dentro de un mismo pedido se consulta una sola vez (la página y el
// formulario preguntan lo mismo).
const modoPorLocal = cache(async (localId: string, estado: string, conSenas: boolean): Promise<ModoDeCobro> => {
  // Las señas con Mercado Pago son del plan Pro en adelante (Fase 7): sin
  // ellas, la seña va por transferencia (también en una muestra que se está
  // mostrando en el plan Básico).
  if (!conSenas) return 'sin_mercadopago'
  if (estado === 'demo') return 'muestra'
  if (estado !== 'activo') return 'sin_mercadopago'
  if (!urlPublica()) {
    console.error('[cobros] Falta NEXT_PUBLIC_APP_URL / NEXT_PUBLIC_SITE_URL: ningún local cobra online hasta cargarla.')
    return 'sin_mercadopago'
  }
  try {
    const conexion = await estadoConexion(localId)
    return conexion.conectada && conexion.vigente ? 'online' : 'sin_mercadopago'
  } catch (err) {
    console.error('[cobros] No se pudo leer la conexión de Mercado Pago:', err instanceof Error ? err.message : err)
    return 'sin_mercadopago'
  }
})

export function modoDeCobro(local: Pick<LocalPublico, 'id' | 'estado' | 'plan'>): Promise<ModoDeCobro> {
  return modoPorLocal(local.id, local.estado, local.plan.senas)
}

// ─── 2. Referencias y direcciones ───────────────────────────────────────────

export type Referencia = { tipo: 'turno' | 'pedido'; id: string }

export const referenciaDe = (r: Referencia): string => `${r.tipo}:${r.id}`

/** "turno:<uuid>" → { tipo: 'turno', id }. Cualquier otra cosa → null. */
export function leerReferencia(texto: string | null | undefined): Referencia | null {
  const m = /^(turno|pedido):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(texto ?? '')
  return m ? { tipo: m[1] as Referencia['tipo'], id: m[2].toLowerCase() } : null
}

/**
 * Las direcciones que lleva cada cobro: a dónde vuelve el cliente después de
 * pagar, y a dónde avisa Mercado Pago (con el id del local, que nunca cambia;
 * el nombre de la dirección sí puede cambiar).
 */
export function direccionesDelCobro(local: Pick<LocalPublico, 'id' | 'slug'>, vuelta: { ok: string; error: string }) {
  const base = urlPublica()
  if (!base) throw new Error('Falta la dirección pública del sitio (NEXT_PUBLIC_APP_URL).')
  return {
    back_urls: { success: `${base}/${local.slug}${vuelta.ok}`, failure: `${base}/${local.slug}${vuelta.error}`, pending: `${base}/${local.slug}${vuelta.ok}` },
    // Mercado Pago solo vuelve solo (sin que el cliente toque "volver") a una dirección segura.
    ...(base.startsWith('https://') && { auto_return: 'approved' as const }),
    notification_url: `${base}/api/mp/webhook?local=${local.id}`,
  }
}

// ─── 3. Verificar un pago ───────────────────────────────────────────────────

export type ResultadoPago =
  | 'confirmado'     // se aplicó: seña pagada o pedido pagado
  | 'devuelto'       // se aplicó una devolución
  | 'ya_estaba'      // ya estaba aplicado (un aviso repetido): no pasó nada
  | 'pendiente'      // Mercado Pago todavía no lo aprobó
  | 'rechazado'      // no se pagó
  | 'no_corresponde' // no es de este local, otra cuenta, otro monto...: no se toca
  | 'revisar'        // algo que tiene que mirar una persona (quedó en el registro)
  | 'sin_conexion'   // el local no tiene una cuenta vigente para consultarlo
  | 'reintentar'     // Mercado Pago o la base no contestaron: probar más tarde

export type Verificacion = { resultado: ResultadoPago; referencia: Referencia | null }

type Accion = 'confirmar' | 'devolver' | 'pendiente' | 'rechazado'

/**
 * La decisión, sin tocar nada: ¿este pago es de este local y qué hay que
 * hacer con él? Separada para que se lea sola.
 */
export function decidirPago(pago: PagoMP, cuentaDelLocalId: string): { accion: Accion; referencia: Referencia } | { motivo: string } {
  if (pago.cobradorId !== cuentaDelLocalId) return { motivo: `lo cobró otra cuenta (${pago.cobradorId})` }
  const referencia = leerReferencia(pago.referencia)
  if (!referencia) return { motivo: `la referencia no es nuestra (${pago.referencia})` }
  if (pago.moneda !== 'ARS' || pago.monto === null) return { motivo: `moneda o monto raros (${pago.moneda} ${pago.monto})` }
  switch (pago.estado) {
    case 'approved':
      return { accion: 'confirmar', referencia }
    case 'refunded':
    case 'charged_back': // contracargo: el banco le devolvió la plata al cliente
      return { accion: 'devolver', referencia }
    case 'rejected':
    case 'cancelled':
      return { accion: 'rechazado', referencia }
    default: // pending, in_process, authorized, in_mediation...
      return { accion: 'pendiente', referencia }
  }
}

// Lo que contestan las funciones de la base (migración 0011), traducido.
const TRADUCCION: Record<string, ResultadoPago> = {
  confirmada: 'confirmado',
  confirmado: 'confirmado',
  pagada_turno_cancelado: 'revisar',
  confirmado_sin_stock: 'revisar',
  devuelta: 'devuelto',
  devuelto: 'devuelto',
  ya_estaba: 'ya_estaba',
  ya_devuelta: 'ya_estaba',
  revisar_enviado: 'revisar',
  monto_distinto: 'no_corresponde',
  no_existe: 'no_corresponde',
  no_corresponde: 'no_corresponde',
}

// Qué le avisa al registro cada respuesta que pide atención.
const PARA_REVISAR: Record<string, string> = {
  pagada_turno_cancelado: 'se cobró la seña de un turno que ya estaba cancelado: quedó "a devolver" y se pidió la devolución',
  confirmado_sin_stock: 'se cobró un pedido y no alcanzaba el stock: reponer o devolver',
  revisar_enviado: 'llegó una devolución de un pedido que ya se había enviado: la mercadería salió',
  monto_distinto: 'el monto cobrado no coincide con el del turno o el pedido: NO se marcó pagado',
  no_existe: 'la referencia no es un turno ni un pedido de este local: NO se marcó pagado',
}

/**
 * Consulta un pago con la cuenta del local y, si corresponde, lo aplica.
 * Se puede llamar muchas veces con el mismo pago: solo la primera hace algo.
 * No refresca pantallas (lo hace quien la llama, si puede).
 */
export async function verificarPago(localId: string, pagoId: string): Promise<Verificacion> {
  // Los números de pago de Mercado Pago son solo dígitos. Cualquier otra cosa
  // es alguien probando a mano.
  if (!/^\d{1,20}$/.test(pagoId)) return { resultado: 'no_corresponde', referencia: null }

  let cuenta: Awaited<ReturnType<typeof cuentaDelLocal>>
  try {
    cuenta = await cuentaDelLocal(localId)
  } catch (err) {
    console.error(`[cobros] No se pudo leer la cuenta del local ${localId}:`, err instanceof Error ? err.message : err)
    return { resultado: 'reintentar', referencia: null }
  }
  if (!cuenta) return { resultado: 'sin_conexion', referencia: null }

  let pago: PagoMP | null
  try {
    pago = await consultarPago(cuenta.token, pagoId)
  } catch (err) {
    const estado = err instanceof ErrorDeMercadoPago ? err.estado : 0
    console.error(`[cobros] No se pudo consultar el pago ${pagoId} del local ${localId}:`, err instanceof Error ? err.message : err)
    // 401/403: el token del local no sirve más (revocó el permiso desde su
    // Mercado Pago). Reintentar no lo arregla: hay que reconectar.
    return { resultado: estado === 401 || estado === 403 ? 'sin_conexion' : 'reintentar', referencia: null }
  }
  if (!pago) return { resultado: 'no_corresponde', referencia: null } // no existe, o no es de esta cuenta

  const decision = decidirPago(pago, cuenta.mpUserId)
  if ('motivo' in decision) {
    console.error(`[cobros] Pago ${pagoId} del local ${localId} descartado: ${decision.motivo}.`)
    return { resultado: 'no_corresponde', referencia: null }
  }
  const { accion, referencia } = decision
  if (accion === 'pendiente') return { resultado: 'pendiente', referencia }
  if (accion === 'rechazado') return { resultado: 'rechazado', referencia }

  const funcion = `${accion === 'confirmar' ? 'confirmar' : 'devolver'}_pago_${referencia.tipo === 'turno' ? 'sena' : 'pedido'}`
  const { data, error } = await createServiceClient().rpc(funcion, {
    p_local: localId,
    [referencia.tipo === 'turno' ? 'p_turno' : 'p_pedido']: referencia.id,
    p_pago: pago.id,
    ...(accion === 'confirmar' && { p_monto: pago.monto }),
  })
  if (error) {
    console.error(`[cobros] La base no pudo aplicar el pago ${pagoId} (${funcion}): ${error.message}`)
    return { resultado: 'reintentar', referencia }
  }

  const respuesta = String(data)
  if (PARA_REVISAR[respuesta]) {
    console.error(`[cobros] ⚠️ REVISAR — local ${localId}, ${referencia.tipo} ${referencia.id}, pago ${pagoId}: ${PARA_REVISAR[respuesta]}.`)
  }
  // La seña entró cuando el turno ya estaba cancelado (0021): se le devuelve al
  // cliente. Si no sale, queda "a devolver" a la vista del local.
  if (respuesta === 'pagada_turno_cancelado') await devolverSena(localId, referencia.id)
  return { resultado: TRADUCCION[respuesta] ?? 'revisar', referencia }
}

// ─── 4. Devolver una seña ───────────────────────────────────────────────────

export type ResultadoDevolucion =
  | 'devuelta'          // Mercado Pago confirmó que está devuelta
  | 'en_curso'          // Mercado Pago la aceptó y la está procesando: se confirma con su aviso
  | 'la_devuelve_el_local' // se pagó por transferencia o en efectivo: no hay nada automático
  | 'fallo'             // no salió: queda "a devolver", con el motivo a la vista del local
  | 'nada_que_devolver' // la seña no estaba "a devolver"

/** El motivo, en palabras para el local, de por qué una devolución no salió. */
function motivoDelFallo(err: unknown): string {
  const estado = err instanceof ErrorDeMercadoPago ? err.estado : 0
  if (estado === 401 || estado === 403) {
    return 'Mercado Pago no dejó devolverla: el permiso de la cuenta conectada venció o no alcanza. Reconectá Mercado Pago en Cobros y tocá Reintentar, o devolvela desde tu cuenta de Mercado Pago.'
  }
  if (estado === 400) {
    return 'Mercado Pago rechazó la devolución (puede ser que no haya saldo en la cuenta). Tocá Reintentar más tarde, o devolvela desde tu cuenta de Mercado Pago.'
  }
  return 'Mercado Pago no contestó. Tocá Reintentar en un rato.'
}

/**
 * Devuelve la seña de un turno que quedó "a devolver" (cancelado a tiempo, o
 * cancelado por el local). Solo si se pagó por Mercado Pago: una transferencia
 * la devuelve el local, a mano.
 *
 *   1. Se le pide la devolución a Mercado Pago con la cuenta del local, con una
 *      clave fija por turno: si se pide dos veces, devuelve una sola.
 *   2. Se vuelve a consultar el pago (verificarPago). Recién si Mercado Pago
 *      dice que está devuelto, la seña queda "devuelta" y sale de la caja.
 *   3. Si algo falla, la seña sigue "a devolver" y el motivo queda escrito, a
 *      la vista del local, que la puede reintentar.
 *
 * Se puede llamar todas las veces que haga falta.
 */
export async function devolverSena(localId: string, turnoId: string): Promise<ResultadoDevolucion> {
  const servidor = createServiceClient()
  const anotar = async (detalle: string) => {
    const { error } = await servidor.rpc('anotar_devolucion', { p_local: localId, p_turno: turnoId, p_detalle: detalle })
    if (error) console.error(`[cobros] No se pudo anotar la devolución del turno ${turnoId}: ${error.message}`)
  }

  const { data: turno, error } = await servidor
    .from('turnos')
    .select('sena_estado, mp_payment_id')
    .eq('id', turnoId)
    .eq('local_id', localId)
    .maybeSingle()
  if (error || !turno) {
    console.error(`[cobros] No se pudo leer el turno ${turnoId} para devolver la seña:`, error?.message ?? 'no existe')
    return 'fallo'
  }
  if (turno.sena_estado !== 'a_devolver') return turno.sena_estado === 'devuelta' ? 'devuelta' : 'nada_que_devolver'
  if (!turno.mp_payment_id) return 'la_devuelve_el_local'

  let cuenta: Awaited<ReturnType<typeof cuentaDelLocal>>
  try {
    cuenta = await cuentaDelLocal(localId)
  } catch (err) {
    console.error(`[cobros] No se pudo leer la cuenta del local ${localId}:`, err instanceof Error ? err.message : err)
    await anotar('No se pudo leer la cuenta de Mercado Pago del local. Tocá Reintentar en un rato.')
    return 'fallo'
  }
  if (!cuenta) {
    await anotar('El local no tiene Mercado Pago conectado. Conectalo en Cobros y tocá Reintentar, o devolvela desde tu cuenta de Mercado Pago.')
    return 'fallo'
  }

  // Después de consultar el pago, lo que vale es cómo quedó la seña en la base.
  // La respuesta de verificarPago no alcanza: "ya_estaba" puede querer decir
  // "la seña ya estaba anotada", no "ya está devuelta".
  const quedoDevuelta = async (pagoId: string) => {
    await verificarPago(localId, pagoId)
    const { data } = await servidor
      .from('turnos')
      .select('sena_estado')
      .eq('id', turnoId)
      .eq('local_id', localId)
      .maybeSingle()
    return data?.sena_estado === 'devuelta'
  }

  try {
    await reembolsarPago(cuenta.token, turno.mp_payment_id, `devolucion-turno-${turnoId}`)
  } catch (err) {
    console.error(`[cobros] Mercado Pago no devolvió la seña del turno ${turnoId}:`, err instanceof Error ? err.message : err)
    // Puede que ya estuviera devuelta (por ejemplo, el local la devolvió desde
    // su Mercado Pago): se consulta el pago antes de dar por fallada la devolución.
    if (await quedoDevuelta(turno.mp_payment_id)) return 'devuelta'
    await anotar(motivoDelFallo(err))
    return 'fallo'
  }

  if (await quedoDevuelta(turno.mp_payment_id)) return 'devuelta'
  await anotar('Mercado Pago aceptó la devolución y la está procesando. Se marca devuelta sola cuando la confirme.')
  return 'en_curso'
}
