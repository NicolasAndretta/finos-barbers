'use client'

/**
 * Las piezas que comparten los dos formularios del alta (26/12/2026): el de
 * /empezar (el local antes de la cuenta, con la vista previa) y el de
 * /empezar/local (el último paso, ya con la cuenta). Antes vivían en LocalForm.
 *
 * También el borrador en el navegador: lo que se escribió del local, en
 * sessionStorage, para no perderlo si la persona ya tenía cuenta y tiene que
 * entrar. Nunca la cuenta ni la contraseña.
 */

import { useRef, useState } from 'react'
import { revisarDireccion, type RevisionDireccion } from '@/app/actions/alta'
import { RUBROS, esRubro, slugDe } from '@/lib/plantillas'
import {
  CLAVE_BORRADOR, TEXTO_DIRECCION, VIDA_DEL_BORRADOR_MS, esPlanDeAlta, leerBorrador,
  type BorradorDelLocal, type CodigoPlan, type PlanParaElegir,
} from '@/lib/alta'
import { formatPrecio } from '@/lib/format'
import { Spinner } from '@/components/ui/Spinner'
import type { Rubro } from '@/lib/rubros'

export const CAMPO =
  'w-full rounded-xl bg-zinc-800 border border-zinc-700 px-4 py-3 text-base sm:text-sm text-white placeholder-zinc-500 ' +
  'focus:outline-none focus:border-white focus:ring-2 focus:ring-white/10 transition-colors aria-[invalid=true]:border-red-500/70'
export const ETIQUETA = 'block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1.5'
export const AYUDA = 'mt-1.5 text-xs text-zinc-400 leading-relaxed'

export function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="p-4 rounded-lg bg-red-950/30 border border-red-800/50 text-red-300 text-sm leading-relaxed">
      {children}
    </div>
  )
}

export const EJEMPLO_DE_NOMBRE: Record<Rubro, string> = {
  barberia: 'Barbería El Tano',
  peluqueria: 'Peluquería Sol',
  unas: 'Nails Sol',
  pestanas: 'Lashes Mili',
  estetica: 'Estética Luna',
}

/** Mientras se escribe: minúsculas, sin acentos, números y guiones (deja el guion del final). */
export function comoDireccion(valor: string): string {
  return valor
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
}

// ─── La dirección web, con la revisión mientras se escribe ───────────────────

export type Revision = { estado: 'revisando' } | RevisionDireccion | { estado: 'error'; mensaje: string }

/**
 * La dirección web del local y si está libre. La revisión sale un rato después de dejar
 * de escribir (sin los guiones de las puntas); si llega una respuesta vieja, de algo que
 * ya se cambió, no se usa. `contexto` (el barrio y el rubro) arma las sugerencias.
 */
export function useDireccionWeb(inicial: string, contexto: { ciudad: string; rubro: string }) {
  const [slug, setSlug] = useState(inicial)
  const [tocado, setTocado] = useState(Boolean(inicial))
  const [revision, setRevision] = useState<Revision | null>(null)
  const pedido = useRef(0)
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null)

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
        const r = await revisarDireccion(limpia, contexto.ciudad, contexto.rubro)
        if (este !== pedido.current) return
        setRevision('error' in r ? { estado: 'error', mensaje: r.error } : r)
      } catch {
        if (este === pedido.current) setRevision({ estado: 'error', mensaje: 'No pudimos revisar la dirección ahora.' })
      }
    }, 450)
  }

  /** La cambia la persona (o una sugerencia): desde ahí ya no se arma sola con el nombre. */
  function cambiar(nueva: string) {
    setSlug(nueva)
    setTocado(true)
    revisarLuego(nueva)
  }

  /** Cambió el nombre del local: si la dirección nunca se tocó, se arma sola. */
  function desdeElNombre(nombre: string) {
    if (tocado) return
    const nueva = slugDe(nombre)
    setSlug(nueva)
    revisarLuego(nueva)
  }

  /** Para un formulario que llega lleno (el borrador): revisarla de una. */
  function revisarAhora() {
    revisarLuego(slug)
  }

  const conRespuesta = revision !== null && 'slug' in revision
  const libre = conRespuesta && revision.estado === 'libre'
  const ocupada = conRespuesta && revision.estado !== 'libre'
  /** Lo que se manda: sin los guiones del final que quedan mientras se escribe. */
  const final = slug.replace(/-+$/g, '')
  return { slug, final, revision, libre, ocupada, cambiar, desdeElNombre, revisarAhora, revisando: revision?.estado === 'revisando' }
}

