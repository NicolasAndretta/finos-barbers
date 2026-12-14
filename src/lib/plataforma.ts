/**
 * src/lib/plataforma.ts — SOLO SERVIDOR.
 *
 * El panel de la plataforma (Fase 6): donde el equipo (Nico, admin; Delfina,
 * comercial) crea las muestras, invita a los dueños y activa los locales.
 *
 * Quién es del equipo lo dice la tabla `equipo` (Fase 2), que se carga solo con
 * scripts/equipo.mjs. Acá se pregunta para decidir qué mostrar; lo que frena de
 * verdad son las funciones de la base (migración 0014), que lo revisan otra vez.
 */

import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { getProfile, getUser, rutaLogin } from '@/lib/auth'
import type { Profile } from '@/types'
import type { DuenoDelLocal, PagoDeLocal, ResumenLocal, RolEquipo, Solicitud } from '@/lib/plataforma-datos'

export * from '@/lib/plataforma-datos'

/** El rol en el equipo de quien está conectado, o null si no es del equipo. */
export const getRolEquipo = cache(async (): Promise<RolEquipo | null> => {
  const user = await getUser()
  if (!user) return null
  const supabase = await createClient()
  // La política "equipo: la ve cada uno" deja leer la fila propia.
  const { data } = await supabase.from('equipo').select('rol').eq('user_id', user.id).maybeSingle()
  return data?.rol === 'admin' || data?.rol === 'comercial' ? data.rol : null
})

/** Para las páginas de la plataforma: sin sesión, al login; sin ser del equipo, al inicio. */
export async function requireEquipo(volver = '/plataforma'): Promise<{ rol: RolEquipo; profile: Profile }> {
  const [profile, rol] = await Promise.all([getProfile(), getRolEquipo()])
  if (!profile) redirect(rutaLogin(volver))
  if (!rol) redirect('/')
  return { rol, profile }
}

type FilaResumen = {
  id: string; slug: string; nombre: string; estado: ResumenLocal['estado']; rubro: string
  creado_en: string; creado_por: string | null; activado_en: string | null
  servicios: number; profesionales: number; tramos_horario: number
  tiene_whatsapp: boolean; tiene_direccion: boolean
  duenos: number; duenos_detalle: DuenoDelLocal[] | null; mp_conectado: boolean; turnos_de_prueba: number | null
  muestra_hasta: string | null
  plan: ResumenLocal['plan']
  /** Desde la 0026. Antes de correrla no viene. */
  gratis_hasta?: string | null
  /** Desde la 0028. Antes de correrla no vienen. */
  origen?: ResumenLocal['origen']
  pausa_motivo?: ResumenLocal['pausaMotivo']
  pausado_en?: string | null
  pagado_hasta?: string | null
  ultimo_pago?: ResumenLocal['ultimoPago']
  whatsapp?: string | null
}

/** Todos los locales, con lo que le falta a cada uno. Para quien no es del equipo, vacío. */
export const getResumenLocales = cache(async (): Promise<ResumenLocal[]> => {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('resumen_de_locales')
  if (error) throw new Error(`No se pudo leer la lista de locales: ${error.message}`)
  return ((data ?? []) as FilaResumen[]).map((f) => ({
    id: f.id, slug: f.slug, nombre: f.nombre, estado: f.estado, rubro: f.rubro,
    creadoEn: f.creado_en, creadoPor: f.creado_por, activadoEn: f.activado_en,
    servicios: f.servicios, profesionales: f.profesionales, tramosHorario: f.tramos_horario,
    tieneWhatsapp: f.tiene_whatsapp, tieneDireccion: f.tiene_direccion,
    duenos: f.duenos, duenosDetalle: f.duenos_detalle, mpConectado: f.mp_conectado,
    turnosDePrueba: f.turnos_de_prueba, muestraHasta: f.muestra_hasta, plan: f.plan,
    gratisHasta: f.gratis_hasta ?? null,
    origen: f.origen ?? 'equipo', pausaMotivo: f.pausa_motivo ?? null, pausadoEn: f.pausado_en ?? null,
    pagadoHasta: f.pagado_hasta ?? null, ultimoPago: f.ultimo_pago ?? null, whatsapp: f.whatsapp || null,
  }))
})

type FilaPago = {
  id: string; monto: number; medio: string; meses: number; desde: string; hasta: string
  nota: string | null; registrado_por: string | null; creado: string
}

/** Los pagos del plan de un local (0028). Solo los ve el admin: para el resto, vacía. */
export async function getPagosDelLocal(localId: string): Promise<PagoDeLocal[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('pagos_del_local', { p_local: localId })
  if (error) throw new Error(`No se pudieron leer los pagos: ${error.message}`)
  return ((data ?? []) as FilaPago[]).map((f) => ({
    id: f.id, monto: f.monto, medio: f.medio, meses: f.meses, desde: f.desde, hasta: f.hasta,
    nota: f.nota, registradoPor: f.registrado_por, creado: f.creado,
  }))
}

type FilaSolicitud = {
  id: string; tipo: Solicitud['tipo']; codigo: string; nombre: string; mail: string; local_texto: string
  detalle: string | null; creada_at: string; vence_at: string
  respondida_at: string | null; respondida_por: string | null; nota: string | null
}

/**
 * Los pedidos de baja y de arrepentimiento (migración 0019): primero los que
 * faltan responder, el que vence antes arriba. Para quien no es del equipo, vacío.
 */
export const getSolicitudes = cache(async (): Promise<Solicitud[]> => {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('solicitudes_del_equipo')
  if (error) throw new Error(`No se pudieron leer los pedidos: ${error.message}`)
  return ((data ?? []) as FilaSolicitud[]).map((f) => ({
    id: f.id, tipo: f.tipo, codigo: f.codigo, nombre: f.nombre, mail: f.mail, local: f.local_texto,
    detalle: f.detalle, creadaAt: f.creada_at, venceAt: f.vence_at,
    respondidaAt: f.respondida_at, respondidaPor: f.respondida_por, nota: f.nota,
  }))
})
