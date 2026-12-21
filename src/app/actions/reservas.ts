'use server'

import { createClient, createServiceClient } from '@/lib/supabase'
import { crearPreferencia } from '@/lib/mercadopago'
import { cuentaDelLocal } from '@/lib/mp-conexion'
import { direccionesDelCobro, modoDeCobro, referenciaDe } from '@/lib/cobros'
import { getProfile, requireProfile, requireUser } from '@/lib/auth'
import { sendConfirmacionTurno, sendAvisoReserva, datosDelLocal, type DatosAvisoReserva } from '@/lib/resend'
import { whatsappInternacional } from '@/lib/contacto'
import { urlPublica } from '@/lib/sitio'
import { getLocal, localDeAccion } from '@/lib/local'
import { localVisible, rutaLocal, type LocalPublico } from '@/lib/local-datos'
import { refrescarLocales } from '@/lib/refrescar'
import { DEMASIADOS_INTENTOS, permitirPorConexion } from '@/lib/limite'
import { formatPrecio } from '@/lib/format'
import { linkDelTurno, nuevoToken, trasCancelar, type SenaAlCancelar } from '@/lib/turnos-servidor'
import {
  ahoraEnZona, aHora, aMinutos, diaDeLaSemana, horariosLibres, interseccion, sumarDias,
  MENSAJE_SIN_HORARIOS, type MotivoSinHorarios,
} from '@/lib/horarios'

// La seña se paga siempre por adelantado (online), nunca en el local.
export type MetodoPago = 'mercadopago' | 'transferencia'

// Las acciones reciben el nombre corto del local (el de la dirección, "roble")
// y lo buscan ellas mismas: nunca confían en un id que mande el navegador.

export async function getServicios(slug: string) {
  const local = await localDeAccion(slug)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('servicios')
    .select('*')
    .eq('local_id', local.id)
    .eq('activo', true)
    .order('nombre')
  
  if (error) throw new Error(error.message)
  return data
}

export async function getBarberos(slug: string) {
  const local = await localDeAccion(slug)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('barberos')
    .select('*')
    .eq('local_id', local.id)
    .eq('activo', true)
    .order('nombre')
  
  if (error) throw new Error(error.message)
  return data
}

// ¿Tiene forma de id (uuid) o de fecha (AAAA-MM-DD)? Se revisa antes de
// consultar, porque una Server Action se puede llamar sin pasar por la pantalla.
const esId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const esFecha = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)

export type Disponibilidad = { horarios: string[]; motivo?: MotivoSinHorarios }

const ZONA_POR_DEFECTO = 'America/Argentina/Buenos_Aires'

/**
 * Qué horarios se pueden ofrecer para un servicio, con un profesional, un día
 * (Fase 3b). Si no hay ninguno, dice por qué, para que la pantalla lo explique.
 *
 *  1. El servicio: cuánto dura y de qué local es.
 *  2. Las reglas del local: anticipación mínima, hasta cuántos días adelante y
 *     su zona horaria ("hoy" y "ya pasó" se miden en la hora del local).
 *  3. Los horarios de ese día de la semana: los del local y, si el profesional
 *     tiene propios, los que tienen en común (el local abierto Y él trabajando).
 *  4. Las ausencias de ese día: feriado del local o licencia del profesional.
 *  5. Los turnos ya tomados por cualquiera.
 *  6. Los horarios libres: entran completos en un tramo (no se meten en el
 *     hueco del mediodía), no se pisan con nada y, si es hoy, empiezan después
 *     de ahora + la anticipación.
 *
 * Lo que no es público (las reglas, las ausencias, los turnos de otros) se lee
 * con la llave del servidor, y de acá solo sale la lista de horarios: ningún
 * dato de otros clientes ni el motivo de una ausencia.
 */
