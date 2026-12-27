/**
 * /empezar/local — el último paso del alta sola: publicar el local.
 *
 * Pide la sesión (sin ella, al principio). Una cuenta que ya es dueña de un local
 * va a /empezar/listo; una del equipo, al aviso de /empezar.
 *
 * Desde el 26/12/2026 casi siempre llega lleno: lo que el dueño cargó en /empezar
 * antes de crear la cuenta viaja en ella (user_metadata.borrador, con el plan y el
 * rubro). Si está todo, se ve el resumen con la vista previa y un solo botón. Si
 * no (una cuenta de antes, o entró con una cuenta que ya tenía), el formulario,
 * con lo que haya guardado en este navegador.
 */

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { getUser } from '@/lib/auth'
import { getRolEquipo } from '@/lib/plataforma'
import { planesParaElegir } from '@/lib/planes'
import { urlPublica } from '@/lib/sitio'
import { esPlanDeAlta, leerBorrador, PLAN_POR_DEFECTO } from '@/lib/alta'
import { esRubro } from '@/lib/plantillas'
import { PRODUCTO } from '@/lib/producto'
import { LocalForm } from './LocalForm'

export const metadata: Metadata = { title: 'Publicá tu página' }

export default async function LocalDelAltaPage() {
  const user = await getUser()
  if (!user) redirect('/empezar')
  if (await getRolEquipo()) redirect('/empezar')

  const supabase = await createClient()
  const { data: propio } = await supabase
    .from('membresias').select('local_id').eq('user_id', user.id).eq('rol', 'dueno').limit(1).maybeSingle()
  if (propio) redirect('/empezar/listo')

  const { data: sesion } = await supabase.auth.getClaims()
  const datos = (sesion?.claims?.user_metadata ?? {}) as { plan?: unknown; rubro?: unknown; borrador?: unknown }

  // "retoque.com.ar/": lo que va delante de la dirección del local.
  const prefijo = `${(urlPublica() ?? '').replace(/^https?:\/\//, '')}/`

  return (
    <LocalForm
      planes={await planesParaElegir()}
      mostrarPrecios={PRODUCTO.mostrarPrecios}
      planInicial={esPlanDeAlta(datos.plan) ? datos.plan : PLAN_POR_DEFECTO}
      rubroInicial={esRubro(datos.rubro) ? datos.rubro : null}
      borrador={datos.borrador ? leerBorrador(datos.borrador) : null}
      prefijo={prefijo}
    />
  )
}
