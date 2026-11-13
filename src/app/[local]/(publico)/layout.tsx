import React from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getProfile, getUser } from '@/lib/auth'
import { getLocal, getPermisos } from '@/lib/local'
import { rutaLocal } from '@/lib/local-datos'
import { Logo } from '@/components/ui/Logo'

// Layout PÚBLICO de lo que se hace sin cuenta (Fase 7b): reservar un turno, la
// página del link de un turno y la vuelta de Mercado Pago. Si hay sesión, se
// muestra el acceso a la cuenta, como en la tienda.
export default async function PublicoLayout({ children, params }: { children: React.ReactNode; params: Promise<{ local: string }> }) {
  const local = await getLocal((await params).local)
  if (!local) notFound()
  const ruta = (r: string = '') => rutaLocal(local.slug, r)
  const usuario = await getUser()
  const [profile, permisos] = await Promise.all([
    usuario ? getProfile() : null,
    usuario ? getPermisos(local.id) : null,
  ])
  const cuentaLink = !profile
    ? null
    : permisos?.editaCatalogo ? ruta('/admin/dashboard') : ruta('/turnos')

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      <header className="border-b border-white/5 bg-zinc-950/80 backdrop-blur-md sticky top-0 z-40">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href={ruta()} aria-label={`${local.nombre} — inicio`} className="flex items-center min-w-0">
            <Logo size={32} />
          </Link>
          <nav className="flex items-center gap-4 sm:gap-6 text-sm font-medium text-zinc-300">
            <Link href={ruta()} className="hover:text-white transition-colors hidden sm:inline">Inicio</Link>
            <Link href={ruta('/reservar')} className="hover:text-white transition-colors hidden sm:inline">Reservar</Link>
            {cuentaLink ? (
              <Link href={cuentaLink} className="bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold px-4 py-2 rounded-lg transition-colors">
                {permisos?.editaCatalogo ? 'Mi panel' : 'Mis turnos'}
              </Link>
            ) : (
              <Link href={`/login?local=${local.slug}`} className="text-sm font-semibold text-zinc-300 hover:text-white transition-colors">
                Ingresar
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 md:py-12">
        {children}
      </main>
    </div>
  )
}
