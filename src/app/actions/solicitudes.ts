'use server'

/**
 * src/app/actions/solicitudes.ts
 *
 * Los pedidos del "Botón de baja" y del "Botón de arrepentimiento" de la página
 * del producto (migración 0019): quedan guardados, con su código, y el equipo
 * los ve y los responde en /plataforma/solicitudes.
 *
 * Dos lados:
 *   - registrarSolicitud: la manda cualquiera, sin cuenta. Por eso tiene tres
 *     frenos: un campo trampa para robots, un tope por conexión, y la base, que
 *     revisa los datos otra vez y no acepta más de 3 por día con el mismo mail.
 *   - marcarSolicitudRespondida: el equipo, con su sesión. La base revisa que
 *     sea del equipo.
 */

import { revalidatePath } from 'next/cache'
import { createClient, createServiceClient } from '@/lib/supabase'
import { DEMASIADOS_INTENTOS, permitirPorConexion } from '@/lib/limite'
import { sendAvisoSolicitud } from '@/lib/resend'

export type TipoDeSolicitud = 'baja' | 'arrepentimiento'

export type EstadoSolicitud = { error?: string; codigo?: string }

const texto = (formData: FormData, campo: string, max: number) =>
  ((formData.get(campo) as string | null) ?? '').trim().slice(0, max)

/**
 * Guarda un pedido y devuelve su código. La página se lo muestra a la persona
 * en el momento: ese código es su constancia.
 */
export async function registrarSolicitud(formData: FormData): Promise<EstadoSolicitud> {
  const tipo = formData.get('tipo')
  if (tipo !== 'baja' && tipo !== 'arrepentimiento') return { error: 'No pudimos registrar el pedido. Probá de nuevo.' }

  // El campo trampa: está en el formulario pero no se ve. Una persona no lo
  // completa; un robot que llena todo, sí.
  if (texto(formData, 'sitio', 200)) return { error: 'No pudimos registrar el pedido. Probá de nuevo.' }

  if (!(await permitirPorConexion('solicitud', 3, 60 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }

  const nombre = texto(formData, 'nombre', 120)
  const mail = texto(formData, 'mail', 200).toLowerCase()
  const local = texto(formData, 'local', 120)
  const detalle = texto(formData, 'detalle', 1000)
  if (nombre.length < 2) return { error: 'Poné tu nombre y apellido.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return { error: 'Revisá el mail: no parece una dirección válida.' }
  if (!local) return { error: 'Poné el nombre de tu local.' }

  let codigo: string
  try {
    // Con la llave del servidor: la función de la base no la puede llamar un
    // visitante (así el tope por conexión de arriba no se puede saltear). No
    // hay local que filtrar: un pedido es del producto, no de un local.
    const { data, error } = await createServiceClient().rpc('registrar_solicitud', {
      p_tipo: tipo, p_nombre: nombre, p_mail: mail, p_local: local, p_detalle: detalle,
    })
    if (error) {
      // Los mensajes de la función están escritos para la persona (P0001). Lo
      // demás es una falla nuestra: no se le muestra el detalle.
      if (error.code === 'P0001') return { error: error.message }
      console.error('[solicitudes] No se pudo guardar el pedido:', error.message)
      return { error: 'No pudimos registrar el pedido. Probá de nuevo en un momento, o escribinos.' }
    }
    codigo = String(data)
  } catch (err) {
    console.error('[solicitudes] No se pudo guardar el pedido:', err instanceof Error ? err.message : err)
    return { error: 'No pudimos registrar el pedido. Probá de nuevo en un momento, o escribinos.' }
  }

  // El pedido ya está guardado: el aviso por mail al equipo es una ayuda.
  const aviso = await sendAvisoSolicitud({ tipo, codigo, nombre, mail, local, detalle })
  if (!aviso.ok) console.error('[solicitudes] Sin aviso por mail:', aviso.error)

  revalidatePath('/plataforma', 'layout')
  return { codigo }
}

/** El equipo anota que respondió un pedido, con una nota de qué se hizo. */
export async function marcarSolicitudRespondida(formData: FormData): Promise<{ error?: string }> {
  const id = texto(formData, 'solicitud', 40)
  const nota = texto(formData, 'nota', 500)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { error: 'Ese pedido no existe.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('marcar_solicitud_respondida', { p_solicitud: id, p_nota: nota })
  if (error) return { error: error.message }
  revalidatePath('/plataforma', 'layout')
  return {}
}
