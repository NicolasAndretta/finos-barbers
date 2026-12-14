import type { MetadataRoute } from 'next'
import { urlPublica } from '@/lib/sitio'

/**
 * robots.txt (para el día del dominio: en la dirección provisoria de Hostinger,
 * Hostinger pone el suyo encima).
 *
 * Google ve la página del producto, sus páginas legales y las de los locales.
 * No ve lo privado: la plataforma, los paneles, las cuentas, el link propio de
 * cada turno ni la vuelta de un pago. Tampoco los pasos del alta
 * sola después de crear la cuenta (/empezar/local y /empezar/listo).
 */
export default function robots(): MetadataRoute.Robots {
  const base = urlPublica()
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/plataforma', '/api/', '/auth/', '/login', '/register', '/recuperar', '/restablecer', '/empezar/',
        '/*/admin', '/*/barbero', '/*/dashboard', '/*/turnos', '/*/mi-turno/', '/*/reserva-lista', '/*/checkout',
      ],
    },
    ...(base && { sitemap: `${base}/sitemap.xml` }),
  }
}
