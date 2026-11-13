/**
 * Los encabezados de seguridad de todas las páginas (los mismos que ya usa otro
 * proyecto en producción). Sin CSP por ahora: si se suma, primero en modo
 * Report-Only, para ver qué rompería.
 *
 * ⚠️ En la dirección provisoria de Hostinger, su CDN puede pisar algunos: con
 * el dominio propio no lo hace (docs/DIA-DEL-DOMINIO.md).
 *
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  // Sin "X-Powered-By: Next.js": no hace falta contarle a nadie con qué está hecho.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
