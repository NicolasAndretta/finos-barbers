/**
 * /empezar/local — el paso 2 del alta sola: los datos del local (14/12/2026).
 *
 * Pide la sesión (sin ella, al paso 1). Una cuenta que ya es dueña de un local
 * va a /empezar/listo; una del equipo, al aviso del paso 1. El plan y el rubro
 * que eligió antes de crear la cuenta vienen guardados en ella.
 */

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { getUser } from '@/lib/auth'
import { getRolEquipo } from '@/lib/plataforma'
import { getPlanes } from '@/lib/planes'
import { urlPublica } from '@/lib/sitio'
import { esPlanDeAlta, PLAN_POR_DEFECTO, DIAS_GRATIS } from '@/lib/alta'
import { esRubro } from '@/lib/plantillas'
import { PRODUCTO } from '@/lib/producto'
import { LocalForm, type PlanParaElegir } from './LocalForm'

export const metadata: Metadata = { title: 'Tu local' }

export default async function LocalDelAltaPage() {
  const user = await getUser()
  if (!user) redirect('/empezar')
  if (await getRolEquipo()) redirect('/empezar')

  const supabase = await createClient()
  const { data: propio } = await supabase
    .from('membresias').select('local_id').eq('user_id', user.id).eq('rol', 'dueno').limit(1).maybeSingle()
  if (propio) redirect('/empezar/listo')

  const { data: sesion } = await supabase.auth.getClaims()
  const datos = (sesion?.claims?.user_metadata ?? {}) as { plan?: unknown; rubro?: unknown }

  const planes: PlanParaElegir[] = (await getPlanes().catch(() => [])).map((p) => ({
    codigo: p.codigo,
    nombre: p.nombre,
    precio: p.precio,
    profesionales: p.maxProfesionales === null
      ? 'Profesionales sin límite'
      : p.maxProfesionales === 1 ? '1 profesional' : `Hasta ${p.maxProfesionales} profesionales`,
  }))

  // "retoque.com.ar/": lo que va delante de la dirección del local.
  const prefijo = `${(urlPublica() ?? '').replace(/^https?:\/\//, '')}/`

  return (
    <section className="mx-auto max-w-3xl w-full px-4 sm:px-6 py-10 sm:py-14">
      <p className="text-amber-400 text-xs font-semibold tracking-[0.2em] uppercase mb-3">Paso 2 de 2 · Tu local</p>
      <h1 className="font-display text-[2rem] leading-[1.05] sm:text-5xl text-white tracking-tight">Contanos de tu local</h1>
      <p className="text-zinc-300 text-base sm:text-lg leading-relaxed mt-4 max-w-2xl">
        Con esto armamos tu página. Arranca con los servicios típicos de tu rubro y un horario de lunes a sábado de 10 a 20:
        después los cambiás desde tu panel. Los primeros {DIAS_GRATIS} días son gratis.
      </p>

      <LocalForm
        planes={planes}
        mostrarPrecios={PRODUCTO.mostrarPrecios}
        planInicial={esPlanDeAlta(datos.plan) ? datos.plan : PLAN_POR_DEFECTO}
        rubroInicial={esRubro(datos.rubro) ? datos.rubro : null}
        prefijo={prefijo}
      />
    </section>
  )
}
