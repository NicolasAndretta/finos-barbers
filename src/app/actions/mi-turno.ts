'use server'

/**
 * src/app/actions/mi-turno.ts
 *
 * Lo que se hace desde el link propio de un turno (/<local>/mi-turno/<token>),
 * sin cuenta (0020 y 0021): cancelarlo dentro del plazo y dejar la reseña
 * cuando el local marcó que vino.
 *
 * El token es la llave: quien lo tiene es quien reservó. Las funciones de la
 * base buscan el turno por la huella del token y revisan todo (el plazo, la
 * seña, que haya venido, los 14 días). Las llama solo el servidor, con un tope
 * por conexión antes.
 */

import { createServiceClient } from '@/lib/supabase'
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