export async function getDisponibilidad(barberoId: string, fecha: string, servicioId: string): Promise<Disponibilidad> {
  // Sin sesión también (desde la Fase 7b se reserva sin cuenta): de acá solo
  // sale la lista de horarios libres, nada de otros clientes. Con datos que
  // tengan forma válida: esta función también se puede llamar directo.
  if (!esId(barberoId) || !esId(servicioId) || !esFecha(fecha)) return { horarios: [] }

  const supabase = await createClient()

  // 1. El servicio. Con la sesión: si el local no es público, no aparece.
  const { data: servicio, error: sErr } = await supabase
    .from('servicios')
    .select('duracion_minutos, local_id')
    .eq('id', servicioId)
    .single()
  if (sErr || !servicio) throw new Error('Servicio no encontrado')

  // Si al servidor le falta la llave (en Hostinger un redeploy puede borrar
  // las variables), se usa la sesión: las reglas quedan en sus valores por
  // defecto y los turnos de otros podrían aparecer libres, pero las reservas
  // no se cortan. Queda escrito en el registro del servidor.
  let servidor = supabase
  try {
    servidor = createServiceClient()
  } catch {
    console.error('[horarios] Falta SUPABASE_SERVICE_ROLE_KEY: horarios calculados sin las reglas privadas del local.')
  }

  // 2. Las reglas del local, y que el profesional sea de ese mismo local.
  const [{ data: reglas }, { data: barbero }] = await Promise.all([
    servidor.from('locales').select('anticipacion_minutos, dias_reserva, zona_horaria').eq('id', servicio.local_id).maybeSingle(),
    servidor.from('barberos').select('id').eq('id', barberoId).eq('local_id', servicio.local_id).maybeSingle(),
  ])
  if (!barbero) return { horarios: [] }
  const anticipacion = reglas?.anticipacion_minutos ?? 60
  const diasReserva = reglas?.dias_reserva ?? 60
  const ahora = ahoraEnZona(reglas?.zona_horaria || ZONA_POR_DEFECTO)

  if (fecha < ahora.fecha) return { horarios: [], motivo: 'pasado' }
  if (fecha > sumarDias(ahora.fecha, diasReserva)) return { horarios: [], motivo: 'muy_adelante' }

  // 3 y 4. Horarios de ese día de la semana, ausencias de esa fecha, y si el
  //        profesional tiene horario propio (en cualquier día).
  const dia = diaDeLaSemana(fecha)
  const [{ data: filas, error: hErr }, { data: ausencias }, { count: tramosPropios }] = await Promise.all([
    servidor.from('horarios').select('barbero_id, desde, hasta').eq('local_id', servicio.local_id).eq('dia_semana', dia),
    servidor.from('ausencias').select('barbero_id').eq('local_id', servicio.local_id).lte('desde', fecha).gte('hasta', fecha),
    servidor.from('horarios').select('id', { count: 'exact', head: true }).eq('local_id', servicio.local_id).eq('barbero_id', barberoId),
  ])
  if (hErr) throw new Error(hErr.message)

  const delLocal = (filas ?? []).filter((f) => f.barbero_id === null).map((f) => ({ desde: f.desde, hasta: f.hasta }))
  if (!delLocal.length || (ausencias ?? []).some((a) => a.barbero_id === null)) return { horarios: [], motivo: 'cerrado' }

  const propios = (filas ?? []).filter((f) => f.barbero_id === barberoId).map((f) => ({ desde: f.desde, hasta: f.hasta }))
  if ((tramosPropios ?? 0) > 0 && !propios.length) return { horarios: [], motivo: 'no_atiende' }
  if ((ausencias ?? []).some((a) => a.barbero_id === barberoId)) return { horarios: [], motivo: 'ausente' }

  const tramos = propios.length ? interseccion(delLocal, propios) : delLocal
  if (!tramos.length) return { horarios: [], motivo: 'no_atiende' }

  // 5. Turnos ya tomados por cualquiera, con ese profesional ese día. Con la
  //    sesión del cliente la base solo le mostraría SUS turnos y los de otros
  //    aparecerían libres (se podían pisar dos turnos: arreglo del 14/10).
  const { data: turnos, error: tErr } = await servidor
    .from('turnos')
    .select(`
      hora,
      servicios (duracion_minutos)
    `)
    .eq('barbero_id', barberoId)
    .eq('fecha', fecha)
    .in('estado', ['pendiente', 'confirmado'])
  if (tErr) throw new Error(tErr.message)

  const ocupados = (turnos || []).map((t: { hora: string; servicios: { duracion_minutos: number }[] | { duracion_minutos: number } }) => {
    const s = Array.isArray(t.servicios) ? t.servicios[0] : t.servicios
    const inicio = aMinutos(t.hora)
    return { inicio: aHora(inicio), fin: aHora(inicio + (s?.duracion_minutos ?? 0)) }
  })

  // 6. Los libres. Si es hoy, desde ahora + la anticipación del local.
  const desdeMinuto = fecha === ahora.fecha ? ahora.minutos + anticipacion : 0
  const horarios = horariosLibres({ tramos, ocupados, duracion: servicio.duracion_minutos, desdeMinuto })
  return horarios.length ? { horarios } : { horarios, motivo: 'sin_lugar' }
}

