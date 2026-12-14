/**
 * src/lib/alta.ts
 *
 * Lo que comparten las pantallas del alta sola (/empezar, 14/12/2026) y sus
 * acciones: los planes que se pueden elegir y qué decir de cada estado de la
 * dirección web. No habla con la base: lo usan también los formularios del
 * navegador.
 */

import type { PlanDelLocal } from '@/lib/local-datos'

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
