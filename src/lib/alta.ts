/**
 * src/lib/alta.ts
 *
 * Lo que comparten las pantallas del alta sola (/empezar, 14/12/2026) y sus
 * acciones: los planes que se pueden elegir y qué decir de cada estado de la
 * dirección web. No habla con la base: lo usan también los formularios del
 * navegador.
 */

import { esSlug, type PlanDelLocal } from '@/lib/local-datos'

export type CodigoPlan = PlanDelLocal['codigo']

/** Los cuatro planes, de menor a mayor (los mismos de la tabla `planes`). */
export const PLANES_DE_ALTA: CodigoPlan[] = ['individual', 'basico', 'pro', 'premium']

/** El que queda elegido si no llegó ninguno desde las tarjetas de planes. */
export const PLAN_POR_DEFECTO: CodigoPlan = 'basico'

export function esPlanDeAlta(valor: unknown): valor is CodigoPlan {
  return typeof valor === 'string' && (PLANES_DE_ALTA as string[]).includes(valor)
}

/** Lo que dice la base de una dirección web (revisar_direccion, migración 0028). */
export type EstadoDireccion = 'libre' | 'ocupada' | 'reservada' | 'parecida' | 'formato'

export const TEXTO_DIRECCION: Record<EstadoDireccion, string> = {
  libre: 'Está libre.',
  ocupada: 'Ya es de otro local.',
  reservada: 'Está reservada para la plataforma.',
  parecida: 'Se confunde con la de Retoque.',
  formato: 'Va en minúsculas, números y guiones (entre 2 y 40).',
}

/** Los días de prueba gratis (los pone la base: alta_de_local y activar_local). */
export const DIAS_GRATIS = 30

/** Un plan para elegir en el alta (lo arma el servidor con la tabla `planes`). */
export type PlanParaElegir = { codigo: string; nombre: string; precio: number; profesionales: string }

// ─── El borrador del local (26/12/2026) ──────────────────────────────────────
//
// Desde el 26/12 el alta arranca por el local: el dueño ve cómo queda su página ANTES de
// crear la cuenta, y recién después la crea para guardarla y publicarla. Hasta que hay
// cuenta no se guarda nada en la base: lo que escribió viaja en la cuenta (user_metadata,
// como el plan y el rubro) y, en el mismo navegador, en sessionStorage. Las dos cosas son
// solo para no volver a escribirlo: crearMiLocal y la base revisan todo otra vez.

/** Lo que se cargó del local antes de tener cuenta. */
export type BorradorDelLocal = { nombre: string; slug: string; direccion: string; ciudad: string; whatsapp: string }

export const BORRADOR_VACIO: BorradorDelLocal = { nombre: '', slug: '', direccion: '', ciudad: '', whatsapp: '' }

/** Los mismos topes de largo que usa crearMiLocal. */
const LARGOS: Record<keyof BorradorDelLocal, number> = { nombre: 80, slug: 40, direccion: 120, ciudad: 80, whatsapp: 30 }

/**
 * Toma lo que venga (la cuenta, el navegador, un formulario) y deja solo textos, con su
 * largo. No valida: lo que no sirva se vuelve a pedir en el paso del local.
 */
export function leerBorrador(valor: unknown): BorradorDelLocal {
  const o = (valor && typeof valor === 'object' ? valor : {}) as Record<string, unknown>
  const t = (campo: keyof BorradorDelLocal) => (typeof o[campo] === 'string' ? (o[campo] as string).trim().slice(0, LARGOS[campo]) : '')
  return { nombre: t('nombre'), slug: t('slug').toLowerCase(), direccion: t('direccion'), ciudad: t('ciudad'), whatsapp: t('whatsapp') }
}

/** ¿Está todo lo que pide el alta? (Para mostrar "publicala con un toque" en vez del formulario.) */
export function borradorCompleto(b: BorradorDelLocal): boolean {
  return b.nombre.length >= 2 && esSlug(b.slug) && b.direccion.length >= 3 && b.ciudad.length >= 2 && b.whatsapp.replace(/\D/g, '').length >= 10
}

/** Dónde lo guarda el navegador mientras se hace el alta (sessionStorage: se borra al cerrar la pestaña). */
export const CLAVE_BORRADOR = 'retoque-alta-borrador'
/** Pasado este tiempo, lo guardado en el navegador ya no se usa. */
export const VIDA_DEL_BORRADOR_MS = 3 * 60 * 60 * 1000
