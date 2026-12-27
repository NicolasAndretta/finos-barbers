/**
 * src/components/producto/PaginaDelProducto.tsx — la página de Retoque.
 *
 * La misma página para "/" (todos los rubros) y para cada rubro (/para/unas,
 * /para/barberias...): cambia lo que dice arriba, los problemas y la demo que
 * se muestra primero (src/lib/producto-rubros.ts). Lo demás es igual.
 *
 * Hasta el 04/11/2026 "/" llevaba a Roble. Desde el 14/12/2026 habla de los 5
 * rubros, y el llamado principal es "Empezá gratis": el local se da de alta solo
 * (/empezar). Quien prefiere que se lo armen, sigue teniendo el WhatsApp.
 *
 * Lo que dice sale del relevamiento de la competencia y de las correcciones de
 * Nico (03/11): primero los problemas de todos los días, después cómo se
 * resuelven. Nada absoluto, nada comparativo, nada que el sistema no haga hoy.
 *
 * Los planes se leen de la tabla `planes` (getPlanes): qué trae cada uno y su
 * precio (en pesos, 0026) no se escriben acá. El precio se puede ocultar con
 * PRODUCTO.mostrarPrecios. Los 30 días gratis se ven siempre.
 */

import Link from 'next/link'
import { getPlanes, type Plan } from '@/lib/planes'
import { PRODUCTO, whatsappProducto } from '@/lib/producto'
import { rutaLocal, type Capacidad } from '@/lib/local-datos'
import { formatPrecio } from '@/lib/format'
import { clientelaDe, DEMOS, GENERAL, RUBROS_DEL_PRODUCTO, type Clientela, type EnfoqueDelProducto } from '@/lib/producto-rubros'

/** Cómo se dice cada cosa que trae un plan (lo que trae cada uno sale de la base). */
const loQueTrae = (c: Clientela): { capacidad: Capacidad; texto: string }[] => [
  { capacidad: 'cuentasProfesionales', texto: 'Cada profesional con su cuenta y su agenda' },
  { capacidad: 'senas', texto: 'Seña con Mercado Pago, directo a tu cuenta' },
  { capacidad: 'resenas', texto: `Reseñas de ${c.clientes} que fueron de verdad` },
  { capacidad: 'reportes', texto: 'Reportes: turnos, cancelados y los que no vinieron' },
  { capacidad: 'tienda', texto: 'Tienda con tus productos' },
  { capacidad: 'finanzas', texto: 'Caja e ingresos' },
  { capacidad: 'exportar', texto: `Tus turnos y ${c.clientes}, para descargar` },
]

/** Lo que traen todos los planes: no depende del plan, así que no está en la tabla. */
const EN_TODOS = [
  'Tu página, con tu logo y tu color',
  'Reserva online a cualquier hora',
  'Seña por transferencia',
  'Los horarios de cada profesional',
  'Turnos y calendario en tu panel',
]

function profesionales(plan: Plan): string {
  if (plan.maxProfesionales === null) return 'Profesionales sin límite'
  return plan.maxProfesionales === 1 ? '1 profesional' : `Hasta ${plan.maxProfesionales} profesionales`
}

/**
 * Un plan que trae lo mismo que el anterior y solo suma profesionales (el
 * Básico, sobre el Individual): eso es lo que suma, dicho como algo que trae.
 */
function masProfesionales(plan: Plan, anterior: Plan): string | null {
  if (plan.maxProfesionales === null || anterior.maxProfesionales === null) return null
  const mas = plan.maxProfesionales - anterior.maxProfesionales
  if (mas <= 0) return null
  return mas === 1 ? 'Un profesional más, con su agenda y sus horarios' : `${mas} profesionales más, cada uno con su agenda`
}

function Tilde() {
  return (
    <svg className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
    </svg>
  )
}

function Etiqueta({ children }: { children: React.ReactNode }) {
  return <p className="text-amber-400 text-xs font-semibold tracking-[0.2em] uppercase mb-3">{children}</p>
}

const BOTON_PRINCIPAL =
  'w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 px-7 py-4 text-base font-bold text-zinc-950 transition-colors shadow-lg shadow-amber-950/30'
const BOTON_SEGUNDO =
  'w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-7 py-4 text-base font-semibold text-white transition-colors'

