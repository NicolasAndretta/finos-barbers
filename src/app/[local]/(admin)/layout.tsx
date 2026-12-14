import React from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requirePanelAdmin } from '@/lib/auth'
import { getLocal } from '@/lib/local'
import { rutaLocal } from '@/lib/local-datos'
import { LogoutButton } from '@/components/ui/LogoutButton'
import { Logo } from '@/components/ui/Logo'
import { AdminNav } from '@/components/admin/AdminNav'
import { getRolEquipo } from '@/lib/plataforma'
import { AvisoDeCobro } from '@/components/admin/AvisoDeCobro'

// El panel de administración de un local. Entra quien edita su catálogo (el
// dueño, el admin de la plataforma, la comercial); cada uno ve lo que le toca.
export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ local: string }> }) {
  const local = await getLocal((await params).local)
  if (!local) notFound()
  const [{ profile, permisos }, rolEquipo] = await Promise.all([requirePanelAdmin(local), getRolEquipo()])
  // El equipo de la plataforma tiene a mano la vuelta a la lista de locales.

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      <header className="border-b border-zinc-900 bg-zinc-950/80 backdrop-blur-md sticky top-0 z-40 px-4 sm:px-6 py-3 sm:py-4 flex flex-row flex-wrap justify-between items-center gap-x-3 gap-y-3">
        <div className="flex items-center gap-3 sm:gap-4">
          <Link href={rutaLocal(local.slug, '/admin/dashboard')} className="flex items-center gap-3 focus:outline-none">
            <Logo size={30} />
            <span className="text-[9px] uppercase tracking-[0.3em] text-amber-400/70 font-bold hidden sm:block">
              Panel
              <br />
              Admin
            </span>
          </Link>
          {rolEquipo && (
            <Link href={`/plataforma/${local.slug}`} className="whitespace-nowrap text-xs font-semibold text-zinc-400 hover:text-white border border-zinc-800 rounded-lg px-3 py-1.5">
              ← Plataforma
            </Link>
          )}
        </div>

        <AdminNav
          permisos={{ administra: permisos.administra, operaPrivado: permisos.operaPrivado }}
          cuenta={{ nombre: `${profile.nombre ?? ''} ${profile.apellido ?? ''}`.trim(), rol: permisos.administra ? 'Administrador' : 'Equipo comercial', plan: local.plan.nombre }}
        />

        {/* En el celu, la cuenta y "Cerrar sesión" van adentro del Menú (AdminNav). */}
        <div className="hidden md:flex items-center gap-4">
          <div className="text-right hidden md:block">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/10 text-white border border-white/20">
              <span className="w-1 h-1 rounded-full bg-white" />
              {permisos.administra ? 'Administrador' : 'Equipo comercial'}
            </span>
            <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/25">
              Plan {local.plan.nombre}
            </span>
            <p className="text-sm font-bold text-white mt-1">{profile.nombre} {profile.apellido}</p>
          </div>
          <div className="w-full sm:w-36">
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative">
        <div className="relative p-6 md:p-10 w-full max-w-7xl mx-auto flex flex-col gap-8">
          {/* Lo urgente del cobro (por vencer, vencido, pausado), en todas las pantallas del panel. */}
          <AvisoDeCobro local={local} que="urgente" />
          {children}
        </div>
      </main>
    </div>
  )
}