/** Solo la lista de horarios (la usan crearReserva y el turno a mano del panel). */
export async function getHorariosDisponibles(barberoId: string, fecha: string, servicioId: string): Promise<string[]> {
  return (await getDisponibilidad(barberoId, fecha, servicioId)).horarios
}

export type ResultadoReserva =
  | { error: string; horarioOcupado?: boolean; tope?: boolean }
  | {
      ok: true
      turnoId: string
      /** El link propio del turno: la pantalla lo muestra siempre. */
      link: string
      /** confirmado: listo. pendiente: falta la seña. */
      estado: 'confirmado' | 'pendiente'
      sena: number
      metodo: MetodoPago
      alias: string
      cancelacionHoras: number
      /** Si Resend aceptó el mail (no quiere decir que ya llegó). */
      mail: boolean
      /** Una muestra: no se cobra nada. */
      muestra?: boolean
      /** El pago de la seña por Mercado Pago, si se pudo armar. */
      urlCheckout?: string
      /** Se quiso pagar con Mercado Pago y no se pudo abrir: queda la transferencia. */
      sinMercadoPago?: boolean
    }

type DelAviso = Pick<DatosAvisoReserva,
  'nombreCliente' | 'emailCliente' | 'whatsappCliente' | 'nombreBarbero' | 'servicio' | 'fecha' | 'hora' | 'senaPendiente'>

/**
 * Le avisa al dueño que le reservaron (20/12: en la clase de Delfi salió que es
 * lo primero que pregunta un dueño, "¿y yo cómo me entero?"). Va a las cuentas
 * con las que entra al panel; si no tiene ninguna, al mail del local. En una
 * muestra no sale, como ningún mail. No tira: el turno ya está guardado.
 */
async function avisarAlDueno(servidor: ReturnType<typeof createServiceClient>, local: LocalPublico, datos: DelAviso): Promise<void> {
  if (local.estado !== 'activo') return
  try {
    const { data, error } = await servidor.from('membresias').select('profiles ( email )')
      .eq('local_id', local.id).eq('rol', 'dueno')
    if (error) console.error('[reservas] no se pudieron leer los dueños para el aviso:', error.message)
    const cuentas = ((data ?? []) as { profiles: unknown }[])
      .flatMap((fila) => ([] as unknown[]).concat(fila.profiles ?? []))
      .map((p) => (p as { email?: string | null }).email ?? '')
      .filter(Boolean)
    const { negocio, estadoLocal, profesional } = datosDelLocal(local)
    const base = urlPublica()
    const aviso = await sendAvisoReserva({
      ...datos, negocio, estadoLocal, profesional,
      destinos: cuentas.length ? cuentas : [local.email],
      linkPanel: base ? `${base}${rutaLocal(local.slug, '/admin/turnos')}` : undefined,
    })
    if (!aviso.ok) console.error('[reservas] no se pudo avisar al dueño:', aviso.error)
  } catch (err) {
    console.error('[reservas] no se pudo avisar al dueño:', err instanceof Error ? err.message : err)
  }
}

