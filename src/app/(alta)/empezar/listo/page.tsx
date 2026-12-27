/**
 * /empezar/listo — el final del alta sola (14/12/2026): la página ya está
 * andando. El link para compartir, hasta cuándo es gratis y lo primero que
 * conviene cargar desde el panel.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { getUser } from '@/lib/auth'
import { rutaLocal } from '@/lib/local-datos'
import { urlPublica } from '@/lib/sitio'
import { formatPrecio } from '@/lib/format'
import { fechaLarga } from '@/lib/cobro'
import { PRODUCTO } from '@/lib/producto'
import { clientelaDelRubro } from '@/lib/producto-rubros'
import { CopiarLink } from './CopiarLink'
import { AlTerminar } from './AlTerminar'

export const metadata: Metadata = { title: 'Tu página ya está andando' }

type Cobro = { plan_nombre: string; precio_ars: number; gratis_hasta: string | null; hoy: string }

export default async function ListoPage() {
  const user = await getUser()
  if (!user) redirect('/empezar')

  const supabase = await createClient()
  const { data: membresia } = await supabase
    .from('membresias').select('locales ( id, slug, nombre, rubro )').eq('user_id', user.id).eq('rol', 'dueno').limit(1).maybeSingle()
  const local = (Array.isArray(membresia?.locales) ? membresia.locales[0] : membresia?.locales) as
    { id: string; slug: string; nombre: string; rubro: string | null } | null | undefined
  if (!local) redirect('/empezar/local')
  const clientela = clientelaDelRubro(local.rubro)

  const { data: filas } = await supabase.rpc('cobro_del_local', { p_local: local.id })
  const cobro = (filas as Cobro[] | null)?.[0]

  const base = urlPublica() ?? ''
  const link = `${base}${rutaLocal(local.slug)}`
  const linkVisible = link.replace(/^https?:\/\//, '')
  const compartir = `https://wa.me/?text=${encodeURIComponent(`¡Ya podés reservar tu turno en ${local.nombre} desde acá! ${link}`)}`
  const panel = (ruta: string) => rutaLocal(local.slug, ruta)

  const pasos = [
    { titulo: 'Tus servicios y precios', texto: 'Arrancó con los típicos de tu rubro: cambiales el precio, la duración o sumá los tuyos.', href: panel('/admin/servicios'), boton: 'Ir a servicios' },
    { titulo: 'Tus horarios', texto: 'Quedó de lunes a sábado, de 10 a 20. Ajustalo a como trabajás.', href: panel('/admin/horarios'), boton: 'Ir a horarios' },
    { titulo: 'Tu logo, tu color y la seña', texto: 'Subí tu logo, elegí tu color y sumá tu Instagram. Los turnos se confirman sin seña: si querés pedirla, cargá tu alias y elegí el porcentaje.', href: panel('/admin/local'), boton: 'Ir a tu local' },
  ]

  return (
    <section className="mx-auto max-w-3xl w-full px-4 sm:px-6 py-10 sm:py-16">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-400/30" aria-hidden="true">
        <svg className="h-7 w-7 text-emerald-400" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
        </svg>
      </div>
      <h1 className="font-display text-[2rem] leading-[1.05] sm:text-5xl text-white tracking-tight mt-6">
        ¡Tu página ya está andando!
      </h1>
      <p className="text-zinc-300 text-base sm:text-lg leading-relaxed mt-4">
        {local.nombre} ya toma turnos. Compartí el link en tu Instagram y en tu WhatsApp: tus {clientela.clientes} reservan {clientela.solos}.
      </p>

      <div className="mt-8 rounded-2xl border border-white/10 bg-zinc-900/60 p-5 sm:p-6">
        <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Tu página</p>
        <a href={link} target="_blank" rel="noopener noreferrer" className="mt-2 block text-lg sm:text-xl font-bold text-white break-all hover:underline underline-offset-4">
          {linkVisible}
        </a>
        <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
          <CopiarLink link={link} />
          <a
            href={compartir} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors"
          >
            Compartir por WhatsApp
          </a>
          <a
            href={link} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors"
          >
            Verla como tus {clientela.clientes}
          </a>
        </div>
      </div>

      {cobro?.gratis_hasta && (
        <p className="mt-6 text-sm text-zinc-300 leading-relaxed border-l-2 border-amber-400/60 pl-3">
          <span className="text-white font-semibold">Gratis hasta el {fechaLarga(cobro.gratis_hasta, cobro.hoy)}.</span>{' '}
          Después, el plan {cobro.plan_nombre}
          {PRODUCTO.mostrarPrecios ? `: ${formatPrecio(cobro.precio_ars)} por mes` : ''}, por transferencia o con Mercado Pago. Unos
          días antes te avisamos; si no seguís, no pagás nada.
        </p>
      )}

      <h2 className="text-xl font-extrabold text-white mt-12">Lo primero que conviene mirar</h2>
      <ol className="mt-5 grid gap-3">
        {pasos.map((p, i) => (
          <li key={p.titulo} className="rounded-2xl border border-white/5 bg-zinc-900/40 p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <p className="font-display text-2xl text-zinc-500 shrink-0 w-8" aria-hidden="true">{i + 1}</p>
            <div className="flex-1">
              <h3 className="text-base font-bold text-white">{p.titulo}</h3>
              <p className="text-sm text-zinc-400 leading-relaxed mt-1">{p.texto}</p>
            </div>
            <Link
              href={p.href}
              className="shrink-0 inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
            >
              {p.boton}
            </Link>
          </li>
        ))}
      </ol>

      <Link
        href={panel('/admin/dashboard')}
        className="mt-10 w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 px-8 py-4 text-base font-bold text-zinc-950 transition-colors"
      >
        Ir a mi panel
      </Link>

      <AlTerminar slug={local.slug} />
    </section>
  )
}
