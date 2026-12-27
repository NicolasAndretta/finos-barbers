'use client'

/**
 * La vista previa de la página de un local que todavía no existe (26/12/2026): lo
 * que van a ver sus clientes, armado en el navegador con lo que se escribe en el
 * alta. No habla con la base ni guarda nada.
 *
 * Es la portada del local (src/app/[local]/page.tsx) en chico: el logo con su
 * nombre, el rubro y el barrio, los servicios con los que arranca (la plantilla
 * del rubro, la misma que carga la base al crearlo), el horario de base (lunes a
 * sábado, de 10 a 20), dónde queda y su WhatsApp. Nada se puede tocar: son
 * dibujos, no links.
 */

import type { CSSProperties } from 'react'
import { LocalProvider } from '@/components/local/LocalProvider'
import { Logo } from '@/components/ui/Logo'
import { aLocalPublico, formatearWhatsapp, type LocalPublico } from '@/lib/local-datos'
import { ACENTOS, ESCALA } from '@/lib/acentos'
import { PLANTILLAS } from '@/lib/plantillas'
import { normalizarWhatsapp } from '@/lib/contacto'
import { formatPrecio } from '@/lib/format'
import { resumenSemanal } from '@/lib/horarios'
import type { Rubro } from '@/lib/rubros'

/** El horario con el que arranca todo local nuevo (alta_de_local, 0028). */
const HORARIO_DE_BASE = resumenSemanal([1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, desde: '10:00', hasta: '20:00' })))

// El alta va en blanco y negro (.marca-retoque): adentro de la vista previa vuelven los
// colores y la letra de una página de local (la madera, el acento de siempre).
const COLORES_DEL_LOCAL = Object.fromEntries(
  ESCALA.map((tono, i) => [`--color-amber-${tono}`, ACENTOS.madera.tonos[i]]),
) as CSSProperties
const LETRA_DEL_LOCAL: CSSProperties = { fontFamily: 'var(--font-display), Georgia, serif' }

export type DatosDeLaVista = {
  rubro: Rubro | null
  nombre: string
  ciudad: string
  direccion: string
  whatsapp: string
  slug: string
}

/** Un local "de mentira" para el logo (lo lee de LocalProvider): solo con lo que se escribió. */
function localDeLaVista(d: DatosDeLaVista): LocalPublico {
  const local = aLocalPublico({
    id: 'vista-previa', slug: d.slug || 'tu-local', nombre: d.nombre.trim() || 'Tu local', estado: 'activo',
    rubro: d.rubro ?? 'barberia', nombre_corto: null, lema: null, descripcion: null,
    direccion: d.direccion || null, ciudad: d.ciudad || null, mapa_query: null, email: null,
    whatsapp: d.whatsapp ? normalizarWhatsapp(d.whatsapp) : null, whatsapp_mensaje: null, instagram: null, tiktok: null,
    alias_pago: null, sena_porcentaje: 0, medios_pago: null, anticipacion_minutos: 60, dias_reserva: 60,
    zona_horaria: 'America/Argentina/Buenos_Aires', plan: 'basico', plan_nombre: 'Básico', max_profesionales: 2,
    cuentas_profesionales: false, senas: false, resenas: false, reportes: false, tienda: false, finanzas: false,
    exportar: true, acento: 'madera', logo_url: null,
  })
  // Sin rubro elegido todavía, el logo no dice "Barbería".
  return d.rubro ? local : { ...local, palabras: { ...local.palabras, negocio: 'Turnos' } }
}