const texto = (formData: FormData, campo: string, max: number) =>
  ((formData.get(campo) as string | null) ?? '').trim().slice(0, max)

/**
 * Reservar un turno, con cuenta o sin ella (Fase 7b, 0020).
 *
 *  1. Frenos para robots: el campo trampa y un tope por conexión, flojo a
 *     propósito (en una barbería varios clientes comparten el wifi). El freno
 *     fuerte es el de la base: hasta 5 turnos por venir por WhatsApp o por mail.
 *  2. El horario se vuelve a revisar con las reglas del local (horario cortado,
 *     licencias, feriados, anticipación).
 *  3. Lo guarda reservar_turno, en la base: que no se pise con otro (tampoco a
 *     medias, ni con dos reservas a la vez), el tope, y el estado (confirmado,
 *     o pendiente si lleva seña). Con la llave del servidor: la función no la
 *     puede llamar un visitante, así el tope por conexión no se saltea.
 *  4. El link propio del turno: el token se arma acá y en la base va su huella.
 *     La pantalla lo muestra siempre y el mail lo lleva.
 *  5. Si la seña es por Mercado Pago, el cobro.
 */
export async function crearReserva(formData: FormData): Promise<ResultadoReserva> {
  const local = await localDeAccion(formData.get('local'))
  if (!localVisible(local)) return { error: 'Este local no está tomando reservas por ahora.' }

  // El campo trampa: una persona no lo ve ni lo completa.
  if (texto(formData, 'sitio', 200)) return { error: 'No pudimos guardar la reserva. Probá de nuevo.' }

  const barbero_id = texto(formData, 'barbero_id', 40)
  const servicio_id = texto(formData, 'servicio_id', 40)
  const fecha = texto(formData, 'fecha', 10)
  const hora = texto(formData, 'hora', 5)
  const metodo_pago = (texto(formData, 'metodo_pago', 20) || 'mercadopago') as MetodoPago
  if (!esId(barbero_id) || !esId(servicio_id) || !esFecha(fecha) || !/^\d{2}:\d{2}$/.test(hora)) {
    return { error: 'Faltan datos para crear la reserva' }
  }
  if (!['mercadopago', 'transferencia'].includes(metodo_pago)) {
    return { error: 'Método de pago inválido' }
  }

  // Quién reserva. Con cuenta, se usa la cuenta; los datos de contacto igual se
  // piden (el WhatsApp no está en la cuenta).
  const profile = await getProfile()
  const nombre = texto(formData, 'nombre', 80)
  const telefono = texto(formData, 'telefono', 30).replace(/\D/g, '')
  const email = (texto(formData, 'email', 200) || profile?.email || '').toLowerCase()
  if (nombre.length < 2) return { error: 'Poné tu nombre y apellido.' }
  if (telefono.length < 8 || telefono.length > 15) return { error: 'Revisá tu WhatsApp: va con código de área, solo números.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisá el mail: no parece una dirección válida.' }

  if (!(await permitirPorConexion(`reserva:${local.id}`, 10, 10 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }

  // Cómo cobra este local (lib/cobros.ts). Un local activo sin Mercado Pago no
  // ofrece esa opción; si llega igual (alguien llamó a la acción a mano), se
  // frena antes de guardar nada.
  const modo = await modoDeCobro(local)
  if (metodo_pago === 'mercadopago' && modo === 'sin_mercadopago') {
    return { error: 'Este local todavía no cobra con Mercado Pago. Elegí transferencia.' }
  }

  // El horario, con las reglas del local (la base controla además que no se pise).
  let disponibilidad: Disponibilidad
  try {
    disponibilidad = await getDisponibilidad(barbero_id, fecha, servicio_id)
  } catch {
    return { error: 'No pudimos revisar el horario. Probá de nuevo en un momento.' }
  }
  if (!disponibilidad.horarios.includes(hora)) {
    const motivo = disponibilidad.motivo
    if (motivo && motivo !== 'sin_lugar') return { error: MENSAJE_SIN_HORARIOS[motivo] }
    return { error: 'El horario que elegiste ya no está libre. Elegí otro de la lista.', horarioOcupado: true }
  }

  // Guardar. El token es el link del turno: en la base queda solo su huella.
  const token = nuevoToken()
  let servidor: ReturnType<typeof createServiceClient>
  try {
    servidor = createServiceClient()
  } catch {
    console.error('[reservas] Falta SUPABASE_SERVICE_ROLE_KEY: no se puede reservar.')
    return { error: 'No pudimos guardar la reserva en este momento. Escribile al local por WhatsApp.' }
  }
  const { data: guardado, error } = await servidor.rpc('reservar_turno', {
    p_local: local.id, p_barbero: barbero_id, p_servicio: servicio_id, p_fecha: fecha, p_hora: `${hora}:00`,
    p_metodo: metodo_pago, p_cliente: profile?.id ?? null,
    p_nombre: nombre, p_telefono: telefono, p_email: email, p_token: token,
  })
  if (error) {
    if (error.code === 'RT002') return { error: error.message, horarioOcupado: true }
    if (error.code === 'RT001') return { error: error.message, tope: true }
    if (error.code === 'P0001') return { error: error.message }
    console.error('[reservas] No se pudo guardar la reserva:', error.message)
    return { error: 'No pudimos guardar la reserva. Probá de nuevo en un momento.' }
  }
  const turno = guardado as { id: string; estado: 'confirmado' | 'pendiente'; sena_monto: number; cancelacion_horas: number }
  const link = linkDelTurno(local.slug, token)

  // Los nombres para el mail (datos públicos del local).
  const supabase = await createClient()
  const [{ data: barbero }, { data: servicio }] = await Promise.all([
    supabase.from('barberos').select('nombre, apellido').eq('id', barbero_id).eq('local_id', local.id).maybeSingle(),
    supabase.from('servicios').select('nombre').eq('id', servicio_id).eq('local_id', local.id).maybeSingle(),
  ])

  // El turno YA está guardado: si un mail falla, se registra y se sigue. Salen
  // los dos a la vez: la confirmación al cliente y el aviso al dueño.
  const [a, m, d] = fecha.split('-')
  const delTurno = {
    nombreCliente: nombre,
    emailCliente: email,
    nombreBarbero: barbero ? `${barbero.nombre} ${barbero.apellido}`.trim() : '',
    servicio: servicio?.nombre ?? '',
    fecha: `${d}/${m}/${a}`,
    hora,
  }
  const senaPendiente = turno.estado === 'pendiente'
    ? { monto: formatPrecio(turno.sena_monto), porTransferencia: metodo_pago !== 'mercadopago' }
    : undefined
  const [envio] = await Promise.all([
    sendConfirmacionTurno({
      ...datosDelLocal(local),
      ...delTurno,
      link,
      cancelacionHoras: turno.cancelacion_horas,
      ...(senaPendiente && { senaPendiente: { ...senaPendiente, alias: local.aliasPago || undefined } }),
    }),
    avisarAlDueno(servidor, local, { ...delTurno, whatsappCliente: whatsappInternacional(telefono), senaPendiente }),
  ])
  if (!envio.ok) console.error('[reservas] no se pudo enviar la confirmación:', envio.error)

  refrescarLocales()

  const base = {
    ok: true as const, turnoId: turno.id, link, estado: turno.estado, sena: turno.sena_monto, metodo: metodo_pago,
    alias: local.aliasPago, cancelacionHoras: turno.cancelacion_horas, mail: envio.ok,
  }
  if (metodo_pago !== 'mercadopago' || turno.sena_monto <= 0) return base
  // En una demo nunca se cobra: la pantalla explica cómo sería.
  if (modo === 'muestra') return { ...base, muestra: true }

  // La seña por Mercado Pago. La confirmación del pago NO pasa por acá: la
  // decide el aviso de Mercado Pago (api/mp/webhook), verificando el pago.
  try {
    const cuenta = await cuentaDelLocal(local.id)
    if (!cuenta) throw new Error('el local no tiene una cuenta de Mercado Pago vigente')
    const cobro = await crearPreferencia(cuenta.token, {
      items: [{
        id: turno.id,
        title: `Seña ${local.senaPorcentaje}% — ${servicio?.nombre ?? 'turno'} (${local.nombreCorto})`,
        quantity: 1,
        unit_price: turno.sena_monto,
        currency_id: 'ARS',
      }],
      payer: { email },
      external_reference: referenciaDe({ tipo: 'turno', id: turno.id }),
      // Vuelve a una página sin datos en la dirección: el link del turno nunca
      // viaja a Mercado Pago (la pantalla lo guarda en el navegador antes de salir).
      ...direccionesDelCobro(local, { ok: '/reserva-lista', error: '/reserva-lista' }),
    })
    await servidor.from('turnos').update({ mp_preference_id: cobro.id }).eq('id', turno.id).eq('local_id', local.id)
    return { ...base, urlCheckout: cobro.url }
  } catch (err) {
    console.error('[reservas] No se pudo armar el cobro de la seña:', err instanceof Error ? err.message : err)
    // El turno ya está guardado: la seña se puede pagar por transferencia.
    return { ...base, sinMercadoPago: true }
  }
}

/** Los turnos del cliente conectado en ESTE local. */
export async function getTurnosCliente(slug: string) {
  const local = await localDeAccion(slug)
  // Alcanza con quién es (se verifica sin ir a la base): no hace falta esperar
  // al perfil para pedir sus turnos.
  const usuario = await requireUser(rutaLocal(local.slug, '/turnos'))
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('turnos')
    .select(`
      id,
      fecha,
      hora,
      estado,
      no_vino,
      completado_at,
      cancelacion_horas,
      sena_estado,
      barberos ( nombre, apellido ),
      servicios ( nombre, duracion_minutos, precio ),
      resenas ( id )
    `)
    .eq('cliente_id', usuario.id)
    .eq('local_id', local.id)
    .order('fecha', { ascending: true })
    .order('hora', { ascending: true })

  if (error) throw new Error(error.message)
  return data
}

/**
 * El cliente con cuenta cancela un turno suyo (0021): solo si falta más que el
 * plazo del turno. Si había pagado la seña, se le devuelve.
 */
export async function cancelarTurno(turnoId: string, slug?: string): Promise<{ error?: string; fueraDePlazo?: boolean; devolucion?: string | null }> {
  await requireProfile()
  if (!esId(turnoId)) return { error: 'Turno no encontrado' }
  const supabase = await createClient()

  // La base revisa que sea suyo, que no haya pasado y el plazo.
  const { data, error } = await supabase.rpc('cancelar_turno_propio', { p_turno: turnoId })
  if (error) {
    if (error.code === 'RT003') return { error: error.message, fueraDePlazo: true }
    return { error: error.message }
  }
  const r = data as { turno: string; local: string; sena: SenaAlCancelar }

  // La seña y el mail: con el local de la página, solo si es el del turno.
  const local = slug ? await getLocal(slug) : null
  let devolucion: string | null = null
  if (local && local.id === r.local && r.sena !== 'ya_estaba') {
    devolucion = (await trasCancelar(local, turnoId, r.sena)).devolucion
  }

  refrescarLocales()
  return { devolucion }
}
