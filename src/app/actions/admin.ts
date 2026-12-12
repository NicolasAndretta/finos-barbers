'use server'

import { createClient } from '@/lib/supabase'
import { exigirPermiso, requireProfile } from '@/lib/auth'
import { sendConfirmacionTurno, datosDelLocal } from '@/lib/resend'
import { getLocal, localDeAccion } from '@/lib/local'
import { refrescarLocales } from '@/lib/refrescar'
import { ahoraEnZona, diaDeLaSemana, sumarDias } from '@/lib/horarios'
import { clienteDelTurno, cuandoEsElTurno, mensajeRecordatorio, whatsappDe } from '@/lib/turnos-datos'
import { formatPrecio } from '@/lib/format'
import { devolverSena } from '@/lib/cobros'
import { createHash } from 'node:crypto'
import { linkDelTurno, nuevoToken, trasCancelar, type SenaAlCancelar } from '@/lib/turnos-servidor'
import { todasLasFilas } from '@/lib/paginar'

const esId = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

// Panel de administración de UN local. Las que listan o crean reciben el
// nombre corto del local (el de la dirección) y revisan el permiso ahí. Las
// que trabajan sobre un turno o un servicio por id no lo necesitan: la base
// solo deja tocar filas de un local donde tenés permiso (Fase 2), y si no tocó
// ninguna fila se avisa, en vez de decir "listo".

function formatHora(horaSql: string) {
  return horaSql.slice(0, 5)
}

// La lista del panel nunca pide "todo": la API de la base corta cualquier pedido en
// 1000 filas (max_rows) y un local con 50 turnos por día llega a eso en tres semanas.
// Cuando pasaba, la lista mostraba los 1000 más viejos y los de hoy no aparecían.
// Ahora cada vista pide un tramo de fechas y, como mucho, TOPE_LISTA turnos.
const TOPE_LISTA = 500
// "Recientes y próximos" arranca 14 días atrás: alcanza para marcar quién vino.
const DIAS_RECIENTES = 14

export type FiltroFechaTurnos = 'hoy' | 'semana' | 'todos'

export async function adminGetTurnos(slug: string, filters?: {
  estado?: string
  fechaFiltro?: FiltroFechaTurnos
  /** Solo con "todos": desde qué fecha (AAAA-MM-DD). Sin esto, 14 días atrás. */
  desde?: string
}) {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'operaPrivado')
  const supabase = await createClient()

  // Las fechas, en la zona del local: con la del servidor (UTC), después de las 21
  // de Argentina "hoy" ya era mañana.
  const hoy = ahoraEnZona(local.zonaHoraria).fecha
  let desde: string
  let hasta: string | null = null
  if (filters?.fechaFiltro === 'hoy') {
    desde = hoy
    hasta = hoy
  } else if (filters?.fechaFiltro === 'semana') {
    const dia = diaDeLaSemana(hoy)
    desde = sumarDias(hoy, -(dia === 0 ? 6 : dia - 1))
    hasta = sumarDias(desde, 6)
  } else {
    desde = filters?.desde && /^\d{4}-\d{2}-\d{2}$/.test(filters.desde) ? filters.desde : sumarDias(hoy, -DIAS_RECIENTES)
  }

  let query = supabase
    .from('turnos')
    .select(`
      id,
      fecha,
      hora,
      estado,
      created_at,
      metodo_pago,
      sena_monto,
      sena_estado,
      no_vino,
      completado_at,
      cobrado_at,
      cancelado_por,
      cancelacion_horas,
      devolucion_detalle,
      mp_payment_id,
      recordatorio_mail_at,
      asistencia_confirmada_at,
      cliente_id,
      cliente_nombre,
      cliente_telefono,
      cliente_email,
      profiles ( nombre, apellido, email ),
      barberos ( nombre, apellido ),
      servicios ( nombre, duracion_minutos, precio )
    `)
    .eq('local_id', local.id)
    .gte('fecha', desde)

  if (hasta) query = query.lte('fecha', hasta)
  if (filters?.estado && filters.estado !== 'todos') {
    query = query.eq('estado', filters.estado)
  }

  // Uno más que el tope, para saber si quedaron turnos afuera.
  query = query.order('fecha', { ascending: true }).order('hora', { ascending: true }).limit(TOPE_LISTA + 1)

  const { data, error } = await query

  if (error) throw new Error(error.message)

  const filas = data ?? []
  return {
    turnos: filas.slice(0, TOPE_LISTA).map((t) => ({
      ...t,
      profiles: Array.isArray(t.profiles) ? t.profiles[0] ?? null : t.profiles,
      barberos: Array.isArray(t.barberos) ? t.barberos[0] ?? null : t.barberos,
      servicios: Array.isArray(t.servicios) ? t.servicios[0] ?? null : t.servicios,
    })),
    /** Desde qué fecha vino la lista (en "todos", para ofrecer ver los anteriores). */
    desde,
    /** Había más turnos de los que entran: la lista se cortó en `tope`. */
    cortada: filas.length > TOPE_LISTA,
    tope: TOPE_LISTA,
  }
}

