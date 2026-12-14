import React from 'react'
import { notFound } from 'next/navigation'
import { getProfile } from '@/lib/auth'
import { getLocal } from '@/lib/local'
import { getServicios, getBarberos } from '@/app/actions/reservas'
import { ReservaForm } from '@/components/client/ReservaForm'
import { modoDeCobro } from '@/lib/cobros'
import { metadataDelLocal } from '@/lib/local-metadata'

// Su propia dirección canónica y su tarjeta para compartir (el link de "reservá acá").
export async function generateMetadata({ params }: { params: Promise<{ local: string }> }) {
  const local = await getLocal((await params).local)
  if (!local) return {}
  return metadataDelLocal(local, {
    ruta: '/reservar',
    titulo: `Reservá tu turno | ${local.nombre}`,
    descripcion: `Reservá tu turno en ${local.nombre} en un minuto, sin crear una cuenta.`,
  })
}

// Reservar un turno en ESTE local, con cuenta o sin ella (Fase 7b): sus
// servicios, su equipo, y cómo cobra la seña (con Mercado Pago, de muestra en
// una demo, o solo por transferencia). Si hay sesión, los datos de contacto
// vienen completos con los de la cuenta.
export default async function ReservarPage({ params }: { params: Promise<{ local: string }> }) {
  const local = await getLocal((await params).local)
  if (!local) notFound()
  const [profile, servicios, barberos, cobro] = await Promise.all([
    getProfile(),
    getServicios(local.slug),
    getBarberos(local.slug),
    modoDeCobro(local),
  ])
  const cliente = profile
    ? { nombre: [profile.nombre, profile.apellido].filter(Boolean).join(' '), email: profile.email }
    : null

  return (
    <div className="flex flex-col items-center justify-start text-center pb-12 animate-fade-in w-full">
      <div className="mb-8">
        <h1 className="text-3xl font-extrabold text-white tracking-tight sm:text-4xl">
          Reservá tu turno
        </h1>
        <p className="mt-4 text-zinc-400 max-w-md text-sm md:text-base mx-auto">
          En un minuto y sin crear una cuenta: elegí el servicio, con quién atenderte y el horario que te quede cómodo.
        </p>
      </div>

      <ReservaForm servicios={servicios} barberos={barberos} cobro={cobro} cliente={cliente} />
    </div>
  )
}
