/**
 * /empezar — el alta sola de un local.
 *
 * Desde el 26/12/2026 arranca por el local y no por la cuenta: el dueño ve cómo
 * queda su página antes de crear nada (AltaConVistaPrevia.tsx), y la cuenta es el
 * último paso, para guardarla. Hasta ahí no se guarda nada en la base.
 *
 * Llega con ?plan= desde las tarjetas de planes y con ?rubro= desde la página
 * de cada rubro: quedan elegidos. Con la sesión ya iniciada no hay cuenta que
 * crear: sigue en /empezar/local (salvo una cuenta del equipo, que crea los
 * locales desde la plataforma).
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getRolEquipo } from '@/lib/plataforma'
import { getUser } from '@/lib/auth'
import { esPlanDeAlta } from '@/lib/alta'
import { esRubro } from '@/lib/plantillas'
import { planesParaElegir } from '@/lib/planes'
import { urlPublica } from '@/lib/sitio'
import { PRODUCTO } from '@/lib/producto'
import { AltaConVistaPrevia } from './AltaConVistaPrevia'

export const metadata: Metadata = { title: 'Empezá gratis' }

type SearchParams = Promise<{ [clave: string]: string | string[] | undefined }>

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
            Una cuenta del equipo no puede ser dueña de un local. Las muestras se crean desde la plataforma; para hacer el
            alta con un dueño, abrí esta página en una ventana privada (o en su celu).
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

  // "retoque.com.ar/": lo que va delante de la dirección del local.
  const prefijo = `${(urlPublica() ?? '').replace(/^https?:\/\//, '')}/`

  return (
    <AltaConVistaPrevia
      planes={await planesParaElegir()}
      mostrarPrecios={PRODUCTO.mostrarPrecios}
      planInicial={plan}
      rubroInicial={rubro}
      prefijo={prefijo}
    />
  )
}
