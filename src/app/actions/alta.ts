'use server'

/**
 * src/app/actions/alta.ts
 *
 * El alta sola de un local (14/12/2026): alguien que llega por Google crea su
 * cuenta, carga su local y su página queda andando en retoque.com.ar/su-nombre,
 * con los 30 días gratis desde ese momento. Sin el equipo de por medio.
 * /plataforma/nuevo sigue igual: el equipo sigue armando muestras desde ahí.
 *
 * Desde el 26/12/2026 el alta arranca por el local: en /empezar el dueño ve cómo
 * queda su página antes de crear la cuenta (la vista previa se arma en el
 * navegador, sin la base). Recién al final crea la cuenta para guardarla.
 *
 * Tres pasos:
 *   - crearCuentaParaAlta: la cuenta, con el mail verificado (Supabase manda el
 *     link). La cuenta lleva la marca `alta` y el borrador del local (lo que
 *     escribió antes): al confirmar, /auth/callback la manda a /empezar/local,
 *     que lo muestra listo para publicar (la plantilla del mail de Supabase no
 *     lleva la dirección de vuelta, por eso va en la cuenta). El borrador es
 *     solo para no volver a escribirlo: no se le cree nada.
 *   - seguirDespuesDeConfirmar: si confirmó el mail en otro celu (o el mail se
 *     abrió en otro navegador), entra acá con lo que ya escribió y sigue.
 *   - revisarDireccion: si la dirección web que eligió está libre, y si no,
 *     otras parecidas que sí.
 *   - crearMiLocal: el local, con la plantilla de su rubro y el horario de base.
 *     Avisa al equipo por mail (AVISOS_MAIL), que lo puede pausar desde
 *     /plataforma si es trucho.
 *
 * Los frenos contra robots, como en solicitudes.ts: un campo trampa, un tope
 * por conexión, y la base, que revisa todo otra vez (el mail verificado, un
 * local por cuenta y no más de 20 altas por día entre todos). Las funciones de
 * la base las puede llamar solo el servidor: así el tope por conexión no se
 * puede saltear llamándolas a mano.
 */

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient, createServiceClient } from '@/lib/supabase'
import { getUser } from '@/lib/auth'
import { DEMASIADOS_INTENTOS, permitirPorConexion } from '@/lib/limite'
import { urlPublica } from '@/lib/sitio'
import { refrescarLocales } from '@/lib/refrescar'
import { errorDeAuth, MENSAJES_AUTH } from '@/lib/errores-auth'
import { esRubro, PLANTILLAS, slugDe } from '@/lib/plantillas'
import { errorDeWhatsapp, normalizarWhatsapp } from '@/lib/contacto'
import { esPlanDeAlta, leerBorrador, type EstadoDireccion } from '@/lib/alta'
import { sendAvisoAlta } from '@/lib/resend'
import { esSlug } from '@/lib/local-datos'
import { palabrasDe } from '@/lib/rubros'

const texto = (formData: FormData, campo: string, max = 200) =>
  ((formData.get(campo) as string | null) ?? '').trim().slice(0, max)

const ERROR_GENERAL = 'No pudimos seguir. Probá de nuevo en un momento, o escribinos.'

// ─── 1. La cuenta ────────────────────────────────────────────────────────────

export type EstadoCuentaAlta = {
  error?: string
  /** El mail ya tenía cuenta: se ofrece entrar con ella. */
  yaTieneCuenta?: boolean
  /** Salió el mail para confirmar la cuenta: a qué casilla (la que escribió la persona). */
  enviadoA?: string
}

