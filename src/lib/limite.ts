/**
 * src/lib/limite.ts — SOLO SERVIDOR.
 *
 * Un tope de intentos por conexión (dirección IP), en memoria. Es la primera
 * barrera de lo que cualquiera puede mandar sin cuenta: reservar un turno y los
 * pedidos de baja y de arrepentimiento. La barrera fuerte está en la base (un
 * máximo por mail o por WhatsApp); esta frena a un robot antes de llegar ahí.
 *
 * En memoria alcanza: el sitio corre en un solo proceso (`next start` en
 * Hostinger). Si algún día corre en varios, cada uno lleva su cuenta y el
 * límite real se multiplica, pero sigue frenando a un robot.
 *
 * Es el mismo criterio que ya se usa en otro proyecto en producción, con la
 * lección que dejó: detrás del proxy de Hostinger, la primera entrada de
 * x-forwarded-for la puede inventar quien pide (ver `ipDe`).
 */

import 'server-only'
import { headers } from 'next/headers'

const intentos = new Map<string, number[]>()
let llamadas = 0

/**
 * true si todavía puede; false si ya hizo `max` intentos en los últimos
 * `ventanaMs`. Cada llamada que devuelve true cuenta como un intento.
 */
export function permitir(clave: string, max: number, ventanaMs: number): boolean {
  const ahora = Date.now()
  const desde = ahora - ventanaMs
  const previos = (intentos.get(clave) ?? []).filter((t) => t > desde)

  // Cada tanto se limpian las claves que ya no aparecen, para que el mapa no crezca solo.
  if (++llamadas % 500 === 0) {
    for (const [k, v] of intentos) {
      if (v.every((t) => t <= desde)) intentos.delete(k)
    }
  }

  if (previos.length >= max) {
    intentos.set(clave, previos)
    return false
  }
  previos.push(ahora)
  intentos.set(clave, previos)
  return true
}

type Encabezados = { get(nombre: string): string | null }

function entradasXFF(h: Encabezados): string[] {
  return (h.get('x-forwarded-for') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Cuántas entradas agrega el proxy de Hostinger al final de x-forwarded-for. */
function saltosDelProxy(): number {
  const n = Number(process.env.IP_SALTOS_PROXY ?? '')
  return Number.isInteger(n) && n > 0 ? n : 0
}

/** Cuando no se sabe de dónde viene el pedido (por ejemplo, en la PC, sin proxy). */
export const IP_DESCONOCIDA = 'desconocida'

/**
 * La IP de quien pide. Detrás del proxy de Hostinger llega en x-forwarded-for.
 *
 * ⚠️ El PRIMER valor lo puede inventar quien pide: si manda su propio
 * x-forwarded-for, el proxy agrega la IP real al final y deja lo inventado
 * adelante. Con eso, un robot cambia de "IP" en cada pedido y se saltea el
 * tope.
 *
 * Lo correcto es contar desde la DERECHA las entradas que agrega el proxy
 * (IP_SALTOS_PROXY): esas no las controla quien pide. Mientras la variable no
 * esté cargada se usa la primera, que es lo menos malo: tomar una equivocada
 * desde la derecha metería a todos los clientes en el mismo cupo. El número
 * sale de /plataforma/diag-ip.
 */
export function ipDe(h: Encabezados): string {
  const lista = entradasXFF(h)
  if (lista.length) {
    const saltos = saltosDelProxy()
    return saltos ? lista[Math.max(0, lista.length - saltos)] : lista[0]
  }
  return h.get('x-real-ip') ?? IP_DESCONOCIDA
}

/**
 * Para una acción del servidor: ¿esta conexión todavía puede hacer `que`?
 *
 * Si no se sabe la IP, deja pasar: sin ese dato todos caerían en el mismo cupo
 * y un solo cliente trabaría a los demás. Los topes de la base siguen valiendo.
 */
export async function permitirPorConexion(que: string, max: number, ventanaMs: number): Promise<boolean> {
  const ip = ipDe(await headers())
  if (ip === IP_DESCONOCIDA) return true
  return permitir(`${que}:${ip}`, max, ventanaMs)
}

function enmascarar(ip: string | null): string | null {
  if (!ip) return null
  if (ip.includes('.')) return ip.split('.').slice(0, 2).join('.') + '.x.x'
  return ip.split(':').slice(0, 2).join(':') + ':…'
}

function esPrivada(ip: string): boolean {
  return /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip)
}

export type DiagnosticoIP = {
  cantidad: number
  entradas: { ip: string | null; privada: boolean }[]
  xRealIp: string | null
  saltosConfigurados: number
  ipQueUsaElLimite: string | null
}

/**
 * Para cargar IP_SALTOS_PROXY: cómo llega el encabezado, con las IP a medias
 * (no hace falta verlas enteras). Abriéndolo desde un navegador, que no manda
 * x-forwarded-for propio, `cantidad` es justo lo que agrega el proxy.
 */
export function diagnosticoIP(h: Encabezados): DiagnosticoIP {
  const lista = entradasXFF(h)
  return {
    cantidad: lista.length,
    entradas: lista.map((ip) => ({ ip: enmascarar(ip), privada: esPrivada(ip) })),
    xRealIp: enmascarar(h.get('x-real-ip')),
    saltosConfigurados: saltosDelProxy(),
    ipQueUsaElLimite: enmascarar(ipDe(h)),
  }
}

export const DEMASIADOS_INTENTOS = 'Demasiados intentos seguidos. Probá de nuevo en unos minutos.'
