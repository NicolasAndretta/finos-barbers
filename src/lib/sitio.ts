/**
 * src/lib/sitio.ts — SOLO SERVIDOR.
 *
 * La dirección pública del sitio, para armar los links que salen de la app
 * hacia afuera: la vuelta de Mercado Pago después de pagar, su aviso de pago
 * (webhook), la vuelta de conectar una cuenta, los links de los mails de
 * Supabase (confirmar la cuenta, recuperar la clave), el link propio de cada
 * turno, Open Graph, robots y el sitemap. Una sola función para todo: el día
 * del dominio se cambia la variable y listo (docs/DIA-DEL-DOMINIO.md).
 *
 * Sale de NEXT_PUBLIC_APP_URL o, si no está, de NEXT_PUBLIC_SITE_URL (el mismo
 * orden que ya usaban los cobros).
 *
 * En producción, si falta, devuelve null en vez de inventar "localhost". En
 * Código Rojo pasó: sin esa variable, Mercado Pago quedaba avisando los pagos a
 * una dirección que no existe, el cliente pagaba y la venta no se registraba.
 * Con null, el local no ofrece cobrar online y el panel avisa qué falta.
 */

import 'server-only'

export function urlPublica(): string | null {
  const url = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL
  if (url) return url.replace(/\/+$/, '')
  return process.env.NODE_ENV === 'production' ? null : 'http://localhost:3000'
}

/**
 * La misma dirección como URL, para `metadataBase` (app/layout.tsx): con ella, los links de
 * canonical, og:url y las imágenes para compartir salen completos (https://retoque.com.ar/...).
 */
export function baseDelSitio(): URL | undefined {
  try {
    const url = urlPublica()
    return url ? new URL(url) : undefined
  } catch {
    return undefined
  }
}