/**
 * El local para el mail de un turno que se toca por id: el de la página (slug),
 * solo si de verdad es el del turno. Si no coincide, no sale mail (nunca con el
 * nombre de otro local).
 */
async function localDelTurno(slug: string | undefined, localId: string) {
  const local = slug ? await getLocal(slug) : null
  return local && local.id === localId ? local : null
}

/**
 * Confirmar a mano un turno pendiente (el que espera la seña). Desde la 0021 no
 * anota nada en la caja: la caja guarda plata que entró (la seña, cuando se
 * confirma que se pagó; el saldo, con "Cobrado").
 */
export async function adminConfirmarTurno(turnoId: string, slug?: string) {
  await requireProfile()
  const supabase = await createClient()

  const { data: turno, error: getErr } = await supabase
    .from('turnos')
    .select(`
      id, local_id, fecha, hora, estado, cancelacion_horas,
      cliente_id, cliente_nombre, cliente_email,
      profiles ( nombre, apellido, email ),
      barberos ( nombre, apellido ),
      servicios ( nombre, precio )
    `)
    .eq('id', turnoId)
    .single()

  if (getErr || !turno) return { error: 'Turno no encontrado' }
  if (turno.estado !== 'pendiente') return { error: 'Solo se pueden confirmar turnos pendientes' }

  const { data: confirmados, error: updErr } = await supabase
    .from('turnos')
    .update({ estado: 'confirmado' })
    .eq('id', turnoId)
    .select('id')

  if (updErr) return { error: updErr.message }
  if (!confirmados?.length) return { error: 'No tenés permiso para confirmar este turno.' }

  const [year, month, day] = turno.fecha.split('-')
  const fechaLegible = `${day}/${month}/${year}`
  const cliente = clienteDelTurno(turno)
  const barbero = (Array.isArray(turno.barberos) ? turno.barberos[0] : turno.barberos) as { nombre: string; apellido: string }
  const servicio = (Array.isArray(turno.servicios) ? turno.servicios[0] : turno.servicios) as { nombre: string; precio: number }

  const localDelMail = await localDelTurno(slug, turno.local_id)
  if (localDelMail) await sendConfirmacionTurno({
    ...datosDelLocal(localDelMail),
    nombreCliente: cliente.nombre,
    emailCliente: cliente.email,
    nombreBarbero: `${barbero.nombre} ${barbero.apellido}`,
    servicio: servicio.nombre,
    fecha: fechaLegible,
    hora: formatHora(turno.hora),
    cancelacionHoras: turno.cancelacion_horas ?? 2,
  })

  refrescarLocales()
  return { success: true }
}

/**
 * Marca la seña de un turno como pagada (transferencia/efectivo confirmados a
 * mano por el local). Confirma el turno si estaba pendiente y la seña entra a
 * la caja. Idempotente.
 */
export async function adminConfirmarSena(turnoId: string) {
  await requireProfile()
  if (!esId(turnoId)) return { error: 'Turno no encontrado' }
  const supabase = await createClient()
  // confirmar_sena_manual (0021): revisa el permiso, confirma el turno y anota
  // la seña en la caja, todo junto.
  const { error } = await supabase.rpc('confirmar_sena_manual', { p_turno: turnoId })
  if (error) return { error: error.message }
  refrescarLocales()
  return { success: true }
}

