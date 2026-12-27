'use client'

/**
 * El último paso del alta: publicar el local (crearMiLocal).
 *
 * Desde el 26/12/2026 casi siempre llega lleno, con lo que se cargó en /empezar
 * antes de la cuenta: entonces se ve un resumen con la vista previa y un solo
 * botón, "Publicar mi página", y "Cambiar algo" abre el formulario. Si no llega
 * todo (una cuenta de antes, o entró con una cuenta que ya tenía), el formulario
 * de siempre, con lo que haya guardado este navegador. La dirección web se revisa
 * otra vez al abrir: alguien pudo haberla tomado mientras se confirmaba el mail.
 *
 * Lo revisa todo la acción, y después la base. Se manda con onSubmit (no con
 * action): así un error no vacía lo que ya se escribió.
 */

import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { crearMiLocal, type EstadoLocalAlta } from '@/app/actions/alta'
import { RUBROS } from '@/lib/plantillas'
import { borradorCompleto, DIAS_GRATIS, type BorradorDelLocal, type PlanParaElegir } from '@/lib/alta'
import { formatearWhatsapp } from '@/lib/local-datos'
import { normalizarWhatsapp } from '@/lib/contacto'
import { formatPrecio } from '@/lib/format'
import { Spinner } from '@/components/ui/Spinner'
import type { Rubro } from '@/lib/rubros'
import { clientelaDelRubro } from '@/lib/producto-rubros'
import { VistaPrevia } from '../VistaPrevia'
import {
  AYUDA, Aviso, CAMPO, DireccionWeb, EJEMPLO_DE_NOMBRE, ETIQUETA, ElegirPlan, ElegirRubro,
  leerBorradorDelNavegador, useDireccionWeb,
} from '../campos'

