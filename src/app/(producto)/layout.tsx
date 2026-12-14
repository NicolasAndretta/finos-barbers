/**
 * src/app/(producto)/layout.tsx — las páginas de Retoque, el producto.
 *
 * La página del producto (/), la de cada rubro (/para/...) y las páginas
 * legales (/terminos, /privacidad, /arrepentimiento y /baja) comparten la
 * cabecera y el pie. No son de ningún local: el logo dibuja el nombre del
 * producto (src/lib/producto.ts).
 *
 * El llamado principal es "Empezá gratis" (14/12/2026): el local se da de alta
 * solo, en /empezar. El WhatsApp sigue en el pie, para quien prefiere que se lo
 * armen.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { Logo } from '@/components/ui/Logo'
import { PRODUCTO, whatsappProducto } from '@/lib/producto'
import { rutaLocal } from '@/lib/local-datos'
import { LINKS_LEGALES } from '@/components/producto/Legal'
import { urlPublica } from '@/lib/sitio'
import { DEMOS, GENERAL, RUBROS_DEL_PRODUCTO } from '@/lib/producto-rubros'

const DESCRIPCION = GENERAL.descripcion

/** La dirección pública del sitio, para que Open Graph lleve links completos. */
function base(): URL | undefined {
  try {
    const url = urlPublica()
    return url ? new URL(url) : undefined
  } catch {
    return undefined
  }
}

export const metadata: Metadata = {
  metadataBase: base(),
  title: {
    default: `${PRODUCTO.nombre}: ${GENERAL.titulo.charAt(0).toLowerCase()}${GENERAL.titulo.slice(1)}`,
    template: `%s | ${PRODUCTO.nombre}`,
  },
  description: DESCRIPCION,
  applicationName: PRODUCTO.nombre,
  openGraph: {
    type: 'website',
    locale: 'es_AR',
    siteName: PRODUCTO.nombre,
    title: `${PRODUCTO.nombre}: ${GENERAL.titulo.charAt(0).toLowerCase()}${GENERAL.titulo.slice(1)}`,
    description: DESCRIPCION,
  },
  twitter: { card: 'summary_large_image' },
}

export default function ProductoLayout({ children }: { children: React.ReactNode }) {
  const whatsapp = whatsappProducto(`Hola! Quiero que me armen la página de ${PRODUCTO.nombre} para mi local.`)

  return (
    <div className="marca-retoque min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      <header className="border-b border-white/5 bg-zinc-950/80 backdrop-blur-md sticky top-0 z-50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" aria-label={`${PRODUCTO.nombre}: inicio`} className="shrink-0">
            <Logo size={32} priority />
          </Link>

          <nav aria-label="Secciones" className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-300">
            <Link href="/#como-funciona" className="hover:text-white transition-colors">Cómo funciona</Link>
            <Link href="/#planes" className="hover:text-white transition-colors">Planes</Link>
            <Link href="/#preguntas" className="hover:text-white transition-colors">Preguntas</Link>
          </nav>

          <div className="flex items-center gap-3 sm:gap-4">
            <Link href="/login" className="text-sm font-semibold text-zinc-300 hover:text-white transition-colors">
              Ingresar
            </Link>
            <Link
              href="/empezar"
              className="bg-amber-400 hover:bg-amber-300 text-zinc-950 text-sm font-bold px-3.5 sm:px-4 py-2 rounded-lg transition-colors whitespace-nowrap"
            >
              Empezá gratis
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col">{children}</main>

      <footer className="border-t border-white/5 bg-zinc-950">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 flex flex-col gap-8">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr]">
            <div className="flex flex-col gap-3 max-w-sm sm:col-span-2 lg:col-span-1">
              <Logo size={30} className="self-start" />
              <p className="text-zinc-400 text-sm leading-relaxed">
                Turnos online y la página propia de tu local. Hecho en Buenos Aires.
              </p>
              <p className="text-zinc-500 text-sm">
                {PRODUCTO.nombre} es un producto de <span className="text-zinc-300 font-semibold">{PRODUCTO.marca}</span>.
              </p>
            </div>
            <nav aria-label="Rubros" className="flex flex-col gap-2.5 text-sm">
              {RUBROS_DEL_PRODUCTO.map((r) => (
                <Link key={r.ruta} href={`/para/${r.ruta}`} className="text-zinc-300 hover:text-white transition-colors">
                  Para {r.nombre.toLowerCase()}
                </Link>
              ))}
            </nav>
            <nav aria-label="Pie" className="flex flex-col gap-2.5 text-sm">
              <Link href="/empezar" className="text-zinc-300 hover:text-white transition-colors">Empezá gratis</Link>
              {Object.values(DEMOS).map((d) => (
                <Link key={d.slug} href={rutaLocal(d.slug)} className="text-zinc-300 hover:text-white transition-colors">La demo: {d.nombre}</Link>
              ))}
              <Link href="/#planes" className="text-zinc-300 hover:text-white transition-colors">Planes</Link>
              <Link href="/#preguntas" className="text-zinc-300 hover:text-white transition-colors">Preguntas frecuentes</Link>
              <Link href="/login" className="text-zinc-300 hover:text-white transition-colors">Ingresar a tu panel</Link>
              {whatsapp && (
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="text-zinc-300 hover:text-white transition-colors">
                  WhatsApp
                </a>
              )}
            </nav>
          </div>
          {/* Los dos botones de la Disposición 954/2025: visibles y con su nombre. */}
          <div className="flex flex-col sm:flex-row gap-3">
            <Link
              href="/arrepentimiento"
              className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
            >
              Botón de arrepentimiento
            </Link>
            <Link
              href="/baja"
              className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
            >
              Botón de baja
            </Link>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-white/5 pt-6 text-xs">
            <p className="text-zinc-600">© {new Date().getFullYear()} {PRODUCTO.nombre}</p>
            <nav aria-label="Legales" className="flex flex-wrap gap-x-5 gap-y-2">
              {LINKS_LEGALES.map((l) => (
                <Link key={l.href} href={l.href} className="text-zinc-400 hover:text-white transition-colors">
                  {l.texto}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </footer>
    </div>
  )
}