export type MotivoCancelacion = 'local' | 'cliente_fuera_de_plazo'

/**
 * El local cancela un turno (0021):
 *   local                   lo cancela el local: si la seña estaba pagada, se devuelve siempre;
 *   cliente_fuera_de_plazo  lo pidió el cliente cuando ya no podía cancelar solo:
 *                           el local elige si devuelve la seña (`devolver`).
 * Después: la devolución por Mercado Pago (si corresponde) y el mail al cliente.
 */
export async function adminCancelarTurno(turnoId: string, slug: string, motivo: MotivoCancelacion = 'local', devolver = true) {
  await requireProfile()
  if (!esId(turnoId)) return { error: 'Turno no encontrado' }
  if (motivo !== 'local' && motivo !== 'cliente_fuera_de_plazo') return { error: 'Decí quién cancela el turno.' }
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('cancelar_turno_local', { p_turno: turnoId, p_motivo: motivo, p_devolver: devolver })
  if (error) return { error: error.message }
  const r = data as { turno: string; local: string; sena: SenaAlCancelar }
  if (r.sena === 'ya_estaba') return { error: 'El turno ya está cancelado' }

  const local = await localDelTurno(slug, r.local)
  const despues = local ? await trasCancelar(local, turnoId, r.sena) : null

  refrescarLocales()
  return { success: true, sena: r.sena, devolucion: despues?.devolucion ?? null }
}

/** Las señas que el local debe devolver (0021): las que quedaron "a devolver". */
export async function adminGetSenasPorDevolver(slug: string) {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'operaPrivado')
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('turnos')
    .select(`
      id, fecha, hora, sena_monto, metodo_pago, mp_payment_id, devolucion_pedida_at, devolucion_detalle,
      cliente_id, cliente_nombre, cliente_telefono, cliente_email,
      profiles ( nombre, apellido, email ),
      servicios ( nombre )
    `)
    .eq('local_id', local.id)
    .eq('sena_estado', 'a_devolver')
    .order('devolucion_pedida_at', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []).map((t) => ({
    id: t.id as string,
    fecha: t.fecha as string,
    hora: String(t.hora).slice(0, 5),
    monto: Number(t.sena_monto ?? 0),
    porMercadoPago: Boolean(t.mp_payment_id),
    detalle: (t.devolucion_detalle as string | null) ?? '',
    servicio: (Array.isArray(t.servicios) ? t.servicios[0] : t.servicios)?.nombre ?? '',
    cliente: clienteDelTurno(t),
  }))
}

/** Volver a pedirle a Mercado Pago la devolución de una seña que no salió. */
export async function adminReintentarDevolucion(turnoId: string, slug: string) {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'operaPrivado')
  if (!esId(turnoId)) return { error: 'Turno no encontrado' }
  // Con la sesión: que el turno sea de este local y lo pueda ver quien pide.
  const supabase = await createClient()
  const { data: turno } = await supabase.from('turnos').select('id').eq('id', turnoId).eq('local_id', local.id).maybeSingle()
  if (!turno) return { error: 'Turno no encontrado' }
  const resultado = await devolverSena(local.id, turnoId)
  refrescarLocales()
  return { success: true, resultado }
}