export function LocalForm({ planes, mostrarPrecios, planInicial, rubroInicial, borrador, prefijo }: {
  planes: PlanParaElegir[]
  mostrarPrecios: boolean
  planInicial: string
  rubroInicial: Rubro | null
  /** Lo que se cargó antes de crear la cuenta (viene en la cuenta), o null. */
  borrador: BorradorDelLocal | null
  prefijo: string
}) {
  const [estado, crear, creando] = useActionState(crearMiLocal, {} as EstadoLocalAlta)
  const [rubro, setRubro] = useState<Rubro | null>(rubroInicial)
  const clientela = clientelaDelRubro(rubro)
  const [nombre, setNombre] = useState(borrador?.nombre ?? '')
  const [direccion, setDireccion] = useState(borrador?.direccion ?? '')
  const [ciudad, setCiudad] = useState(borrador?.ciudad ?? '')
  const [whatsapp, setWhatsapp] = useState(borrador?.whatsapp ?? '')
  const [plan, setPlan] = useState(planInicial)
  const [conBorrador, setConBorrador] = useState(Boolean(borrador?.nombre))
  const [editando, setEditando] = useState(!(borrador && rubroInicial && borradorCompleto(borrador)))
  const web = useDireccionWeb(borrador?.slug ?? '', { ciudad, rubro: rubro ?? '' })

  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
  useEffect(() => {
    // Sin borrador en la cuenta: lo que haya guardado este navegador en /empezar (por
    // ejemplo, si ya tenía cuenta y tuvo que entrar). Va acá y no al dibujar: el servidor
    // no ve el navegador.
    if (!borrador?.nombre) {
      const guardado = leerBorradorDelNavegador()
      if (guardado?.nombre) {
        setNombre(guardado.nombre)
        setDireccion(guardado.direccion)
        setCiudad(guardado.ciudad)
        setWhatsapp(guardado.whatsapp)
        if (guardado.rubro) setRubro(guardado.rubro)
        if (guardado.plan) setPlan(guardado.plan)
        setConBorrador(true)
        if (guardado.slug) web.cambiar(guardado.slug)
        if (guardado.rubro && borradorCompleto(guardado)) setEditando(false)
        return
      }
    }
    // La dirección se revisa otra vez: pudo ocuparse mientras se confirmaba el mail.
    if (borrador?.slug) web.revisarAhora()
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  // Si la acción marca un campo, el formulario se abre (mostrarCampos) y el foco va ahí.
  useEffect(() => {
    if (estado.campo) document.getElementById(`local-${estado.campo}`)?.focus()
  }, [estado])

  function cambiarNombre(valor: string) {
    setNombre(valor)
    web.desdeElNombre(valor)
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const datos = new FormData(e.currentTarget)
    startTransition(() => crear(datos))
  }

  const marcado = (campo: string) => (estado.campo === campo ? true : undefined)
  // Con el resumen a la vista, el formulario igual está (escondido): es lo que se manda.
  const mostrarCampos = editando || web.ocupada || Boolean(estado.campo)
  const elPlan = planes.find((p) => p.codigo === plan)
  const nombreDelRubro = RUBROS.find((r) => r.valor === rubro)?.nombre ?? ''

  return (
    <section className="mx-auto max-w-5xl w-full px-4 sm:px-6 py-10 sm:py-14 grid lg:grid-cols-[minmax(0,1fr)_330px] gap-x-14 gap-y-10 items-start">
      <div className="min-w-0">
        <p className="text-amber-400 text-xs font-semibold tracking-[0.2em] uppercase mb-3">
          {conBorrador ? 'Último paso · Publicá tu página' : 'Tu local'}
        </p>
        <h1 className="font-display text-[2rem] leading-[1.05] sm:text-5xl text-white tracking-tight">
          {conBorrador ? 'Tu página está lista para publicar' : 'Contanos de tu local'}
        </h1>
        <p className="text-zinc-300 text-base sm:text-lg leading-relaxed mt-4 max-w-2xl">
          {conBorrador
            ? `Tu cuenta ya está. Revisá que esté todo bien y publicala: queda andando en tu dirección, con ${DIAS_GRATIS} días gratis.`
            : `Con esto armamos tu página. Arranca con los servicios típicos de tu rubro y un horario de lunes a sábado de 10 a 20: después los cambiás desde tu panel. Los primeros ${DIAS_GRATIS} días son gratis.`}
        </p>

        <form onSubmit={enviar} noValidate={!mostrarCampos} className="relative mt-8 flex flex-col gap-8">
          {/* El campo trampa: no se ve ni se puede tocar con el teclado. Una persona lo deja vacío. */}
          <div className="absolute -left-[9999px] top-0 h-px w-px overflow-hidden" aria-hidden="true">
            <label htmlFor="local-sitio">No completes este campo</label>
            <input id="local-sitio" name="sitio" type="text" tabIndex={-1} autoComplete="off" />
          </div>

          {estado.error && <Aviso>{estado.error}</Aviso>}
          {!editando && web.ocupada && (
            <Aviso>La dirección {prefijo}{web.final} ya no está libre: elegí otra (abajo hay libres) y publicala.</Aviso>
          )}

          {/* ── El resumen: lo que se cargó antes de la cuenta ── */}
          {!mostrarCampos && (
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 sm:p-6">
              <dl className="grid gap-4 sm:grid-cols-2 text-sm">
                {[
                  ['Tu página', `${prefijo}${web.final}`],
                  ['El local', [nombre, nombreDelRubro].filter(Boolean).join(' · ')],
                  ['Dónde queda', [direccion, ciudad].filter(Boolean).join(', ')],
                  ['WhatsApp', formatearWhatsapp(normalizarWhatsapp(whatsapp))],
                  ...(elPlan ? [['Plan', `${elPlan.nombre}${mostrarPrecios ? ` · ${formatPrecio(elPlan.precio)} por mes` : ''}, gratis los primeros ${DIAS_GRATIS} días`]] : []),
                ].map(([titulo, valor]) => (
                  <div key={titulo} className="min-w-0">
                    <dt className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">{titulo}</dt>
                    <dd className="mt-1 text-white font-semibold break-words">{valor}</dd>
                  </div>
                ))}
              </dl>
              <button
                type="button" onClick={() => setEditando(true)}
                className="mt-5 inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
              >
                Cambiar algo
              </button>
            </div>
          )}

          {/* ── El formulario (escondido mientras se ve el resumen) ── */}
          <div className={mostrarCampos ? 'flex flex-col gap-8' : 'hidden'}>
            <ElegirRubro rubro={rubro} onChange={setRubro} />

            <div className="flex flex-col gap-5">
              <div>
                <label htmlFor="local-nombre" className={ETIQUETA}>Nombre del local</label>
                <input
                  id="local-nombre" name="nombre" type="text" required minLength={2} maxLength={80} autoComplete="organization"
                  value={nombre} onChange={(e) => cambiarNombre(e.target.value)} aria-invalid={marcado('nombre')}
                  className={CAMPO} placeholder={EJEMPLO_DE_NOMBRE[rubro ?? 'barberia']}
                />
              </div>
              <DireccionWeb direccion={web} prefijo={prefijo} marcado={marcado('slug')} />
            </div>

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
                <p id="local-whatsapp-ayuda" className={AYUDA}>Con el código de área. Ahí te escriben tus {clientela.clientes} desde tu página.</p>
              </div>
            </div>

            <ElegirPlan
              planes={planes} plan={plan} onChange={setPlan} mostrarPrecios={mostrarPrecios}
              ayuda={
                <>
                  Los primeros {DIAS_GRATIS} días son gratis con cualquier plan, sin tarjeta. Si después necesitás otro, lo cambiás
                  sin perder nada.{' '}
                  <Link href="/#planes" target="_blank" className="text-zinc-300 hover:text-white underline underline-offset-2">
                    Qué trae cada uno
                  </Link>
                </>
              }
            />
          </div>
          {/* Si la base no devolvió los planes, el plan elegido igual viaja (la acción lo revisa). */}
          {planes.length === 0 && <input type="hidden" name="plan" value={plan} />}

          <div className="flex flex-col gap-4 border-t border-white/5 pt-6">
            <button
              type="submit" disabled={creando}
              className="w-full sm:w-auto sm:self-start inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 px-8 py-4 text-base font-bold text-zinc-950 transition-colors disabled:opacity-60"
            >
              {creando && <Spinner className="h-4 w-4 text-zinc-950" />}
              {creando ? 'Publicando tu página…' : 'Publicar mi página'}
            </button>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
              Al publicar tu local aceptás los{' '}
              <Link href="/terminos" target="_blank" className="text-zinc-300 hover:text-white underline underline-offset-2">términos y condiciones</Link>:
              {' '}los primeros {DIAS_GRATIS} días son gratis y después el plan se paga por mes. Si no seguís, tu página se pausa y no
              pagás nada.
            </p>
          </div>
        </form>
      </div>

      {/* La vista previa: en la compu, al costado; en el celu, abajo. */}
      <div className="lg:sticky lg:top-6">
        <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3 text-center">Así la ven tus {clientela.clientes}</p>
        <VistaPrevia prefijo={prefijo} datos={{ rubro, nombre, ciudad, direccion, whatsapp, slug: web.final }} />
      </div>
    </section>
  )
}
