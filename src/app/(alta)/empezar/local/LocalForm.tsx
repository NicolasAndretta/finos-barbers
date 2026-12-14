'use client'

/**
 * El formulario del paso 2 del alta: el rubro, el nombre, la dirección web (con
 * la revisión mientras se escribe y otras libres si la pedida no está), dónde
 * queda, el WhatsApp y el plan. Lo revisa todo la acción, y después la base.
 *
 * Se manda con onSubmit (no con action): así un error no vacía lo que ya se
 * escribió.
 */

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { crearMiLocal, revisarDireccion, type EstadoLocalAlta, type RevisionDireccion } from '@/app/actions/alta'
import { RUBROS, slugDe } from '@/lib/plantillas'
import { TEXTO_DIRECCION, DIAS_GRATIS } from '@/lib/alta'
import { formatPrecio } from '@/lib/format'
import { Spinner } from '@/components/ui/Spinner'
import type { Rubro } from '@/lib/rubros'

export type PlanParaElegir = { codigo: string; nombre: string; precio: number; profesionales: string }

const CAMPO =
  'w-full rounded-xl bg-zinc-800 border border-zinc-700 px-4 py-3 text-base sm:text-sm text-white placeholder-zinc-500 ' +
  'focus:outline-none focus:border-white focus:ring-2 focus:ring-white/10 transition-colors aria-[invalid=true]:border-red-500/70'
const ETIQUETA = 'block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1.5'
const AYUDA = 'mt-1.5 text-xs text-zinc-500 leading-relaxed'

const EJEMPLO_DE_NOMBRE: Record<Rubro, string> = {
  barberia: 'Barbería El Tano',
  peluqueria: 'Peluquería Sol',
  unas: 'Nails Sol',
  pestanas: 'Lashes Mili',
  estetica: 'Estética Luna',
}

/** Mientras se escribe: minúsculas, sin acentos, números y guiones (deja el guion del final). */
function comoDireccion(valor: string): string {
  return valor
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
}

type Revision = { estado: 'revisando' } | RevisionDireccion | { estado: 'error'; mensaje: string }