/** El local anota que devolvió la seña él mismo (transferencia o efectivo). Sale de la caja. */
export async function adminMarcarSenaDevuelta(turnoId: string) {
  await requireProfile()
  if (!esId(turnoId)) return { error: 'Turno no encontrado' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('marcar_sena_devuelta', { p_turno: turnoId })
  if (error) return { error: error.message }
  refrescarLocales()
  return { success: true }
}

/**
 * "Cobrado" (0021): el local cobró lo que faltaba (el precio menos la seña
 * pagada) y entra a la caja. `cobrado = false` lo deshace.
 */
export async function adminCobrarSaldo(turnoId: string, cobrado: boolean) {
  await requireProfile()
  if (!esId(turnoId)) return { error: 'Turno no encontrado' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('cobrar_saldo_turno', { p_turno: turnoId, p_cobrado: cobrado })
  if (error) return { error: error.message }
  refrescarLocales()
  return { success: true }
}

export async function adminGetServicios(slug: string) {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'editaCatalogo')
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('servicios')
    .select('*')
    .eq('local_id', local.id)
    .order('nombre')

  if (error) throw new Error(error.message)
  return data
}

export async function adminCrearServicio(formData: FormData) {
  const local = await localDeAccion(formData.get('local'))
  await exigirPermiso(local, 'editaCatalogo')

  const nombre = formData.get('nombre') as string
  const descripcion = formData.get('descripcion') as string
  const precio = formData.get('precio') as string
  const duracion_minutos = formData.get('duracion_minutos') as string

  if (!nombre || !descripcion || !precio || !duracion_minutos) {
    return { error: 'Faltan datos para crear el servicio' }
  }

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('servicios')
    .insert({
      local_id: local.id,
      nombre,
      descripcion,
      precio: parseFloat(precio),
      duracion_minutos: parseInt(duracion_minutos),
      activo: true
    })
    .select()
    .single()

  if (error) return { error: error.message }

  refrescarLocales()
  return { success: true, servicio: data }
}

export async function adminActualizarServicio(formData: FormData) {
  await requireProfile()

  const id = formData.get('id') as string
  const nombre = formData.get('nombre') as string
  const descripcion = formData.get('descripcion') as string
  const precio = formData.get('precio') as string
  const duracion_minutos = formData.get('duracion_minutos') as string

  if (!id || !nombre || !descripcion || !precio || !duracion_minutos) {
    return { error: 'Faltan datos para actualizar el servicio' }
  }

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('servicios')
    .update({
      nombre,
      descripcion,
      precio: parseFloat(precio),
      duracion_minutos: parseInt(duracion_minutos)
    })
    .eq('id', id)
    .select()

  if (error) return { error: error.message }
  if (!data?.length) return { error: 'No se encontró el servicio o no tenés permiso para cambiarlo.' }

  refrescarLocales()
  return { success: true, servicio: data[0] }
}

export async function adminToggleServicio(servicioId: string) {
  await requireProfile()
  const supabase = await createClient()

  const { data: servicio, error: getErr } = await supabase
    .from('servicios')
    .select('activo')
    .eq('id', servicioId)
    .single()

  if (getErr || !servicio) return { error: 'Servicio no encontrado' }

  const { data: cambiados, error: updErr } = await supabase
    .from('servicios')
    .update({ activo: !servicio.activo })
    .eq('id', servicioId)
    .select('id')

  if (updErr) return { error: updErr.message }
  if (!cambiados?.length) return { error: 'No tenés permiso para cambiar este servicio.' }

  refrescarLocales()
  return { success: true, activo: !servicio.activo }
}

export async function adminGetCalendario(slug: string, fechaInicio: string, fechaFin: string) {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'operaPrivado')
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('turnos')
    .select(`
      id,
      fecha,
      hora,
      estado,
      barbero_id,
      cliente_nombre,
      cliente_telefono,
      cliente_email,
      profiles ( nombre, apellido, email ),
      barberos ( id, nombre, apellido ),
      servicios ( nombre, duracion_minutos, precio )
    `)
    .eq('local_id', local.id)
    .gte('fecha', fechaInicio)
    .lte('fecha', fechaFin)
    .neq('estado', 'cancelado')
    .order('fecha', { ascending: true })
    .order('hora', { ascending: true })

  if (error) throw new Error(error.message)

  return data?.map((t) => ({
    ...t,
    profiles: Array.isArray(t.profiles) ? t.profiles[0] ?? null : t.profiles,
    barberos: Array.isArray(t.barberos) ? t.barberos[0] ?? null : t.barberos,
    servicios: Array.isArray(t.servicios) ? t.servicios[0] ?? null : t.servicios,
  })) ?? []
}

/**
 * Los clientes de ESTE local: quienes reservaron o compraron ahí (membresía
 * "cliente", Fase 2). Antes eran todos los perfiles "client" de la plataforma.
 */
