'use server'

/**
 * src/app/actions/mi-turno.ts
 *
 * Lo que se hace desde el link propio de un turno (/<local>/mi-turno/<token>),
 * sin cuenta (0020 y 0021): cancelarlo dentro del plazo, pagar la seña que
 * falta, confirmar que va (el "Sí, voy" del recordatorio, 0027) y dejar la
 * reseña cuando el local marcó que vino.
 *
 * El token es la llave: quien lo tiene es quien reservó. Las funciones de la
 * base buscan el turno por la huella del token y revisan todo (el plazo, la
 * seña, que haya venido, los 14 días). Las llama solo el servidor, con un tope
 * por conexión antes.
 */

import { createServiceClient } from '@/lib/supabase'
import { crearPreferencia } from '@/lib/mercadopago'
import { cuentaDelLocal } from '@/lib/mp-conexion'
import { direccionesDelCobro, modoDeCobro, referenciaDe } from '@/lib/cobros'
import { localDeAccion } from '@/lib/local'
import { refrescarLocales } from '@/lib/refrescar'
import { DEMASIADOS_INTENTOS, permitirPorConexion } from '@/lib/limite'
import { esToken, trasCancelar, turnoPorLink, type SenaAlCancelar } from '@/lib/turnos-servidor'

export type ResultadoCancelar = {
  error?: string
  /** Ya pasó el plazo: la pantalla muestra el WhatsApp del local. */
  fueraDePlazo?: boolean
  /** Qué pasó con la seña: se devolvió, está en curso, la devuelve el local, no se pudo... */
  devolucion?: string | null
}

