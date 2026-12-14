/**
 * src/app/(alta)/layout.tsx — el alta sola de un local (14/12/2026).
 *
 * /empezar (la cuenta), /empezar/local (los datos del local) y /empezar/listo.
 * Con la marca de Retoque, como la página del producto, pero sin su menú: una
 * sola cosa por pantalla. Google no las indexa (las páginas para llegar son
 * la del producto y las de cada rubro, /para/...).
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { Logo } from '@/components/ui/Logo'
import { PRODUCTO, whatsappProducto } from '@/lib/producto'

export const metadata: Metadata = {
  title: { default: `Empezá gratis | ${PRODUCTO.nombre}`, template: `%s | ${PRODUCTO.nombre}` },
  description: `Creá la página de tu local con turnos online en ${PRODUCTO.nombre}. 30 días gratis, sin tarjeta.`,
  robots: { index: false, follow: true },
}

export default function AltaLayout({ children }: { children: React.ReactNode }) {
  const whatsapp = whatsappProducto(`Hola! Estoy creando mi local en ${PRODUCTO.nombre} y tengo una duda.`)
  return (
    <div className="marca-retoque min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      <header className="border-b border-white/5">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" aria-label={`${PRODUCTO.nombre}: inicio`} className="shrink-0">
            <Logo size={30} priority />
          </Link>
          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-semibold text-zinc-300 hover:text-white transition-colors"
            >
              ¿Dudas? Escribinos
            </a>
          )}
        </div>
      </header>

      <main className="flex-1 flex flex-col">{children}</main>

      <footer className="border-t border-white/5">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <p className="text-zinc-500">
            © {new Date().getFullYear()} {PRODUCTO.nombre}, un producto de {PRODUCTO.marca}
          </p>
          <nav aria-label="Legales" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/terminos" className="text-zinc-400 hover:text-white transition-colors">Términos y condiciones</Link>
            <Link href="/privacidad" className="text-zinc-400 hover:text-white transition-colors">Privacidad</Link>
            {/* Los dos botones de la Disposición 954/2025, también donde se contrata. */}
            <Link href="/arrepentimiento" className="text-zinc-400 hover:text-white transition-colors">Botón de arrepentimiento</Link>
            <Link href="/baja" className="text-zinc-400 hover:text-white transition-colors">Botón de baja</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
