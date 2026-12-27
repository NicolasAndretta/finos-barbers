'use client'

/**
 * /empezar, el alta de un local (26/12/2026): primero la página, después la cuenta.
 *
 * En el recorrido como cliente, lo peor era que el dueño tenía que crear la cuenta
 * y confirmar el mail antes de ver algo suyo. Ahora:
 *   1. Tu página: el rubro, el nombre y el barrio. La vista previa se arma
 *      mientras escribe (en el celu, abajo; en la compu, al costado).
 *   2. Para publicarla: la dirección, el WhatsApp, la dirección web (revisa si está
 *      libre) y el plan.
 *   3. Tu cuenta, para guardarla. Lo del local viaja en la cuenta: al confirmar el
 *      mail, /empezar/local lo muestra listo para publicar con un toque.
 *
 * Hasta el paso 3 no se guarda nada en la base: todo vive en esta pantalla (y, al
 * llegar a la cuenta, en sessionStorage, por si la persona ya tenía cuenta y tiene
 * que entrar). Sirve también para que alguien del equipo haga el alta al lado del
 * dueño, en el celu de él o en el propio: el mail que se pone es el del dueño.
 */

import { useEffect, useRef, useState } from 'react'
import { PLAN_POR_DEFECTO, DIAS_GRATIS, esPlanDeAlta, type CodigoPlan, type PlanParaElegir } from '@/lib/alta'
import { errorDeWhatsapp, normalizarWhatsapp } from '@/lib/contacto'
import { esSlug } from '@/lib/local-datos'
import type { Rubro } from '@/lib/rubros'
import { clientelaDelRubro } from '@/lib/producto-rubros'
import { CuentaForm } from './CuentaForm'
import { VistaPrevia } from './VistaPrevia'
import {
  AYUDA, Aviso, CAMPO, DireccionWeb, EJEMPLO_DE_NOMBRE, ETIQUETA, ElegirPlan, ElegirRubro,
  guardarBorradorEnElNavegador, useDireccionWeb,
} from './campos'

type Paso = 1 | 2 | 3

const CABEZAS: Record<Paso, { etiqueta: string; titulo: string; bajada: string }> = {
  1: {
    etiqueta: 'Paso 1 de 3 · Tu página',
    titulo: 'Mirá cómo queda tu página',
    bajada: 'Elegí el rubro y poné el nombre de tu local: la página se arma mientras escribís. Todavía no se guarda nada.',
  },
  2: {
    etiqueta: 'Paso 2 de 3 · Para publicarla',
    titulo: 'Dónde te encuentran',
    bajada: 'Dónde queda el local, el WhatsApp donde te escriben y la dirección de tu página.',
  },
  3: {
    etiqueta: 'Paso 3 de 3 · Tu cuenta',
    titulo: 'Creá tu cuenta para guardarla',
    bajada: 'Con tu mail y una contraseña. Te mandamos un mail para confirmarlo y la publicás con un toque.',
  },
}

function Tilde() {
  return (
    <svg className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
    </svg>
  )
}

const BOTON = 'w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 px-8 py-4 text-base font-bold text-zinc-950 transition-colors'
const BOTON_VOLVER = 'w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-6 py-4 text-sm font-semibold text-white transition-colors'