export function VistaPrevia({ datos, prefijo, className = '' }: { datos: DatosDeLaVista; prefijo: string; className?: string }) {
  const local = localDeLaVista(datos)
  const servicios = datos.rubro ? PLANTILLAS[datos.rubro] : []
  const nombre = datos.nombre.trim() || 'tu local'
  const donde = [datos.direccion.trim(), datos.ciudad.trim()].filter(Boolean).join(' — ')
  const whatsapp = datos.whatsapp ? formatearWhatsapp(normalizarWhatsapp(datos.whatsapp)) : ''

  return (
    <figure className={`w-full ${className}`}>
      <div
        role="img"
        aria-label={`Así se va a ver la página de ${nombre}`}
        className="relative mx-auto w-full max-w-[330px] rounded-[2.2rem] border border-white/10 bg-zinc-900 px-2 pb-2 pt-6 shadow-2xl shadow-black/60"
      >
        <span className="absolute top-2.5 left-1/2 -translate-x-1/2 h-1.5 w-14 rounded-full bg-zinc-700" aria-hidden="true" />
        <div aria-hidden="true" className="rounded-[1.7rem] overflow-hidden bg-zinc-950 select-none" style={COLORES_DEL_LOCAL}>
          <LocalProvider local={local}>
            {/* La barra del navegador: la dirección de su página. */}
            <div className="flex items-center gap-1.5 bg-zinc-900 px-3 py-2 text-[11px] text-zinc-300 border-b border-white/5">
              <svg className="h-3 w-3 shrink-0 text-zinc-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 2a4 4 0 0 0-4 4v2H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-1V6a4 4 0 0 0-4-4Zm2 6V6a2 2 0 1 0-4 0v2h4Z" clipRule="evenodd" />
              </svg>
              <span className="truncate">{prefijo}<span className="text-white font-semibold">{datos.slug || 'tu-local'}</span></span>
            </div>

            {/* La cabecera */}
            <div className="flex items-center justify-between gap-2 px-3.5 h-11 border-b border-white/5">
              <Logo size={22} />
              <span className="rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-zinc-950">Reservar</span>
            </div>

            {/* Arriba: el logo, el rubro y el barrio, y el botón de reservar */}
            <div className="relative px-5 pt-7 pb-8 flex flex-col items-center gap-3.5 text-center overflow-hidden">
              <div
                className="absolute inset-0"
                style={{ background: 'radial-gradient(60% 50% at 50% 30%, color-mix(in srgb, var(--color-amber-400) 16%, transparent), transparent 70%)' }}
              />
              <Logo size={56} className="relative" />
              <span className="relative inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/5 px-2.5 py-0.5 text-[10px] font-medium text-amber-200">
                <span className="h-1 w-1 shrink-0 rounded-full bg-amber-400" />
                <span className="truncate">{[datos.rubro ? local.palabras.negocio : 'Tu rubro', datos.ciudad.trim() || 'tu barrio'].join(' · ')}</span>
              </span>
              <p className="relative text-[1.55rem] leading-[1.02] text-white break-words max-w-full" style={LETRA_DEL_LOCAL}>
                Reservá tu turno en {nombre}
              </p>
              <p className="relative text-xs text-zinc-300">Reservá tu turno online en un minuto.</p>
              <span className="relative w-full rounded-lg bg-amber-400 py-2.5 text-xs font-bold text-zinc-950">Reservar turno</span>
            </div>

            {/* Los servicios con los que arranca */}
            <div className="px-4 py-5 border-t border-white/5">
              <p className="text-amber-400 text-[9px] font-semibold tracking-[0.2em] uppercase text-center">Servicios</p>
              <p className="text-white text-base text-center mt-1" style={LETRA_DEL_LOCAL}>Lo que hacemos</p>
              {servicios.length ? (
                <ul className="mt-3 flex flex-col gap-2">
                  {servicios.map((s) => (
                    <li key={s.nombre} className="rounded-xl bg-zinc-900/70 border border-white/5 px-3 py-2.5 flex items-center justify-between gap-2 text-left">
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-white truncate">{s.nombre}</span>
                        <span className="block text-[10px] text-zinc-400">{s.duracion} min</span>
                      </span>
                      <span className="shrink-0 text-sm text-amber-400" style={LETRA_DEL_LOCAL}>{formatPrecio(s.precio)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-[11px] text-zinc-400">
                  Elegí el rubro y aparecen los servicios típicos.
                </p>
              )}
            </div>

            {/* Dónde y cuándo */}
            <div className="px-4 py-5 border-t border-white/5 text-[11px]">
              <p className="text-white text-base" style={LETRA_DEL_LOCAL}>Dónde estamos</p>
              <p className={`mt-2 ${donde ? 'text-zinc-200' : 'text-zinc-400'}`}>{donde || 'La dirección de tu local'}</p>
              <div className="mt-3">
                {HORARIO_DE_BASE.map((h) => (
                  <div key={h.dia} className="flex justify-between gap-2 border-b border-white/5 py-1">
                    <span className="text-zinc-300">{h.dia}</span>
                    <span className="text-zinc-400">{h.horas}</span>
                  </div>
                ))}
              </div>
              <span className="mt-4 inline-flex rounded-lg bg-amber-400 px-3 py-2 font-bold text-zinc-950">
                {whatsapp ? `WhatsApp ${whatsapp}` : 'Escribinos por WhatsApp'}
              </span>
            </div>
          </LocalProvider>
        </div>
      </div>
      <figcaption className="mx-auto max-w-[330px] text-center text-xs text-zinc-400 leading-relaxed mt-3">
        Los servicios, los precios y el horario son de ejemplo: los cambiás desde tu panel cuando quieras.
      </figcaption>
    </figure>
  )
}
