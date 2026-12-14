/**
 * /empezar — el paso 1 del alta sola: la cuenta (14/12/2026).
 *
 * Llega con ?plan= desde las tarjetas de planes y con ?rubro= desde la página
 * de cada rubro: quedan guardados en la cuenta y el paso 2 los deja elegidos.
 * Con la sesión ya iniciada no hay cuenta que crear: sigue al paso 2 (salvo una
 * cuenta del equipo, que crea los locales desde la plataforma).
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getRolEquipo } from '@/lib/plataforma'
import { getUser } from '@/lib/auth'
import { esPlanDeAlta, DIAS_GRATIS } from '@/lib/alta'
import { esRubro } from '@/lib/plantillas'
import { getPlanes } from '@/lib/planes'
import { formatPrecio } from '@/lib/format'
import { PRODUCTO } from '@/lib/producto'
import { CuentaForm } from './CuentaForm'

export const metadata: Metadata = { title: 'Empezá gratis' }

type SearchParams = Promise<{ [clave: string]: string | string[] | undefined }>

function Tilde() {
  return (
    <svg className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
    </svg>
  )
}

export default async function EmpezarPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const plan = esPlanDeAlta(params.plan) ? params.plan : null
  const rubro = esRubro(params.rubro) ? params.rubro : null

  const user = await getUser()
  if (user) {
    if (!(await getRolEquipo())) redirect('/empezar/local')
    return (
      <section className="mx-auto max-w-xl w-full px-4 sm:px-6 py-16 sm:py-24">
        <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-6 sm:p-8">
          <h1 className="text-2xl font-extrabold text-white">Estás con una cuenta del equipo</h1>
          <p className="text-zinc-400 mt-3 leading-relaxed">
            Una cuenta del equipo no puede ser dueña de un local. Las muestras se crean desde la plataforma; para probar el
            alta sola, abrí esta página en una ventana privada.
          </p>
          <Link
            href="/plataforma/nuevo"
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 px-5 py-3 text-sm font-bold text-zinc-950 transition-colors"
          >
            Crear una muestra
          </Link>
        </div>
      </section>
    )
  }

  const elegido = plan ? (await getPlanes().catch(() => [])).find((p) => p.codigo === plan) : undefined

  return (
    <section className="mx-auto max-w-5xl w-full px-4 sm:px-6 py-10 sm:py-16 grid lg:grid-cols-[minmax(0,1fr)_28rem] gap-x-16 gap-y-8 items-start">
      <div className="lg:col-start-1 lg:row-start-1">
        <p className="text-amber-400 text-xs font-semibold tracking-[0.2em] uppercase mb-3">Paso 1 de 2 · Tu cuenta</p>
        <h1 className="font-display text-[2.1rem] leading-[1.05] sm:text-5xl text-white tracking-tight">
          Tu página de turnos, andando hoy
        </h1>
        <p className="text-zinc-300 text-base sm:text-lg leading-relaxed mt-4 max-w-xl">
          Creá tu cuenta, cargá tu local y listo: tus clientes reservan solos desde tu propia dirección.
        </p>
      </div>

      <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2 w-full">
        <CuentaForm plan={plan} rubro={rubro} />
      </div>

      <div className="lg:col-start-1 lg:row-start-2">
        <ul className="flex flex-col gap-3 max-w-xl">
          {[
            `${DIAS_GRATIS} días gratis, sin tarjeta. Si no seguís, no pagás nada.`,
            'Arranca con los servicios de tu rubro y un horario de lunes a sábado: los cambiás desde tu panel.',
            'Si seguís, pagás por mes: por transferencia o con Mercado Pago.',
          ].map((t) => (
            <li key={t} className="flex gap-2.5 text-sm sm:text-base text-zinc-200 leading-relaxed">
              <Tilde />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        {elegido && PRODUCTO.mostrarPrecios && (
          <p className="mt-6 text-sm text-zinc-400 leading-relaxed border-l-2 border-amber-400/60 pl-3 max-w-xl">
            Elegiste el plan <span className="text-white font-semibold">{elegido.nombre}</span>: {formatPrecio(elegido.precio)} por
            mes después de los {DIAS_GRATIS} días gratis. Lo podés cambiar en el paso 2.
          </p>
        )}
      </div>
    </section>
  )
}