export async function cancelarPorLink(formData: FormData): Promise<ResultadoCancelar> {
  const local = await localDeAccion(formData.get('local'))
  const token = formData.get('token')
  if (!esToken(token)) return { error: 'Ese link no es de ningún turno.' }
  if (!(await permitirPorConexion('mi-turno', 20, 10 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }

  // Que el link sea de un turno de ESTE local (la página es la de este local).
  const turno = await turnoPorLink(token).catch(() => null)
  if (!turno || turno.local_id !== local.id) return { error: 'Ese link no es de ningún turno de este local.' }

  const { data, error } = await createServiceClient().rpc('cancelar_por_link', { p_token: token })
  if (error) {
    if (error.code === 'RT003') return { error: error.message, fueraDePlazo: true }
    if (error.code === 'P0001') return { error: error.message }
    console.error('[mi-turno] No se pudo cancelar:', error.message)
    return { error: 'No pudimos cancelar el turno. Probá de nuevo en un momento, o escribile al local.' }
  }
  const r = data as { turno: string; local: string; sena: SenaAlCancelar }

  let devolucion: string | null = null
  if (r.sena !== 'ya_estaba') devolucion = (await trasCancelar(local, r.turno, r.sena)).devolucion
  refrescarLocales()
  return { devolucion }
}

/**
 * "Sí, voy": el cliente confirma que va (el botón del mail de recordatorio,
 * 0027). El local lo ve en el panel. No cambia el estado del turno: si falta
 * la seña, sigue faltando.
 */
export async function confirmarAsistenciaPorLink(formData: FormData): Promise<{ error?: string }> {
  const local = await localDeAccion(formData.get('local'))
  const token = formData.get('token')
  if (!esToken(token)) return { error: 'Ese link no es de ningún turno.' }
  if (!(await permitirPorConexion('mi-turno', 20, 10 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }

  const turno = await turnoPorLink(token).catch(() => null)
  if (!turno || turno.local_id !== local.id) return { error: 'Ese link no es de ningún turno de este local.' }

  const { error } = await createServiceClient().rpc('confirmar_asistencia_por_link', { p_token: token })
  if (error) {
    if (error.code === 'P0001') return { error: error.message }
    console.error('[mi-turno] No se pudo confirmar la asistencia:', error.message)
    return { error: 'No pudimos guardarlo. Probá de nuevo en un momento, o escribile al local.' }
  }
  return {}
}

/**
 * Pagar la seña desde el link (06/12/2026). Antes, si el cliente salía de la
 * pantalla de la reserva sin pagar, no tenía cómo volver al cobro: el link
 * decía "falta la seña" y nada más.
 *
 * Arma un cobro nuevo de Mercado Pago para ESE turno, igual que crearReserva.
 * Es seguro repetirlo: lo que confirma la seña es el aviso de Mercado Pago
 * (confirmar_pago_sena, que no mira con qué cobro se pagó), y si ya estaba
 * pagada no se cobra de nuevo porque el botón no aparece.
 */
export async function pagarSenaPorLink(formData: FormData): Promise<{ error?: string; urlCheckout?: string }> {
  const local = await localDeAccion(formData.get('local'))
  const token = formData.get('token')
  if (!esToken(token)) return { error: 'Ese link no es de ningún turno.' }
  if (!(await permitirPorConexion('mi-turno', 20, 10 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }

  const turno = await turnoPorLink(token).catch(() => null)
  if (!turno || turno.local_id !== local.id) return { error: 'Ese link no es de ningún turno de este local.' }
  if (turno.estado !== 'pendiente' || turno.sena_estado !== 'pendiente' || !turno.sena_monto || turno.sena_monto <= 0) {
    return { error: 'Este turno no tiene una seña para pagar.' }
  }
  if (turno.ya_paso) return { error: 'El turno ya pasó.' }
  if ((await modoDeCobro(local)) !== 'online') {
    return { error: 'Este local no está cobrando con Mercado Pago ahora. Pagá la seña por transferencia.' }
  }

  try {
    const cuenta = await cuentaDelLocal(local.id)
    if (!cuenta) throw new Error('el local no tiene una cuenta de Mercado Pago vigente')
    const servidor = createServiceClient()
    // El mail de quien reservó (Mercado Pago lo pide para el comprobante). No
    // está en turno_por_link a propósito: la página no lo muestra.
    const { data: contacto } = await servidor.from('turnos').select('cliente_email').eq('id', turno.id).eq('local_id', local.id).maybeSingle()
    const cobro = await crearPreferencia(cuenta.token, {
      items: [{
        id: turno.id,
        title: `Seña ${local.senaPorcentaje}% — ${turno.servicio || 'turno'} (${local.nombreCorto})`,
        quantity: 1,
        unit_price: turno.sena_monto,
        currency_id: 'ARS',
      }],
      ...(contacto?.cliente_email && { payer: { email: contacto.cliente_email } }),
      external_reference: referenciaDe({ tipo: 'turno', id: turno.id }),
      // Igual que al reservar: vuelve a una página sin datos en la dirección (el
      // link del turno nunca viaja a Mercado Pago; lo guarda el navegador).
      ...direccionesDelCobro(local, { ok: '/reserva-lista', error: '/reserva-lista' }),
    })
    await servidor.from('turnos').update({ mp_preference_id: cobro.id }).eq('id', turno.id).eq('local_id', local.id)
    return { urlCheckout: cobro.url }
  } catch (err) {
    console.error('[mi-turno] No se pudo armar el cobro de la seña:', err instanceof Error ? err.message : err)
    return { error: 'No pudimos abrir Mercado Pago en este momento. Probá de nuevo en un rato, o pagá la seña por transferencia.' }
  }
}

export async function dejarResenaPorLink(formData: FormData): Promise<{ error?: string }> {
  const local = await localDeAccion(formData.get('local'))
  const token = formData.get('token')
  const rating = Number(formData.get('rating'))
  const texto = formData.get('texto')
  if (!esToken(token) || typeof texto !== 'string') return { error: 'Faltan datos.' }
  if (!(await permitirPorConexion('mi-turno', 20, 10 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }
  const turno = await turnoPorLink(token).catch(() => null)
  if (!turno || turno.local_id !== local.id) return { error: 'Ese link no es de ningún turno de este local.' }

  const { error } = await createServiceClient().rpc('dejar_resena_por_link', {
    p_token: token, p_rating: rating, p_texto: texto.slice(0, 600),
  })
  if (error) {
    if (error.code === 'P0001') return { error: error.message }
    console.error('[mi-turno] No se pudo guardar la reseña:', error.message)
    return { error: 'No pudimos guardar la reseña. Probá de nuevo en un momento.' }
  }
  refrescarLocales()
  return {}
}