export async function adminGetClientes(slug: string) {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'operaPrivado')
  const supabase = await createClient()

  // Todos, de a tramos: pasados los 1000 clientes, la base cortaba la lista sin avisar.
  const data = await todasLasFilas((desde, hasta) => supabase
    .from('membresias')
    .select('id, profiles ( id, nombre, apellido, email )')
    .eq('local_id', local.id)
    .eq('rol', 'cliente')
    .order('id')
    .range(desde, hasta))

  return data
    .map((m) => (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as { id: string; nombre: string; apellido: string; email: string } | null)
    .filter((p): p is { id: string; nombre: string; apellido: string; email: string } => !!p)
    .sort((a, b) => (a.apellido || '').localeCompare(b.apellido || ''))
}

export async function adminCrearTurno(formData: FormData) {
  const local = await localDeAccion(formData.get('local'))
  await exigirPermiso(local, 'operaPrivado')

  const cliente_id = (formData.get('cliente_id') as string | null) || ''
  const barbero_id = formData.get('barbero_id') as string
  const servicio_id = formData.get('servicio_id') as string
  const fecha = formData.get('fecha') as string
  const hora = formData.get('hora') as string

  if (!barbero_id || !servicio_id || !fecha || !hora) {
    return { error: 'Faltan datos para crear el turno' }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}$/.test(hora)) return { error: 'Revisá la fecha y la hora.' }

  // Sin cuenta (0024): quien pidió el turno por WhatsApp o en el mostrador. Alcanza con
  // nombre y WhatsApp; el mail, si lo dejó, para mandarle la confirmación.
  let sinCuenta: { nombre: string; telefono: string; email: string | null } | null = null
  if (!cliente_id) {
    const nombre = String(formData.get('cliente_nombre') ?? '').replace(/\s+/g, ' ').trim()
    const telefono = String(formData.get('cliente_telefono') ?? '').replace(/\D/g, '')
    const email = String(formData.get('cliente_email') ?? '').trim().toLowerCase()
    if (nombre.length < 2 || nombre.length > 80) return { error: 'Poné el nombre de quien pidió el turno.' }
    if (telefono.length < 8 || telefono.length > 15) return { error: 'Revisá el WhatsApp: con código de área, solo números.' }
    if (email && (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { error: 'Revisá el mail: no parece una dirección válida.' }
    sinCuenta = { nombre, telefono, email: email || null }
  } else if (!esId(cliente_id)) {
    return { error: 'Ese cliente no existe.' }
  }

  const supabase = await createClient()

  const [{ data: cliente }, { data: barbero }, { data: servicio }] = await Promise.all([
    cliente_id
      ? supabase.from('profiles').select('nombre, apellido, email').eq('id', cliente_id).single()
      : Promise.resolve({ data: null }),
    supabase.from('barberos').select('nombre, apellido').eq('id', barbero_id).eq('local_id', local.id).single(),
    supabase.from('servicios').select('nombre, precio').eq('id', servicio_id).eq('local_id', local.id).single(),
  ])
  if (!barbero || !servicio) return { error: 'Ese servicio o ese profesional no son de este local.' }
  if (cliente_id && !cliente) return { error: 'Ese cliente no existe.' }

  // El link propio del turno (como en las reservas sin cuenta, 0020): en la base queda su
  // huella. Es lo que el local le manda por WhatsApp para que vea o cancele el turno.
  const token = sinCuenta ? nuevoToken() : null

  const { data, error } = await supabase
    .from('turnos')
    .insert({
      local_id: local.id,
      cliente_id: cliente_id || null,
      barbero_id,
      servicio_id,
      fecha,
      hora: `${hora}:00`,
      estado: 'confirmado',
      // Los datos del cliente quedan en el turno, como en los que se reservan solos (0020).
      cliente_nombre: sinCuenta?.nombre ?? (cliente ? [cliente.nombre, cliente.apellido].filter(Boolean).join(' ') || null : null),
      cliente_telefono: sinCuenta?.telefono ?? null,
      cliente_email: sinCuenta ? sinCuenta.email : cliente?.email ?? null,
      link_huella: token ? createHash('sha256').update(token).digest('hex') : null,
      cancelacion_horas: local.cancelacionHoras,
    })
    .select()
    .single()

  if (error) {
    if (error.message.includes('turnos_no_overlap_idx')) {
      return { error: 'El horario seleccionado ya no está disponible. Elegí otro.' }
    }
    if (error.message.includes('turnos_cliente_identificado')) {
      // La base todavía pide el mail: falta la migración 0024.
      console.error('[admin] Turno sin cuenta rechazado por la base: falta la migración 0024.')
      return { error: 'Por ahora, para un turno sin cuenta hace falta también el mail.' }
    }
    return { error: error.message }
  }

  const link = token ? linkDelTurno(local.slug, token) : null
  const emailCliente = sinCuenta ? sinCuenta.email : cliente?.email ?? null
  if (emailCliente) {
    const [year, month, day] = fecha.split('-')
    await sendConfirmacionTurno({
      ...datosDelLocal(local),
      nombreCliente: sinCuenta?.nombre ?? `${cliente?.nombre ?? ''} ${cliente?.apellido ?? ''}`.trim(),
      emailCliente,
      nombreBarbero: `${barbero.nombre} ${barbero.apellido}`,
      servicio: servicio.nombre,
      fecha: `${day}/${month}/${year}`,
      hora,
      cancelacionHoras: local.cancelacionHoras,
      ...(link ? { link } : {}),
    })
  }

  // Sin caja (0021): el turno no es plata cobrada. Entra con "Cobrado".
  refrescarLocales()
  return { success: true, turnoId: data.id, link, mail: Boolean(emailCliente) }
}

export async function adminGetStats(slug: string) {
  const local = await localDeAccion(slug)
  const supabase = await createClient()

  // "Hoy" en la zona del local, no en la del servidor: en Argentina, después de
  // las 21 la fecha del servidor (UTC) ya es la de mañana.
  const hoy = ahoraEnZona(local.zonaHoraria).fecha

  // Las tres cuentas a la vez, y a la vez que el permiso: si no lo tiene,
  // exigirPermiso corta y no se devuelve nada (y la base, igual, no le
  // mostraría lo que no es suyo).
  const [
    ,
    { count: turnosHoy, error: turnosError },
    { count: serviciosActivos, error: serviciosError },
    // Clientes del local (membresía "cliente"). La comercial, en un local
    // activo, ve 0: los clientes de un local en producción no son suyos.
    { count: totalClientes, error: clientesError },
  ] = await Promise.all([
    exigirPermiso(local, 'editaCatalogo'),
    supabase
      .from('turnos')
      .select('*', { count: 'exact', head: true })
      .eq('local_id', local.id)
      .eq('fecha', hoy)
      .in('estado', ['pendiente', 'confirmado']),
    supabase
      .from('servicios')
      .select('*', { count: 'exact', head: true })
      .eq('local_id', local.id)
      .eq('activo', true),
    supabase
      .from('membresias')
      .select('*', { count: 'exact', head: true })
      .eq('local_id', local.id)
      .eq('rol', 'cliente'),
  ])

  if (turnosError || serviciosError || clientesError) {
    throw new Error('Error al obtener estadísticas')
  }

  return {
    turnosHoy: turnosHoy || 0,
    serviciosActivos: serviciosActivos || 0,
    totalClientes: totalClientes || 0,
  }
}
export type Asistencia = 'vino' | 'no_vino' | 'ninguna'

/**
 * "Vino" y "No vino" (0021): los marca quien opera el local, en turnos que ya
 * empezaron y no se cancelaron. "Vino" habilita la reseña (14 días) y no anota
 * plata en la caja. Uno o varios turnos (los que el local seleccionó); los que
 * no cumplen se saltean. Devuelve cuántos se marcaron.
 */
export async function adminMarcarAsistencia(turnoIds: string[], marca: Asistencia, slug: string) {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'operaPrivado')
  const ids = [...new Set(turnoIds)].filter(esId)
  if (!ids.length) return { error: 'Elegí al menos un turno.' }
  if (!['vino', 'no_vino', 'ninguna'].includes(marca)) return { error: 'Esa marca no existe.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('marcar_asistencia', { p_turnos: ids, p_marca: marca })
  if (error) return { error: error.message }
  refrescarLocales()
  return { success: true, marcados: Number(data ?? 0) }
}

// ─── Recordatorios por WhatsApp (0025) ───────────────────────────────────────

export type TurnoParaRecordar = {
  id: string
  hora: string
  cliente: string
  servicio: string
  profesional: string
  /** Falta la seña: el mensaje lo dice. */
  faltaLaSena: boolean
  /** El link de WhatsApp al cliente con el mensaje escrito. Vacío si no dejó WhatsApp. */
  whatsapp: string
  recordado: boolean
  /** Ya le llegó el recordatorio por mail (0027). */
  porMail: boolean
  /** Tocó "Sí, voy" en el mail (0027): no hace falta escribirle. */
  confirmo: boolean
}

/**
 * Los turnos para recordar: los del próximo día con turnos, de mañana en
 * adelante y hasta 7 días (un sábado, los del lunes). Sin los cancelados.
 * Cada uno con su WhatsApp y el mensaje ya escrito: lo manda el local, desde
 * su celu.
 */
export async function adminRecordatorios(slug: string): Promise<{ fecha: string | null; cuando: string; turnos: TurnoParaRecordar[] }> {
  const local = await localDeAccion(slug)
  await exigirPermiso(local, 'operaPrivado')
  const supabase = await createClient()
  const hoy = ahoraEnZona(local.zonaHoraria).fecha

  const { data: proximo, error: errorDia } = await supabase
    .from('turnos')
    .select('fecha')
    .eq('local_id', local.id)
    .in('estado', ['pendiente', 'confirmado'])
    .gt('fecha', hoy)
    .lte('fecha', sumarDias(hoy, 7))
    .order('fecha')
    .limit(1)
    .maybeSingle()
  if (errorDia) throw new Error(`No se pudieron leer los turnos: ${errorDia.message}`)
  if (!proximo) return { fecha: null, cuando: '', turnos: [] }

  // Un día de un local: unos pocos cientos como mucho (el tope es por las dudas).
  const { data, error } = await supabase
    .from('turnos')
    .select('id, hora, estado, sena_estado, sena_monto, recordado_at, recordatorio_mail_at, asistencia_confirmada_at, cliente_id, cliente_nombre, cliente_telefono, cliente_email, profiles ( nombre, apellido, email ), barberos ( nombre ), servicios ( nombre )')
    .eq('local_id', local.id)
    .eq('fecha', proximo.fecha)
    .in('estado', ['pendiente', 'confirmado'])
    .order('hora')
    .limit(500)
  if (error) throw new Error(`No se pudieron leer los turnos: ${error.message}`)

  const cuando = cuandoEsElTurno(proximo.fecha, hoy)
  const uno = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined)
  const turnos = (data ?? []).map((t) => {
    const cliente = clienteDelTurno(t)
    const servicio = uno(t.servicios)?.nombre ?? 'tu turno'
    const profesional = uno(t.barberos)?.nombre ?? ''
    const hora = formatHora(t.hora)
    const faltaLaSena = t.estado === 'pendiente' && t.sena_estado === 'pendiente' && Number(t.sena_monto ?? 0) > 0
    const mensaje = mensajeRecordatorio({
      cliente: cliente.nombre, local: local.nombreCorto, cuando, hora, servicio, profesional,
      ...(faltaLaSena && { senaPendiente: formatPrecio(Number(t.sena_monto)) }),
    })
    return {
      id: t.id, hora, cliente: cliente.nombre, servicio, profesional, faltaLaSena,
      whatsapp: whatsappDe(cliente.telefono, mensaje),
      recordado: Boolean(t.recordado_at),
      porMail: Boolean(t.recordatorio_mail_at),
      confirmo: Boolean(t.asistencia_confirmada_at),
    }
  })
  return { fecha: proximo.fecha, cuando, turnos }
}

/** Anota que se le recordó el turno (o lo deshace). La base revisa el permiso (0025). */
export async function adminMarcarRecordado(turnoId: string, recordado: boolean) {
  await requireProfile()
  if (!esId(turnoId)) return { error: 'Turno no encontrado' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('marcar_recordado', { p_turno: turnoId, p_recordado: recordado })
  if (error) return { error: error.message }
  return { success: true }
}