export async function crearCuentaParaAlta(_prev: EstadoCuentaAlta, formData: FormData): Promise<EstadoCuentaAlta> {
  // El campo trampa: está en el formulario pero no se ve. Una persona no lo
  // completa; un robot que llena todo, sí.
  if (texto(formData, 'sitio')) return { error: ERROR_GENERAL }

  const nombre = texto(formData, 'nombre', 60)
  const apellido = texto(formData, 'apellido', 60)
  const email = texto(formData, 'email', 200).toLowerCase()
  const password = ((formData.get('password') as string | null) ?? '').slice(0, 200)
  const planRaw = formData.get('plan')
  const rubroRaw = formData.get('rubro')
  // Lo que escribió del local antes de crear la cuenta (26/12/2026). Se limpia y se guarda en la
  // cuenta para no volver a pedirlo: el alta lo revisa todo otra vez.
  const borrador = leerBorrador({
    nombre: texto(formData, 'local_nombre', 80),
    slug: texto(formData, 'local_slug', 40),
    direccion: texto(formData, 'local_direccion', 120),
    ciudad: texto(formData, 'local_ciudad', 80),
    whatsapp: normalizarWhatsapp(texto(formData, 'local_whatsapp', 30)),
  })
  if (borrador.slug && !esSlug(borrador.slug)) borrador.slug = ''

  if (nombre.length < 2 || apellido.length < 2) return { error: 'Poné tu nombre y tu apellido.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: MENSAJES_AUTH.mailInvalido }
  if (password.length < 8) return { error: 'La contraseña tiene que tener al menos 8 caracteres.' }

  if (!(await permitirPorConexion('alta-cuenta', 5, 60 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }

  const appUrl = urlPublica() ?? 'http://localhost:3000'
  let conSesion = false
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${appUrl}/auth/callback`,
        data: {
          nombre,
          apellido,
          // Se está dando de alta un local: al confirmar el mail sigue con los datos del local.
          alta: true,
          // Lo que eligió antes de llegar (el plan de la tarjeta, el rubro de su página): el
          // paso del local los deja elegidos. Solo son una ayuda: el alta revisa todo otra vez.
          ...(esPlanDeAlta(planRaw) ? { plan: planRaw } : {}),
          ...(esRubro(rubroRaw) ? { rubro: rubroRaw } : {}),
          ...(borrador.nombre ? { borrador } : {}),
        },
      },
    })
    if (error) return { error: errorDeAuth(error, 'registrarse') }
    if (!data.user) return { error: ERROR_GENERAL }
    // Con la confirmación por mail prendida, Supabase no avisa que el mail ya
    // tiene cuenta: devuelve una cuenta sin identidades y no manda nada.
    if (data.user.identities && data.user.identities.length === 0) {
      return { error: MENSAJES_AUTH.yaRegistrado, yaTieneCuenta: true }
    }
    conSesion = Boolean(data.session)
  } catch (err) {
    console.error('[alta] No se pudo crear la cuenta:', err instanceof Error ? err.message : err)
    return { error: errorDeAuth(null, 'registrarse') }
  }

  // Sin confirmación por mail (en la PC), la sesión ya está: sigue derecho.
  if (conSesion) redirect('/empezar/local')
  return { enviadoA: email }
}

/**
 * Ya confirmó el mail, pero en otro lado (el mail se abrió en otro celu o en el navegador de la
 * app del mail): entra acá con el mail y la contraseña que acaba de escribir, y sigue con su
 * local. Es lo mismo que entrar por /login, con su propio tope.
 */
export async function seguirDespuesDeConfirmar(_prev: EstadoCuentaAlta, formData: FormData): Promise<EstadoCuentaAlta> {
  const email = texto(formData, 'email', 200).toLowerCase()
  const password = ((formData.get('password') as string | null) ?? '').slice(0, 200)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) return { error: ERROR_GENERAL, enviadoA: email }
  if (!(await permitirPorConexion('alta-seguir', 10, 60 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS, enviadoA: email }

  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      const sinConfirmar = error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message ?? '')
      return {
        error: sinConfirmar
          ? 'Todavía no está confirmado. Abrí el mail, tocá el botón y volvé a tocar acá.'
          : errorDeAuth(error, 'entrar'),
        enviadoA: email,
      }
    }
  } catch (err) {
    console.error('[alta] No se pudo entrar después de confirmar:', err instanceof Error ? err.message : err)
    return { error: ERROR_GENERAL, enviadoA: email }
  }
  redirect('/empezar/local')
}

/** Volver a mandar el mail para confirmar la cuenta (no llegó, o se venció el link). */
export async function reenviarConfirmacion(_prev: EstadoCuentaAlta, formData: FormData): Promise<EstadoCuentaAlta> {
  const email = texto(formData, 'email', 200).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: MENSAJES_AUTH.mailInvalido }
  if (!(await permitirPorConexion('alta-reenviar', 3, 60 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS, enviadoA: email }

  const appUrl = urlPublica() ?? 'http://localhost:3000'
  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${appUrl}/auth/callback` } })
    if (error) return { error: errorDeAuth(error, 'registrarse'), enviadoA: email }
  } catch (err) {
    console.error('[alta] No se pudo reenviar el mail:', err instanceof Error ? err.message : err)
    return { error: ERROR_GENERAL, enviadoA: email }
  }
  return { enviadoA: email }
}

