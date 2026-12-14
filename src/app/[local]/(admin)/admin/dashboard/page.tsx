import React from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getProfile } from '@/lib/auth'
import { getLocal, getPermisos } from '@/lib/local'
import { rutaLocal } from '@/lib/local-datos'
import { adminGetStats, adminRecordatorios } from '@/app/actions/admin'
import { Recordatorios } from '@/components/admin/Recordatorios'
import { AvisoDeCobro } from '@/components/admin/AvisoDeCobro'

export default async function AdminDashboardPage({ params }: { params: Promise<{ local: string }> }) {
  const local = await getLocal((await params).local)
  if (!local) notFound()
  const [profile, stats, permisos] = await Promise.all([getProfile(), adminGetStats(local.slug), getPermisos(local.id)])
  if (!profile) return null
  // Los recordatorios del próximo día con turnos (0025): solo quien ve los datos
  // de los clientes. Si la lista no se puede leer, el inicio igual se muestra.
  const recordatorios = permisos.operaPrivado ? await adminRecordatorios(local.slug).catch(() => null) : null

  return (
    <div className="flex flex-col gap-8 w-full">
      <div>
        <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white">
          {local.nombre}, <span className="text-zinc-300">{profile.nombre}</span>
        </h1>
        <p className="text-zinc-400 mt-2 text-sm">Administrá la agenda, los servicios y las reservas.</p>
      </div>
      <AvisoDeCobro local={local} que="prueba" />

      <div className="grid sm:grid-cols-3 gap-6">
        {[
          { label: 'Turnos Hoy', value: stats.turnosHoy, sub: 'Agendados para hoy' },
          { label: 'Servicios Activos', value: stats.serviciosActivos, sub: 'Disponibles para reserva' },
          { label: 'Clientes', value: stats.totalClientes, sub: 'Reservaron o compraron acá' },
        ].map((stat) => (
          <div key={stat.label} className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 shadow-xl">
            <p className="text-sm font-semibold text-zinc-500">{stat.label}</p>
            <p className="text-4xl font-black text-white mt-2">{stat.value}</p>
            <p className="text-xs text-zinc-500 mt-2">{stat.sub}</p>
          </div>
        ))}
      </div>

      {recordatorios && (recordatorios.fecha ? (
        <Recordatorios cuando={recordatorios.cuando} turnos={recordatorios.turnos} />
      ) : (
        <p className="text-sm text-zinc-500 -mt-2">Recordatorios: no hay turnos en los próximos 7 días.</p>
      ))}

      <div className="grid sm:grid-cols-2 gap-6">
        <Link href={rutaLocal(local.slug, '/admin/servicios')} className="group relative bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-600 rounded-2xl p-6 transition-all shadow-xl">
          <div className="absolute top-4 right-4 text-zinc-700 group-hover:text-white transition-colors">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Administrar Servicios</h2>
          <p className="text-zinc-400 text-sm leading-relaxed max-w-[80%]">Creá, modificá o inhabilitá servicios del catálogo.</p>
          <div className="mt-6 flex items-center text-xs font-bold text-zinc-300 gap-1">
            <span>Ir a Servicios</span>
            <svg className="w-3.5 h-3.5 transform group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </Link>

        <Link href={rutaLocal(local.slug, '/admin/turnos')} className="group relative bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-600 rounded-2xl p-6 transition-all shadow-xl">
          <div className="absolute top-4 right-4 text-zinc-700 group-hover:text-white transition-colors">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Agenda de Turnos</h2>
          <p className="text-zinc-400 text-sm leading-relaxed max-w-[80%]">Visualizá y administrá todos los turnos agendados.</p>
          <div className="mt-6 flex items-center text-xs font-bold text-zinc-300 gap-1">
            <span>Ver Agenda</span>
            <svg className="w-3.5 h-3.5 transform group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </Link>
      </div>

      {/* Exportar (Fase 7, todos los planes): los datos son del local. */}
      {permisos.administra && local.plan.exportar && (
        <div className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-bold text-white">Tus datos</h2>
          <p className="text-zinc-400 text-sm mt-1">Son tuyos: bajalos cuando quieras, en un archivo que abre Excel.</p>
          <div className="flex flex-col sm:flex-row gap-3 mt-4">
            <a href={rutaLocal(local.slug, '/admin/exportar/turnos')} className="text-center text-sm font-semibold border border-zinc-700 hover:border-zinc-500 text-white rounded-lg px-4 py-2.5">Bajar los turnos</a>
            <a href={rutaLocal(local.slug, '/admin/exportar/clientes')} className="text-center text-sm font-semibold border border-zinc-700 hover:border-zinc-500 text-white rounded-lg px-4 py-2.5">Bajar los clientes</a>
          </div>
        </div>
      )}

      <div className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 shadow-xl">
        <h2 className="text-lg font-bold text-white mb-4">Perfil Administrador</h2>
        <dl className="grid sm:grid-cols-2 gap-4 text-sm">
          <div className="min-w-0">
            <dt className="text-zinc-500 font-medium">Nombre</dt>
            <dd className="text-zinc-200 mt-0.5 font-semibold break-words">{profile.nombre} {profile.apellido}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-zinc-500 font-medium">Email</dt>
            <dd className="text-zinc-200 mt-0.5 font-semibold break-all">{profile.email}</dd>
          </div>
        </dl>
      </div>
    </div>
  )
}