export type DireccionWebEstado = ReturnType<typeof useDireccionWeb>

export function DireccionWeb({ direccion, prefijo, marcado }: { direccion: DireccionWebEstado; prefijo: string; marcado?: boolean }) {
  const { slug, revision, ocupada } = direccion
  return (
    <div>
      <label htmlFor="local-slug" className={ETIQUETA}>La dirección de tu página</label>
      <div
        className={`flex items-stretch rounded-xl border bg-zinc-800 transition-colors focus-within:border-white focus-within:ring-2 focus-within:ring-white/10 ${
          marcado || ocupada ? 'border-red-500/70' : 'border-zinc-700'
        }`}
      >
        <span className="hidden min-[400px]:flex items-center pl-4 pr-0.5 text-sm text-zinc-400 select-none whitespace-nowrap max-w-[55%] overflow-hidden text-ellipsis">
          {prefijo}
        </span>
        <input
          id="local-slug" name="slug" type="text" required minLength={2} maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={slug}
          onChange={(e) => direccion.cambiar(comoDireccion(e.target.value))}
          aria-invalid={marcado || (ocupada ? true : undefined)}
          aria-describedby="local-slug-estado"
          className="min-w-0 flex-1 bg-transparent px-4 min-[400px]:pl-0 py-3 text-base sm:text-sm text-white placeholder-zinc-500 focus:outline-none"
          placeholder="tu-local"
        />
      </div>
      <div id="local-slug-estado" aria-live="polite" className="mt-1.5 min-h-[1.25rem] text-xs leading-relaxed">
        {!revision && <span className="text-zinc-400">Se arma sola con el nombre. Podés cambiarla.</span>}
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
                    onClick={() => direccion.cambiar(s)}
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
  )
}

// ─── El rubro y el plan ──────────────────────────────────────────────────────

export function ElegirRubro({ rubro, onChange }: { rubro: Rubro | null; onChange: (r: Rubro) => void }) {
  return (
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
              onChange={() => onChange(r.valor)}
              required
              className="sr-only"
            />
            {r.nombre}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function ElegirPlan({ planes, plan, onChange, mostrarPrecios, ayuda }: {
  planes: PlanParaElegir[]
  plan: string
  onChange: (codigo: string) => void
  mostrarPrecios: boolean
  ayuda?: React.ReactNode
}) {
  if (!planes.length) return null
  return (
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
              onChange={() => onChange(p.codigo)} required className="sr-only"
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
      {ayuda && <p className={AYUDA}>{ayuda}</p>}
    </fieldset>
  )
}

// ─── El borrador en el navegador ─────────────────────────────────────────────

export type BorradorGuardado = BorradorDelLocal & { rubro: Rubro | null; plan: CodigoPlan | null }

export function guardarBorradorEnElNavegador(b: BorradorGuardado) {
  try {
    sessionStorage.setItem(CLAVE_BORRADOR, JSON.stringify({ ...b, guardado: Date.now() }))
  } catch {
    // Sin almacenamiento (navegación privada en algunos celus): queda el de la cuenta.
  }
}

/** Lo guardado en esta pestaña, si es de las últimas horas. */
export function leerBorradorDelNavegador(): BorradorGuardado | null {
  try {
    const crudo = JSON.parse(sessionStorage.getItem(CLAVE_BORRADOR) ?? 'null') as Record<string, unknown> | null
    if (!crudo || typeof crudo.guardado !== 'number' || Date.now() - crudo.guardado > VIDA_DEL_BORRADOR_MS) return null
    return {
      ...leerBorrador(crudo),
      rubro: esRubro(crudo.rubro) ? crudo.rubro : null,
      plan: esPlanDeAlta(crudo.plan) ? crudo.plan : null,
    }
  } catch {
    return null
  }
}

export function borrarBorradorDelNavegador() {
  try {
    sessionStorage.removeItem(CLAVE_BORRADOR)
  } catch {
    // Nada que borrar.
  }
}