// ─── 2. La dirección web ─────────────────────────────────────────────────────

export type RevisionDireccion = {
  slug: string
  estado: EstadoDireccion
  /** Si no está libre: otras parecidas que sí (hasta 3). */
  sugerencias: string[]
}

async function estadoDe(slug: string): Promise<EstadoDireccion> {
  if (!esSlug(slug)) return 'formato'
  const { data, error } = await createServiceClient().rpc('revisar_direccion', { p_slug: slug })
  if (error) throw new Error(error.message)
  return data as EstadoDireccion
}

/**
 * ¿Está libre esta dirección? Si no, sugiere otras con el barrio o el rubro
 * ("roble-palermo", "roble-barberia").
 *
 * Desde el 26/12/2026 no pide la sesión: el dueño elige la dirección antes de
 * crear la cuenta. Solo lee, y lo que dice ya es público (la página de un local
 * se ve en /<dirección>): si está libre, ocupada o reservada. El tope por
 * conexión es el de siempre.
 */
export async function revisarDireccion(slugPedido: string, barrio = '', rubro = ''): Promise<RevisionDireccion | { error: string }> {
  if (!(await permitirPorConexion('alta-direccion', 120, 60 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }

  const slug = slugDe(String(slugPedido ?? '').slice(0, 80))
  try {
    const estado = await estadoDe(slug)
    if (estado === 'libre' || estado === 'formato' || !slug) return { slug, estado, sugerencias: [] }

    // Las parecidas a "retoque" o "andmar" se sugieren sin ese comienzo.
    const raiz = estado === 'parecida' ? slug.replace(/^(retoque|andmar)(-|$)/, '') : slug
    // El rubro ya es una palabra de dirección (barberia, unas, estetica...).
    const extra = [slugDe(String(barrio ?? '').slice(0, 60)), esRubro(rubro) ? rubro : '']
    const candidatas = [
      raiz,
      ...extra.filter(Boolean).map((e) => `${raiz}-${e}`),
      ...(esRubro(rubro) ? [`${rubro}-${raiz}`] : []),
      `${raiz}-turnos`,
    ]
      .map((c) => c.replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, ''))
      .filter((c, i, todas) => c && c !== slug && esSlug(c) && todas.indexOf(c) === i)
      .slice(0, 5)

    const sugerencias: string[] = []
    for (const c of candidatas) {
      if (sugerencias.length === 3) break
      if ((await estadoDe(c)) === 'libre') sugerencias.push(c)
    }
    return { slug, estado, sugerencias }
  } catch (err) {
    console.error('[alta] No se pudo revisar la dirección:', err instanceof Error ? err.message : err)
    return { error: 'No pudimos revisar la dirección ahora. Probá de nuevo.' }
  }
}

// ─── 3. El local ─────────────────────────────────────────────────────────────

export type EstadoLocalAlta = { error?: string; campo?: string }

export async function crearMiLocal(_prev: EstadoLocalAlta, formData: FormData): Promise<EstadoLocalAlta> {
  if (texto(formData, 'sitio')) return { error: ERROR_GENERAL }

  const user = await getUser()
  if (!user) redirect('/empezar')

  const rubro = formData.get('rubro')
  const nombre = texto(formData, 'nombre', 80)
  const slug = (texto(formData, 'slug', 40) || slugDe(nombre)).toLowerCase()
  const direccion = texto(formData, 'direccion', 120)
  const ciudad = texto(formData, 'ciudad', 80)
  const whatsapp = normalizarWhatsapp(texto(formData, 'whatsapp', 30))
  const plan = formData.get('plan')

  // Lo que se puede revisar acá se revisa antes de gastar un intento.
  if (!esRubro(rubro)) return { error: 'Elegí el rubro de tu local.', campo: 'rubro' }
  if (nombre.length < 2) return { error: 'Poné el nombre de tu local.', campo: 'nombre' }
  if (!esSlug(slug)) return { error: 'La dirección web va en minúsculas, números y guiones (entre 2 y 40).', campo: 'slug' }
  if (direccion.length < 3) return { error: 'Poné la dirección del local (calle y número).', campo: 'direccion' }
  if (ciudad.length < 2) return { error: 'Poné el barrio o la localidad.', campo: 'ciudad' }
  if (!whatsapp) return { error: 'Poné el WhatsApp del local: ahí te escriben tus clientes.', campo: 'whatsapp' }
  const errorWsp = errorDeWhatsapp(whatsapp)
  if (errorWsp) return { error: errorWsp, campo: 'whatsapp' }
  if (!esPlanDeAlta(plan)) return { error: 'Elegí con qué plan arrancás.', campo: 'plan' }

  if (!(await permitirPorConexion('alta-local', 5, 60 * 60 * 1000))) return { error: DEMASIADOS_INTENTOS }

  let gratisHasta = ''
  try {
    // Con la llave del servidor: la función no la puede llamar un visitante. La
    // cuenta es la de la sesión (getUser verifica la firma), no algo que mande el
    // formulario. La base revisa otra vez todo lo de arriba.
    const { data, error } = await createServiceClient().rpc('alta_de_local', {
      p_usuario: user.id,
      p_nombre: nombre,
      p_slug: slug,
      p_rubro: rubro,
      p_plan: plan,
      p_datos: { whatsapp, direccion, ciudad },
      p_servicios: PLANTILLAS[rubro],
    })
    if (error) {
      if (error.code === 'P0001') return { error: error.message, campo: campoDelError(error.message) }
      console.error('[alta] No se pudo crear el local:', error.message)
      return { error: ERROR_GENERAL }
    }
    gratisHasta = String((data as { gratis_hasta?: string } | null)?.gratis_hasta ?? '')
  } catch (err) {
    console.error('[alta] No se pudo crear el local:', err instanceof Error ? err.message : err)
    return { error: ERROR_GENERAL }
  }

  // El local ya está creado: el aviso al equipo es una ayuda.
  const { data: perfil } = await (await createClient()).from('profiles').select('nombre, apellido').eq('id', user.id).maybeSingle()
  const aviso = await sendAvisoAlta({
    local: nombre,
    slug,
    rubro: palabrasDe(rubro).negocio,
    plan: String(plan),
    dueno: [perfil?.nombre, perfil?.apellido].filter(Boolean).join(' ') || '(sin nombre)',
    mail: user.email,
    whatsapp,
    direccion: `${direccion}, ${ciudad}`,
    gratisHasta,
    url: urlPublica() ?? '',
  })
  if (!aviso.ok) console.error('[alta] Sin aviso por mail:', aviso.error)

  revalidatePath('/plataforma', 'layout')
  refrescarLocales()
  redirect('/empezar/listo')
}

/** Qué campo marcar según el mensaje de la base. */
function campoDelError(mensaje: string): string | undefined {
  if (/dirección web/i.test(mensaje)) return 'slug'
  if (/whatsapp/i.test(mensaje)) return 'whatsapp'
  if (/barrio|localidad/i.test(mensaje)) return 'ciudad'
  if (/calle/i.test(mensaje)) return 'direccion'
  if (/nombre del local/i.test(mensaje)) return 'nombre'
  if (/rubro/i.test(mensaje)) return 'rubro'
  if (/plan/i.test(mensaje)) return 'plan'
  return undefined
}