export function AltaConVistaPrevia({ planes, mostrarPrecios, planInicial, rubroInicial, prefijo }: {
  planes: PlanParaElegir[]
  mostrarPrecios: boolean
  planInicial: CodigoPlan | null
  rubroInicial: Rubro | null
  prefijo: string
}) {
  const [paso, setPaso] = useState<Paso>(1)
  const [rubro, setRubro] = useState<Rubro | null>(rubroInicial)
  const [nombre, setNombre] = useState('')
  const [ciudad, setCiudad] = useState('')
  const [direccionCalle, setDireccionCalle] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [plan, setPlan] = useState<string>(planInicial ?? PLAN_POR_DEFECTO)
  const [error, setError] = useState<{ mensaje: string; campo?: string } | null>(null)
  const web = useDireccionWeb('', { ciudad, rubro: rubro ?? '' })
  const clientela = clientelaDelRubro(rubro)
  const cabeza = useRef<HTMLHeadingElement>(null)
  const primeraVez = useRef(true)

  // Al cambiar de paso: arriba de todo, con el foco en el título (para el lector de pantalla).
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false
      return
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
    cabeza.current?.focus({ preventScroll: true })
  }, [paso])

  // Si un paso marca un campo, se lleva el foco ahí.
  useEffect(() => {
    if (error?.campo) document.getElementById(`local-${error.campo}`)?.focus()
  }, [error])

  const marcado = (campo: string) => (error?.campo === campo ? true : undefined)
  const fallar = (mensaje: string, campo?: string) => setError({ mensaje, campo })
  /** Cuando se corrige el campo marcado, el aviso se va. */
  const corregido = (campo: string) => { if (error?.campo === campo) setError(null) }

  function cambiarNombre(valor: string) {
    setNombre(valor)
    web.desdeElNombre(valor)
    corregido('nombre')
  }

  function seguirAlPaso2() {
    if (!rubro) return fallar('Elegí el rubro de tu local.', 'rubro')
    if (nombre.trim().length < 2) return fallar('Poné el nombre de tu local.', 'nombre')
    if (ciudad.trim().length < 2) return fallar('Poné el barrio o la localidad.', 'ciudad')
    setError(null)
    setPaso(2)
  }

  function seguirAlPaso3() {
    const numeros = normalizarWhatsapp(whatsapp)
    if (direccionCalle.trim().length < 3) return fallar('Poné la dirección del local (calle y número).', 'direccion')
    if (!numeros) return fallar(`Poné el WhatsApp del local: ahí te escriben tus ${clientela.clientes}.`, 'whatsapp')
    const errorWsp = errorDeWhatsapp(numeros)
    if (errorWsp) return fallar(errorWsp, 'whatsapp')
    if (!esSlug(web.final)) return fallar('La dirección web va en minúsculas, números y guiones (entre 2 y 40).', 'slug')
    if (web.revisando) return fallar('Esperá un segundo: estamos revisando si la dirección está libre.', 'slug')
    if (web.ocupada) return fallar('Esa dirección no está disponible: elegí otra (abajo hay libres).', 'slug')
    if (!esPlanDeAlta(plan)) return fallar('Elegí con qué plan arrancás.', 'plan')
    setError(null)
    guardarBorradorEnElNavegador({
      nombre: nombre.trim(), slug: web.final, direccion: direccionCalle.trim(), ciudad: ciudad.trim(), whatsapp: numeros, rubro, plan,
    })
    setPaso(3)
  }

  const vista = (
    <VistaPrevia
      prefijo={prefijo}
      datos={{ rubro, nombre, ciudad, direccion: direccionCalle, whatsapp, slug: web.final }}
    />
  )
  const { etiqueta, titulo, bajada } = CABEZAS[paso]

  return (
    <section className="mx-auto max-w-5xl w-full px-4 sm:px-6 py-10 sm:py-14 grid lg:grid-cols-[minmax(0,1fr)_330px] lg:grid-rows-[auto_1fr] gap-x-14 gap-y-8 items-start">
      <div className="lg:col-start-1 lg:row-start-1 min-w-0">
        <p className="text-amber-400 text-xs font-semibold tracking-[0.2em] uppercase mb-3">{etiqueta}</p>
        <h1 ref={cabeza} tabIndex={-1} className="font-display text-[2rem] leading-[1.05] sm:text-5xl text-white tracking-tight outline-none">
          {titulo}
        </h1>
        <p className="text-zinc-300 text-base sm:text-lg leading-relaxed mt-4 max-w-xl">{bajada}</p>

        {error && <div className="mt-6"><Aviso>{error.mensaje}</Aviso></div>}

        {/* Cada paso es un formulario: Enter sigue. Lo revisa este archivo (noValidate), para decirlo en castellano. */}
        {paso === 1 && (
          <form id="alta-paso-1" noValidate onSubmit={(e) => { e.preventDefault(); seguirAlPaso2() }} className="mt-8 flex flex-col gap-6">
            <ElegirRubro rubro={rubro} onChange={(r) => { setRubro(r); if (error?.campo === 'rubro') setError(null) }} />
            <div>
              <label htmlFor="local-nombre" className={ETIQUETA}>Nombre del local</label>
              <input
                id="local-nombre" type="text" required minLength={2} maxLength={80} autoComplete="organization"
                value={nombre} onChange={(e) => cambiarNombre(e.target.value)} aria-invalid={marcado('nombre')}
                className={CAMPO} placeholder={EJEMPLO_DE_NOMBRE[rubro ?? 'barberia']}
              />
            </div>
            <div>
              <label htmlFor="local-ciudad" className={ETIQUETA}>Barrio o localidad</label>
              <input
                id="local-ciudad" type="text" required minLength={2} maxLength={80} autoComplete="address-level2"
                value={ciudad} onChange={(e) => { setCiudad(e.target.value); corregido('ciudad') }} aria-invalid={marcado('ciudad')}
                className={CAMPO} placeholder="Mataderos, CABA"
              />
            </div>
          </form>
        )}

        {paso === 2 && (
          <form noValidate onSubmit={(e) => { e.preventDefault(); seguirAlPaso3() }} className="mt-8 flex flex-col gap-6">
            <div className="grid sm:grid-cols-2 gap-5">
              <div className="sm:col-span-2">
                <label htmlFor="local-direccion" className={ETIQUETA}>Dirección del local</label>
                <input
                  id="local-direccion" type="text" required minLength={3} maxLength={120} autoComplete="street-address"
                  value={direccionCalle} onChange={(e) => { setDireccionCalle(e.target.value); corregido('direccion') }} aria-invalid={marcado('direccion')}
                  className={CAMPO} placeholder="Av. Alberdi 1234"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="local-whatsapp" className={ETIQUETA}>WhatsApp del local</label>
                <input
                  id="local-whatsapp" type="tel" required maxLength={30} autoComplete="tel" inputMode="tel"
                  value={whatsapp} onChange={(e) => { setWhatsapp(e.target.value); corregido('whatsapp') }} aria-invalid={marcado('whatsapp')}
                  aria-describedby="local-whatsapp-ayuda" className={CAMPO} placeholder="11 2345 6789"
                />
                <p id="local-whatsapp-ayuda" className={AYUDA}>Con el código de área. Ahí te escriben tus {clientela.clientes} desde tu página.</p>
              </div>
            </div>
            <DireccionWeb direccion={web} prefijo={prefijo} marcado={marcado('slug')} />
            <ElegirPlan
              planes={planes} plan={plan} onChange={(c) => { setPlan(c); corregido('plan') }} mostrarPrecios={mostrarPrecios}
              ayuda={`Los primeros ${DIAS_GRATIS} días son gratis con cualquier plan, sin tarjeta. Si después necesitás otro, lo cambiás sin perder nada.`}
            />
            <div className="flex flex-col-reverse sm:flex-row gap-3 border-t border-white/5 pt-6">
              <button type="button" onClick={() => { setError(null); setPaso(1) }} className={BOTON_VOLVER}>← Volver</button>
              <button type="submit" className={BOTON}>Seguir: crear mi cuenta</button>
            </div>
          </form>
        )}

        {paso === 3 && rubro && (
          <div className="mt-8 max-w-md">
            <CuentaForm
              plan={plan}
              rubro={rubro}
              borrador={{ nombre: nombre.trim(), slug: web.final, direccion: direccionCalle.trim(), ciudad: ciudad.trim(), whatsapp: normalizarWhatsapp(whatsapp) }}
              volver={() => setPaso(2)}
            />
          </div>
        )}
      </div>

      {/* La vista previa: en la compu, al costado y siempre a la vista; en el celu, abajo. */}
      <div className={`lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-6 ${paso === 1 ? '' : 'hidden lg:block'}`}>
        <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3 text-center">Así la ven tus {clientela.clientes}</p>
        {vista}
      </div>

      {paso === 1 && (
        <div className="lg:col-start-1 lg:row-start-2 flex flex-col gap-6">
          <button type="submit" form="alta-paso-1" className={`${BOTON} sm:self-start`}>Me gusta: seguir</button>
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
        </div>
      )}
    </section>
  )
}