/** Un celu con la captura de una demo, que lleva a ella. */
function CeluDeDemo({ demo, className = '', prioridad = false }: { demo: keyof typeof DEMOS; className?: string; prioridad?: boolean }) {
  const d = DEMOS[demo]
  return (
    <Link
      href={rutaLocal(d.slug)}
      aria-label={`Abrir la demo: ${d.nombre}, ${d.que}`}
      className={`relative block rounded-[2.4rem] border border-white/10 bg-zinc-900 px-2.5 pb-2.5 pt-7 shadow-2xl shadow-black/60 transition-transform hover:-translate-y-1 ${className}`}
    >
      <span className="absolute top-3 left-1/2 -translate-x-1/2 h-1.5 w-16 rounded-full bg-zinc-700" aria-hidden="true" />
      {/* Captura de la demo (public/producto): liviana y fija, no pasa por el optimizador. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={d.imagen}
        alt={d.alt}
        width={780}
        height={1688}
        className="block w-full h-auto rounded-[1.9rem]"
        {...(prioridad ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
      />
    </Link>
  )
}

export async function PaginaDelProducto({ enfoque = GENERAL }: { enfoque?: EnfoqueDelProducto }) {
  // Si la base no responde, la página igual se ve, sin la sección de planes.
  const planes = await getPlanes().catch(() => [] as Plan[])
  const esGeneral = enfoque.ruta === ''
  const conRubro = (extra: Record<string, string> = {}) => {
    const consulta = new URLSearchParams({ ...(enfoque.rubro ? { rubro: enfoque.rubro } : {}), ...extra })
    return `/empezar${consulta.size ? `?${consulta.toString()}` : ''}`
  }
  const whatsapp = whatsappProducto(`Hola! Quiero que me armen la página de ${PRODUCTO.nombre} para ${enfoque.tuLocal.replace(/^tu /, 'mi ')}.`)
  const c = clientelaDe(enfoque)
  const LO_QUE_TRAE = loQueTrae(c)
  const demoPrincipal = DEMOS[enfoque.demo]
  const otraDemo = DEMOS[enfoque.demo === 'roble' ? 'malva' : 'roble']
  // Arriba, en uñas, pestañas y estética se ve solo Malva (26/12/2026): una barbería al lado
  // confundía. En la general, barberías y peluquerías, Roble adelante y Malva atrás.
  const conOtraDemoArriba = enfoque.demo === 'roble'
  // El precio arriba (26/12/2026): el más barato de la tabla `planes`, no un número escrito acá.
  const desde = PRODUCTO.mostrarPrecios && planes.length ? Math.min(...planes.map((p) => p.precio)) : null

  const llamados = (
    <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
      <Link href={conRubro()} className={BOTON_PRINCIPAL}>Empezá gratis</Link>
      <Link href={rutaLocal(demoPrincipal.slug)} className={BOTON_SEGUNDO}>Mirá la demo</Link>
    </div>
  )

  return (
    <>
      {/* ── Arriba: qué es y el gancho ─────────────────────────── */}
      <section className="relative overflow-hidden texture-grain">
        <div className="absolute inset-0 bg-hero-glow pointer-events-none" />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-16 sm:pt-20 sm:pb-24 grid lg:grid-cols-[1.15fr_0.85fr] gap-12 lg:gap-10 items-center">
          <div className="flex flex-col items-start gap-6">
            <h1 className="inline-flex items-center gap-2 px-3 py-1 rounded-2xl border border-amber-400/30 bg-amber-400/5 text-xs text-amber-200 font-medium tracking-wide">
              <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
              {enfoque.h1}
            </h1>
            <p className="font-display text-[2.6rem] leading-[0.98] sm:text-6xl lg:text-[4.2rem] text-white tracking-tight">
              Que tus {c.clientes} <span className="text-wood-gradient">reserven {c.solos}</span>.
            </p>
            <p className="text-zinc-300 text-base sm:text-lg leading-relaxed max-w-xl">{enfoque.bajada}</p>
            {desde !== null && (
              <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-zinc-300">
                {/* Los espacios de verdad, para que el lector de pantalla no lo lea todo junto. */}
                <span className="text-base">Desde</span>{' '}
                <span className="font-display text-4xl sm:text-5xl text-white leading-none whitespace-nowrap">{formatPrecio(desde)}</span>{' '}
                <span className="text-base">por mes</span>
              </p>
            )}
            {llamados}
            <p className="text-sm text-zinc-300 leading-relaxed max-w-md border-l-2 border-amber-400/60 pl-3">
              <span className="text-white font-semibold">30 días gratis, sin tarjeta.</span> Tu página queda andando hoy, con tu
              propia dirección.{' '}
              {planes.length > 0 && (
                <Link href="#planes" className="text-white font-semibold underline underline-offset-2 hover:text-zinc-300 whitespace-nowrap">
                  Ver los planes
                </Link>
              )}
            </p>
            {esGeneral && (
              <nav aria-label="Rubros" className="flex flex-wrap gap-2 pt-1">
                {RUBROS_DEL_PRODUCTO.map((r) => (
                  <Link
                    key={r.ruta}
                    href={`/para/${r.ruta}`}
                    className="rounded-full border border-white/10 bg-white/5 hover:bg-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-colors"
                  >
                    {r.nombre}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          {/* Las demos de verdad, en un celu: lo que ven tus clientes. */}
          <div className="relative mx-auto w-full max-w-[300px] sm:max-w-[360px] lg:max-w-none">
            <div className="absolute -inset-10 bg-amber-500/10 blur-[80px] rounded-full pointer-events-none" aria-hidden="true" />
            <div className="relative flex items-start justify-center">
              <CeluDeDemo demo={enfoque.demo} prioridad className="w-[62%] max-w-[270px] z-10" />
              {conOtraDemoArriba && (
                <CeluDeDemo demo={otraDemo.slug as keyof typeof DEMOS} className="w-[52%] max-w-[230px] -ml-[14%] mt-12 opacity-90" />
              )}
            </div>
            <p className="relative text-center text-xs text-zinc-400 mt-4">
              {conOtraDemoArriba ? (
                <>
                  {demoPrincipal.nombre} y {otraDemo.nombre}, dos locales de muestra. <span className="text-amber-400">Tocalos y recorrelos.</span>
                </>
              ) : (
                <>
                  {demoPrincipal.nombre}, {demoPrincipal.que}. <span className="text-amber-400">Tocalo y recorrelo.</span>
                </>
              )}
            </p>
          </div>
        </div>
      </section>

      {/* ── Los problemas de todos los días ─────────────────────── */}
      <section className="border-y border-white/5 bg-wood-texture">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20">
          <div className="max-w-2xl mb-10">
            <Etiqueta>El día a día</Etiqueta>
            <h2 className="font-display text-3xl sm:text-4xl text-white leading-tight">{enfoque.entreTurnos}</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-4 sm:gap-5">
            {enfoque.problemas.map((c) => (
              <article key={c.titulo} className="rounded-2xl bg-zinc-950/70 border border-white/5 p-6 flex flex-col gap-4">
                <h3 className="text-lg font-bold text-white">{c.titulo}</h3>
                <p className="text-zinc-400 text-sm leading-relaxed">{c.problema}</p>
                <div className="mt-auto pt-4 border-t border-white/5 flex gap-2.5">
                  <Tilde />
                  <p className="text-zinc-200 text-sm leading-relaxed">{c.solucion}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── No es un calendario: es la página de tu local ───────── */}
      <section className="mx-auto max-w-6xl w-full px-4 sm:px-6 py-16 sm:py-24">
        <div className="max-w-2xl mb-10">
          <Etiqueta>Tu página</Etiqueta>
          <h2 className="font-display text-3xl sm:text-4xl text-white leading-tight">
            No es un calendario: es la página de {enfoque.tuLocal}
          </h2>
          <p className="text-zinc-400 mt-4 leading-relaxed">
            Una dirección para compartir, con tu nombre y tu marca. Ahí tus {c.clientes} ven todo y reservan.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {[
            { titulo: 'Tus servicios y precios', texto: 'Cada servicio con lo que dura y lo que sale. Lo cambiás vos desde el panel.' },
            { titulo: 'Tu equipo y sus horarios', texto: `Cada ${enfoque.profesional} con sus días y sus horas. ${c.elCliente} elige con quién atenderse.` },
            { titulo: 'La seña', texto: 'Por transferencia en todos los planes. Con Mercado Pago, la plata va directo a tu cuenta.' },
            { titulo: 'Reseñas de verdad', texto: 'Solo puede dejar una reseña quien tuvo un turno. Vos podés ocultarlas, no inventarlas.' },
            { titulo: 'Tu logo y tu color', texto: `Subís tu logo y elegís el color de tu página. Se ve como ${enfoque.tuLocal}, no como un sistema.` },
            { titulo: 'Tienda y caja', texto: 'En el plan Premium: tus productos a la vista y la caja del local en el mismo panel.' },
          ].map((c) => (
            <div key={c.titulo} className="rounded-2xl bg-zinc-900/40 border border-white/5 p-6 hover:border-amber-400/30 transition-colors">
              <h3 className="text-base font-bold text-white">{c.titulo}</h3>
              <p className="text-zinc-400 text-sm mt-2 leading-relaxed">{c.texto}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Las demos, en vivo ──────────────────────────────────── */}
      <section className="mx-auto max-w-6xl w-full px-4 sm:px-6 pb-16 sm:pb-24">
        <div className="mb-6">
          <Etiqueta>Las demos, en vivo</Etiqueta>
          <h2 className="font-display text-2xl sm:text-3xl text-white leading-tight">Recorré dos locales de muestra</h2>
          <p className="text-zinc-300 mt-3 leading-relaxed max-w-2xl">
            Mirá los servicios y el equipo, y probá reservar un turno. Son muestras: no se cobra nada ni se le avisa a nadie.
          </p>
        </div>
        <div className="grid md:grid-cols-2 gap-4 sm:gap-5">
          {[demoPrincipal, otraDemo].map((d) => (
            <div key={d.slug} className="rounded-3xl border border-amber-400/20 bg-wood-texture px-6 py-8 sm:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <h3 className="text-xl font-extrabold text-white">{d.nombre}, {d.que}</h3>
                <p className="text-zinc-300 text-sm mt-2 leading-relaxed">{d.detalle}</p>
              </div>
              <Link
                href={rutaLocal(d.slug)}
                className="shrink-0 inline-flex items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 px-6 py-3.5 text-sm font-bold text-zinc-950 transition-colors"
              >
                Abrir {d.nombre}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* ── Cómo arrancás: hoy mismo, solo ──────────────────────── */}
      <section id="como-funciona" className="border-y border-white/5 bg-zinc-900/30 scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-24">
          <div className="max-w-2xl mb-10">
            <Etiqueta>Cómo arrancás</Etiqueta>
            <h2 className="font-display text-3xl sm:text-4xl text-white leading-tight">Tu página, andando en unos minutos</h2>
            <p className="text-zinc-400 mt-4 leading-relaxed">
              Sin instalar nada y sin tarjeta. Los primeros 30 días son gratis.
            </p>
          </div>
          <ol className="grid md:grid-cols-3 gap-4 sm:gap-5">
            {[
              {
                titulo: 'Armá tu página',
                texto: 'Elegí tu rubro y poné el nombre de tu local: la ves al instante, antes de crear una cuenta. Arranca con los servicios típicos de tu rubro y un horario de base.',
              },
              {
                titulo: 'Creá tu cuenta para guardarla',
                texto: 'Con tu mail. Te mandamos un link para confirmarlo y la publicás con un toque.',
              },
              {
                titulo: 'Compartí tu link',
                texto: 'Tu página queda andando en tu propia dirección. Ajustás precios, horarios y tu logo desde el panel.',
              },
            ].map((paso, i) => (
              <li key={paso.titulo} className="rounded-2xl bg-zinc-950/60 border border-white/5 p-6">
                <p className="font-display text-3xl text-amber-400/80" aria-hidden="true">0{i + 1}</p>
                <h3 className="text-lg font-bold text-white mt-3">{paso.titulo}</h3>
                <p className="text-zinc-400 text-sm mt-2 leading-relaxed">{paso.texto}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-4">
            <Link href={conRubro()} className={BOTON_PRINCIPAL}>Empezá gratis</Link>
            {whatsapp && (
              <p className="text-sm text-zinc-400 leading-relaxed">
                ¿Preferís que te la armemos nosotros?{' '}
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="text-white font-semibold underline underline-offset-2 hover:text-zinc-300">
                  Escribinos por WhatsApp
                </a>
                .
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ── Los planes (de la tabla `planes`) ───────────────────── */}
      {planes.length > 0 && (
        <section id="planes" className="mx-auto max-w-6xl w-full px-4 sm:px-6 py-16 sm:py-24 scroll-mt-20">
          <div className="max-w-2xl mb-10">
            <Etiqueta>Planes</Etiqueta>
            <h2 className="font-display text-3xl sm:text-4xl text-white leading-tight">Elegí según {enfoque.tuLocal}</h2>
            <p className="text-zinc-400 mt-4 leading-relaxed">
              <span className="text-white font-semibold">Los primeros 30 días son gratis, con cualquier plan y sin tarjeta.</span>{' '}
              Si después necesitás más, cambiás de plan sin perder nada.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 items-stretch">
            {planes.map((plan, i) => {
              const anterior = planes[i - 1]
              const suma = LO_QUE_TRAE.filter((c) => plan[c.capacidad] && !(anterior && anterior[c.capacidad]))
              return (
                <article key={plan.codigo} className="rounded-2xl bg-zinc-900/50 border border-white/10 p-6 lg:p-5 xl:p-6 flex flex-col">
                  <h3 className="text-xl font-extrabold text-white">{plan.nombre}</h3>
                  {PRODUCTO.mostrarPrecios && (
                    <p className="mt-3 flex flex-wrap items-baseline gap-x-1.5">
                      <span className="font-display text-4xl lg:text-3xl xl:text-4xl text-amber-400 whitespace-nowrap">{formatPrecio(plan.precio)}</span>
                      <span className="text-zinc-400 text-sm whitespace-nowrap">por mes</span>
                    </p>
                  )}
                  <p className="text-sm text-zinc-300 font-semibold mt-4">{profesionales(plan)}</p>
                  <div className="mt-5 pt-5 border-t border-white/5 flex-1">
                    <p className="text-xs uppercase tracking-[0.15em] text-zinc-400 font-semibold mb-3">
                      {anterior ? `Todo lo del ${anterior.nombre}, más:` : 'Trae:'}
                    </p>
                    <ul className="flex flex-col gap-2.5">
                      {(anterior ? [] : EN_TODOS).concat(suma.map((c) => c.texto), anterior && !suma.length ? [masProfesionales(plan, anterior)].filter((x): x is string => !!x) : []).map((texto) => (
                        <li key={texto} className="flex gap-2.5 text-sm text-zinc-200 leading-snug">
                          <Tilde />
                          <span>{texto}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    href={conRubro({ plan: plan.codigo })}
                    className="mt-6 inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors"
                  >
                    Empezá con el {plan.nombre}
                  </Link>
                </article>
              )
            })}
          </div>
          <p className="text-zinc-400 text-sm mt-6 leading-relaxed max-w-2xl">
            {PRODUCTO.mostrarPrecios && (
              <>
                Precio de lanzamiento, por mes. <span className="text-zinc-200 font-semibold">Pagando el año, pagás 10 meses y usás 12.</span>{' '}
              </>
            )}
            Se paga por transferencia o con Mercado Pago. Los turnos y {c.losClientes} son tuyos: los descargás cuando quieras desde tu
            panel.
          </p>
        </section>
      )}

      {/* ── Preguntas frecuentes ────────────────────────────────── */}
      <section id="preguntas" className="border-t border-white/5 bg-zinc-900/30 scroll-mt-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 py-16 sm:py-24">
          <Etiqueta>Preguntas</Etiqueta>
          <h2 className="font-display text-3xl sm:text-4xl text-white leading-tight mb-8">Lo que todos preguntan</h2>
          <div className="flex flex-col gap-3">
            {[
              {
                p: `¿Mis ${c.clientes} tienen que bajar una app?`,
                r: 'No. Reservan desde el navegador del celu, con el link de tu página, y no necesitan crear una cuenta: dejan su nombre, su WhatsApp y su mail.',
              },
              {
                p: '¿Cuánto tardo en tenerla andando?',
                r: 'Unos minutos: elegís tu rubro, ponés el nombre de tu local, dónde queda y tu WhatsApp, y la ves antes de crear la cuenta. Confirmás tu mail y tu página ya toma turnos. Después ajustás servicios, precios y horarios desde tu panel.',
              },
              {
                p: '¿Cobran comisión por turno?',
                r: 'No. Pagás el plan por mes. Si cobrás la seña con Mercado Pago, la plata va a tu cuenta y Mercado Pago cobra su comisión, como en cualquier cobro.',
              },
              {
                p: '¿Cómo pago el plan?',
                r: 'Los primeros 30 días son gratis, sin tarjeta. Después pagás por mes, por transferencia o con un link de Mercado Pago si querés usar tarjeta. Pagando el año, pagás 10 meses y usás 12.',
              },
              {
                p: '¿Cómo cobro la seña?',
                r: `Por transferencia, en todos los planes: ${c.tuCliente} ve tu alias y vos marcás la seña como recibida. Con Mercado Pago (desde el plan Pro), se paga al reservar y queda registrada sola.`,
              },
              {
                p: `¿Sirve si somos ${c.varios}?`,
                r: planes.length
                  ? `Sí, ${c.cadaUno} con sus horarios. ${planes.map((pl) => `${pl.nombre}: ${profesionales(pl).toLowerCase()}`).join('. ')}.`
                  : `Sí, ${c.cadaUno} con sus horarios.`,
              },
              {
                p: '¿Puedo pasar los turnos que ya tengo?',
                r: 'Sí. Los que ya tenés se cargan desde el panel, y los nuevos entran solos.',
              },
              {
                p: '¿Puedo poner mi logo?',
                r: 'Sí, en todos los planes. Subís tu logo y elegís el color de tu página.',
              },
              {
                p: '¿Qué pasa si dejo de pagar?',
                r: `Unos días antes de que venza te avisamos. Si a los 5 días de vencido no está pago, tu página se pausa: tus ${c.clientes} ven un aviso y no pueden reservar. No se borra nada, y vuelve apenas pagás.`,
              },
              {
                p: '¿Puedo dar de baja cuando quiera?',
                r: 'Sí. Lo pedís desde el «Botón de baja», al pie de esta página, por el mismo medio por el que contrataste o escribiéndonos.',
              },
            ].map((f) => (
              <details key={f.p} className="group rounded-2xl bg-zinc-950/60 border border-white/5 open:border-amber-400/25">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-4 px-5 py-4 text-white font-semibold [&::-webkit-details-marker]:hidden">
                  <span>{f.p}</span>
                  <span className="text-amber-400 text-xl leading-none transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="px-5 pb-5 -mt-1 text-zinc-400 text-sm leading-relaxed">{f.r}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── Los otros rubros (en la página de cada uno) ─────────── */}
      {!esGeneral && (
        <section className="mx-auto max-w-6xl w-full px-4 sm:px-6 pt-16 sm:pt-20">
          <p className="text-sm text-zinc-400">
            {PRODUCTO.nombre} también es para:{' '}
            {RUBROS_DEL_PRODUCTO.filter((r) => r.ruta !== enfoque.ruta).map((r, i, todos) => (
              <span key={r.ruta}>
                <Link href={`/para/${r.ruta}`} className="text-zinc-200 font-semibold underline underline-offset-2 hover:text-white">
                  {r.nombre.toLowerCase()}
                </Link>
                {i < todos.length - 2 ? ', ' : i === todos.length - 2 ? ' y ' : '.'}
              </span>
            ))}
          </p>
        </section>
      )}

      {/* ── Cierre: el gancho otra vez ──────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero-glow pointer-events-none" />
        <div className="relative mx-auto max-w-3xl px-4 sm:px-6 py-16 sm:py-24 text-center flex flex-col items-center gap-6">
          <h2 className="font-display text-3xl sm:text-5xl text-white leading-tight">
            Creá la página de <span className="text-wood-gradient">{enfoque.tuLocal}</span> hoy
          </h2>
          <p className="text-zinc-300 leading-relaxed max-w-xl">Gratis por 30 días, sin tarjeta. Si no seguís, no pagás nada.</p>
          {llamados}
        </div>
      </section>
    </>
  )
}