export function LocalForm({ planes, mostrarPrecios, planInicial, rubroInicial, prefijo }: {
  planes: PlanParaElegir[]
  mostrarPrecios: boolean
  planInicial: string
  rubroInicial: Rubro | null
  prefijo: string
}) {
  const [estado, crear, creando] = useActionState(crearMiLocal, {} as EstadoLocalAlta)
  const [rubro, setRubro] = useState<Rubro | null>(rubroInicial)
  const [nombre, setNombre] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTocado, setSlugTocado] = useState(false)
  const [direccion, setDireccion] = useState('')
  const [ciudad, setCiudad] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [plan, setPlan] = useState(planInicial)
  const [revision, setRevision] = useState<Revision | null>(null)
  const pedido = useRef(0)
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null)

  /**
   * La revisión de la dirección, un rato después de dejar de escribir (sin los
   * guiones de las puntas). Si llega una respuesta vieja, de algo que ya se
   * cambió, no se usa.
   */
  function revisarLuego(nueva: string) {
    const limpia = nueva.replace(/-+$/g, '')
    const este = ++pedido.current
    if (reloj.current) clearTimeout(reloj.current)
    if (!limpia) {
      setRevision(null)
      return
    }
    setRevision({ estado: 'revisando' })
    reloj.current = setTimeout(async () => {
      try {
        const r = await revisarDireccion(limpia, ciudad, rubro ?? '')
        if (este !== pedido.current) return
        setRevision('error' in r ? { estado: 'error', mensaje: r.error } : r)
      } catch {
        if (este === pedido.current) setRevision({ estado: 'error', mensaje: 'No pudimos revisar la dirección ahora.' })
      }
    }, 450)
  }

  function cambiarSlug(nueva: string) {
    setSlug(nueva)
    revisarLuego(nueva)
  }

  // Si la acción marca un campo, se lleva el foco ahí.
  useEffect(() => {
    if (estado.campo) document.getElementById(`local-${estado.campo}`)?.focus()
  }, [estado])

  function cambiarNombre(valor: string) {
    setNombre(valor)
    if (!slugTocado) cambiarSlug(slugDe(valor))
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const datos = new FormData(e.currentTarget)
    startTransition(() => crear(datos))
  }

  const marcado = (campo: string) => (estado.campo === campo ? true : undefined)
  const ocupada = revision && revision.estado !== 'revisando' && revision.estado !== 'error' && revision.estado !== 'libre'

  return (
    <form onSubmit={enviar} className="relative mt-8 flex flex-col gap-8">
      {/* El campo trampa: no se ve ni se puede tocar con el teclado. Una persona lo deja vacío. */}
      <div className="absolute -left-[9999px] top-0 h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor="local-sitio">No completes este campo</label>
        <input id="local-sitio" name="sitio" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {estado.error && (
        <div role="alert" className="p-4 rounded-lg bg-red-950/30 border border-red-800/50 text-red-300 text-sm leading-relaxed">
          {estado.error}
        </div>
      )}

      {/* ── El rubro ── */}
      <fieldset>
        <legend className={ETIQUETA}>¿Qué tipo de local es?</legend>
        <div id="local-rubro" tabIndex={-1} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 outline-none">
          {RUBROS.map((r) => (
            <label
              key={r.valor}
              className="relative flex items-center justify-center text-center rounded-xl border border-zinc-700 bg-zinc-900/60 px-3 py-3.5 text-sm font-semibold text-zinc-200 cursor-pointer transition-colors hover:border-zinc-500 has-[:checked]:border-white has-[:checked]:bg-white/10 has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white/40"
            >
              <input
                type="radio"
                name="rubro"
                value={r.valor}
                checked={rubro === r.valor}
                onChange={() => setRubro(r.valor)}
                required
                className="sr-only"
              />
              {r.nombre}
            </label>
          ))}
        </div>
      </fieldset>

      {/* ── El nombre y la dirección web ── */}
      <div className="flex flex-col gap-5">
        <div>
          <label htmlFor="local-nombre" className={ETIQUETA}>Nombre del local</label>
          <input
            id="local-nombre" name="nombre" type="text" required minLength={2} maxLength={80} autoComplete="organization"
            value={nombre} onChange={(e) => cambiarNombre(e.target.value)} aria-invalid={marcado('nombre')}
            className={CAMPO} placeholder={EJEMPLO_DE_NOMBRE[rubro ?? 'barberia']}
          />
        </div>

        <div>
          <label htmlFor="local-slug" className={ETIQUETA}>La dirección de tu página</label>
          <div
            className={`flex items-stretch rounded-xl border bg-zinc-800 transition-colors focus-within:border-white focus-within:ring-2 focus-within:ring-white/10 ${
              marcado('slug') || ocupada ? 'border-red-500/70' : 'border-zinc-700'
            }`}
          >
            <span className="hidden min-[400px]:flex items-center pl-4 pr-0.5 text-sm text-zinc-500 select-none whitespace-nowrap max-w-[55%] overflow-hidden text-ellipsis">
              {prefijo}
            </span>
            <input
              id="local-slug" name="slug" type="text" required minLength={2} maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false}
              value={slug}
              onChange={(e) => { cambiarSlug(comoDireccion(e.target.value)); setSlugTocado(true) }}
              aria-invalid={marcado('slug') || (ocupada ? true : undefined)}
              aria-describedby="local-slug-estado"
              className="min-w-0 flex-1 bg-transparent px-4 min-[400px]:pl-0 py-3 text-base sm:text-sm text-white placeholder-zinc-500 focus:outline-none"
              placeholder="tu-local"
            />
          </div>
          <div id="local-slug-estado" aria-live="polite" className="mt-1.5 min-h-[1.25rem] text-xs leading-relaxed">
            {!revision && <span className="text-zinc-500">Se arma sola con el nombre. Podés cambiarla.</span>}
            {revision?.estado === 'revisando' && (
              <span className="inline-flex items-center gap-1.5 text-zinc-400"><Spinner className="h-3 w-3 text-zinc-400" /> Revisando…</span>
            )}
            {revision?.estado === 'error' && <span className="text-zinc-400">{revision.mensaje}</span>}
            {revision && 'slug' in revision && (
              <>
                <span className={revision.estado === 'libre' ? 'text-emerald-400 font-semibold' : 'text-red-300 font-semibold'}>
                  {revision.estado === 'libre' ? '✓ ' : ''}{prefijo}{revision.slug}: {TEXTO_DIRECCION[revision.estado]}
                </span>
                {revision.sugerencias.length > 0 && (
                  <span className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-zinc-400">Libres:</span>
                    {revision.sugerencias.map((s) => (
                      <button
                        key={s} type="button"
                        onClick={() => { cambiarSlug(s); setSlugTocado(true) }}
                        className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1 font-semibold text-white transition-colors"
                      >
                        {s}
                      </button>
                    ))}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Dónde queda y el WhatsApp ── */}
      <div className="grid sm:grid-cols-2 gap-5">
        <div>
          <label htmlFor="local-direccion" className={ETIQUETA}>Dirección</label>
          <input
            id="local-direccion" name="direccion" type="text" required minLength={3} maxLength={120} autoComplete="street-address"
            value={direccion} onChange={(e) => setDireccion(e.target.value)} aria-invalid={marcado('direccion')}
            className={CAMPO} placeholder="Av. Alberdi 1234"
          />
        </div>
        <div>
          <label htmlFor="local-ciudad" className={ETIQUETA}>Barrio o localidad</label>
          <input
            id="local-ciudad" name="ciudad" type="text" required minLength={2} maxLength={80} autoComplete="address-level2"
            value={ciudad} onChange={(e) => setCiudad(e.target.value)} aria-invalid={marcado('ciudad')}
            className={CAMPO} placeholder="Mataderos, CABA"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="local-whatsapp" className={ETIQUETA}>WhatsApp del local</label>
          <input
            id="local-whatsapp" name="whatsapp" type="tel" required maxLength={30} autoComplete="tel" inputMode="tel"
            value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} aria-invalid={marcado('whatsapp')}
            aria-describedby="local-whatsapp-ayuda" className={CAMPO} placeholder="11 2345 6789"
          />
          <p id="local-whatsapp-ayuda" className={AYUDA}>Con el código de área. Ahí te escriben tus clientes desde tu página.</p>
        </div>
      </div>

      {/* ── El plan ── */}
      {planes.length > 0 && (
        <fieldset>
          <legend className={ETIQUETA}>¿Con qué plan arrancás?</legend>
          <div id="local-plan" tabIndex={-1} className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-2.5 outline-none">
            {planes.map((p) => (
              <label
                key={p.codigo}
                className="relative flex flex-col gap-1 rounded-xl border border-zinc-700 bg-zinc-900/60 p-4 cursor-pointer transition-colors hover:border-zinc-500 has-[:checked]:border-white has-[:checked]:bg-white/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white/40"
              >
                <input
                  type="radio" name="plan" value={p.codigo} checked={plan === p.codigo}
                  onChange={() => setPlan(p.codigo)} required className="sr-only"
                />
                <span className="text-base font-extrabold text-white">{p.nombre}</span>
                {mostrarPrecios && (
                  <span className="text-sm text-zinc-300">
                    <span className="font-bold text-white">{formatPrecio(p.precio)}</span> por mes
                  </span>
                )}
                <span className="text-xs text-zinc-400">{p.profesionales}</span>
              </label>
            ))}
          </div>
          <p className={AYUDA}>
            Los primeros {DIAS_GRATIS} días son gratis con cualquier plan, sin tarjeta. Si después necesitás otro, lo cambiás
            sin perder nada.{' '}
            <Link href="/#planes" target="_blank" className="text-zinc-300 hover:text-white underline underline-offset-2">
              Qué trae cada uno
            </Link>
          </p>
        </fieldset>
      )}

      <div className="flex flex-col gap-4 border-t border-white/5 pt-6">
        <button
          type="submit" disabled={creando}
          className="w-full sm:w-auto sm:self-start inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 px-8 py-4 text-base font-bold text-zinc-950 transition-colors disabled:opacity-60"
        >
          {creando && <Spinner className="h-4 w-4 text-zinc-950" />}
          {creando ? 'Armando tu página…' : 'Crear mi página'}
        </button>
        <p className="text-xs text-zinc-500 leading-relaxed max-w-2xl">
          Al crear tu local aceptás los{' '}
          <Link href="/terminos" target="_blank" className="text-zinc-300 hover:text-white underline underline-offset-2">términos y condiciones</Link>:
          {' '}los primeros {DIAS_GRATIS} días son gratis y después el plan se paga por mes. Si no seguís, tu página se pausa y no
          pagás nada.
        </p>
      </div>
    </form>
  )
}
