/**
 * scripts/probar-alta.mjs
 *
 * El alta sola del local (0028, 14/12/2026), de punta a punta y con un
 * navegador de verdad: alguien llega por Google a la página de su rubro, se da
 * de alta sin el equipo y termina con su página andando y tomando turnos.
 * Desde el 27/12 primero ve su página y recién después crea la cuenta.
 *
 * Qué prueba:
 *   1. /para/unas muestra el precio arriba y lleva a /empezar con el rubro
 *      elegido; /empezar no va a Google; la vista previa se arma con el nombre
 *      y el barrio, y en la base no se guarda nada.
 *   2. El resto de los datos, sin cuenta: la dirección web (sale del nombre,
 *      reservada, ocupada, con sugerencias libres), los avisos y el plan.
 *   3. La cuenta: el campo trampa frena a un robot, el mail repetido avisa en
 *      castellano; la cuenta guarda el borrador del local (el local todavía no
 *      existe), muestra el resumen y "Publicar mi página" lo crea.
 *   4. Lo que quedó en la base: activo, 30 días gratis, sin seña, los servicios
 *      de la plantilla, el dueño como profesional, el horario y la membresía.
 *   5. El aviso por mail al equipo (AVISOS_MAIL), por el Resend de mentira.
 *   6. La página del local, andando: sin cartel de muestra, con su imagen para
 *      compartir, y una reserva de verdad (con su mail de confirmación).
 *   7. El panel del dueño (la prueba gratis) y que una cuenta con local no
 *      arme otro.
 *   8. La confirmación por mail: sin confirmar no hay local; el link del mail
 *      (token_hash) sigue con el alta y trae el borrador (sirve en otro celu);
 *      y el registro desde un local vuelve a
 *      ese local (punto 5 del pase).
 *   9. Los errores del login, en castellano (punto 6 del pase).
 *  10. Los frenos: el tope de cuentas por conexión, el de 20 altas por día y
 *      los nombres reservados.
 *  11. La plataforma: el local aparece como "se dio de alta solo"; pausarlo
 *      para revisarlo (el público ve un aviso sin el motivo, no puede
 *      reservar, el dueño ve por qué), reactivarlo, pausarlo por el pago y
 *      anotar el pago: la página vuelve sola.
 *  12. Las pantallas del alta, de 320 a 1920 px, en Chromium y en WebKit, sin
 *      scroll de costado.
 *
 * Solo DESARROLLO: crea sus cuentas y su local, y los borra al final.
 *
 * Antes de correrla, la app tiene que estar levantada contra desarrollo y
 * apuntando al Resend de mentira, con la casilla de avisos cargada:
 *   NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 npm run build
 *   NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 RESEND_BASE_URL=http://127.0.0.1:3998 RESEND_API_KEY=prueba \
 *     EMAIL_FROM=turnos@retoque.test AVISOS_MAIL=avisos@retoque.test npx next start -H 127.0.0.1 -p 3000
 * (más lo de arriba de probar-cobros.mjs, si se corren todas). El Resend de
 * mentira lo levanta esta prueba si no está corriendo.
 */
import { createRequire } from 'module'
import { spawn } from 'child_process'
import { mkdirSync } from 'fs'
import { resolve } from 'path'
import { leerEnv } from './lib/entorno.mjs'

const PROYECTO = resolve(import.meta.dirname, '..')
const APP = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '')
const RESEND = 'http://127.0.0.1:3998'
const AVISOS = 'avisos@retoque.test'
const CAPTURAS = resolve(PROYECTO, '_e2e_shots')

// ─── Preparación ─────────────────────────────────────────────────────────────

const env = leerEnv(resolve(PROYECTO, '.env.local'))
if ((env.SUPABASE_ENTORNO || '').toLowerCase() !== 'desarrollo') {
  console.error('✗ .env.local no dice SUPABASE_ENTORNO=desarrollo: esta prueba crea y borra datos, solo corre en desarrollo.')
  process.exit(1)
}
function cargarPlaywright() {
  for (const lugar of [PROYECTO, resolve(PROYECTO, '../codigo-rojo-web')]) {
    try { return createRequire(resolve(lugar, 'package.json'))('playwright') } catch { /* el siguiente */ }
  }
  console.error('✗ No encuentro Playwright. Instalalo en codigo-rojo-web: npm ci && npx playwright install chromium webkit')
  process.exit(1)
}
const { chromium, webkit } = cargarPlaywright()
const pg = createRequire(resolve(PROYECTO, 'package.json'))('pg')
try {
  await fetch(`${APP}/roble`, { signal: AbortSignal.timeout(10_000) })
} catch {
  console.error(`✗ La app no responde en ${APP}. Levantala primero (ver el comentario de arriba de este archivo).`)
  process.exit(1)
}

// El Resend de mentira: si no está, se levanta acá (y se apaga al final).
const resendAnda = () => fetch(`${RESEND}/__control/registro`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok).catch(() => false)
let resendPropio = null
if (!(await resendAnda())) {
  resendPropio = spawn(process.execPath, [resolve(PROYECTO, 'scripts/resend-falso.mjs')], { stdio: 'ignore' })
  for (let i = 0; i < 40 && !(await resendAnda()); i++) await new Promise((r) => setTimeout(r, 250))
  if (!(await resendAnda())) { console.error('✗ No pude levantar el Resend de mentira (scripts/resend-falso.mjs).'); process.exit(1) }
}
const registroDeMails = () => fetch(`${RESEND}/__control/registro`).then((r) => r.json())
/** Espera (hasta `ms`) un mail que cumpla `cumple`. */
async function esperarMail(cumple, ms = 15_000) {
  for (const hasta = Date.now() + ms; Date.now() < hasta;) {
    const mail = (await registroDeMails()).find(cumple)
    if (mail) return mail
    await new Promise((r) => setTimeout(r, 500))
  }
  return null
}

const SB = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')
const MAESTRA = env.SUPABASE_SERVICE_ROLE_KEY
const admin = (metodo, ruta, cuerpo) => fetch(`${SB}${ruta}`, {
  method: metodo,
  headers: { apikey: MAESTRA, Authorization: `Bearer ${MAESTRA}`, 'Content-Type': 'application/json' },
  body: cuerpo ? JSON.stringify(cuerpo) : undefined,
}).then((r) => r.json().catch(() => ({})))
/** Una función de la base, como la llama el servidor de la app (con la llave del servidor). */
async function comoServidor(funcion, args) {
  const r = await fetch(`${SB}/rest/v1/rpc/${funcion}`, {
    method: 'POST',
    headers: { apikey: MAESTRA, Authorization: `Bearer ${MAESTRA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  return { ok: r.ok, datos: await r.json().catch(() => null) }
}

const db = new pg.Client({ connectionString: env.SUPABASE_DB_URL })
try { await db.connect() } catch {
  console.error('✗ No me puedo conectar a la base de desarrollo. ¿Está prendido el Supabase local? Abrí Docker Desktop y corré: npx supabase start')
  process.exit(1)
}
const q = async (sql, p = []) => (await db.query(sql, p)).rows
const uno = async (sql, p = []) => (await q(sql, p))[0]
mkdirSync(CAPTURAS, { recursive: true })
const navegador = await chromium.launch({ headless: true })

const sello = Date.now()
const marca = `alta-sola.${sello}`
const mailDe = (quien) => `${quien}.${marca}@example.com`
const CLAVE = `Alta-${sello}-x`
const NOMBRE_LOCAL = `Uñas Prueba ${sello}`
const SLUG_AUTO = `unas-prueba-${sello}`
const SLUG = `unas-alta-${sello}`
const MAIL_DUENA = mailDe('sofia')
const MAIL_CLIENTE = mailDe('cliente')
let fallas = 0
const anotar = (ok, texto, detalle = '') => { if (!ok) fallas++; console.log(`  ${ok ? '✓' : '✗'} ${texto}${!ok && detalle ? ` — ${detalle}` : ''}`) }
const titulo = (t) => console.log(`\n${t}`)

const PANTALLA = { compu: { viewport: { width: 1280, height: 860 } }, celu: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } }
async function nuevaPagina(pantalla = 'celu', extra = {}) {
  const p = await (await navegador.newContext({ ...PANTALLA[pantalla], ...extra })).newPage()
  p.on('dialog', (d) => d.accept())
  return p
}
const texto = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const sinScrollDeCostado = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const alerta = (p) => p.locator('main [role="alert"]').first()
const robots = (p) => p.locator('meta[name="robots"]').getAttribute('content').catch(() => null)
async function entrar(p, email, clave, local) {
  await p.goto(`${APP}/login${local ? `?local=${local}` : ''}`, { waitUntil: 'networkidle' })
  await p.fill('#email', email); await p.fill('#password', clave)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }), p.click('button[type="submit"]')])
}
/** Completa y manda el paso de la cuenta (el tercero de /empezar). */
async function crearCuentaEnPantalla(p, { nombre = 'Sofía', apellido = 'Alta', email, clave = CLAVE, trampa = '' }) {
  await p.fill('#alta-nombre', nombre)
  await p.fill('#alta-apellido', apellido)
  await p.fill('#alta-email', email)
  await p.fill('#alta-password', clave)
  if (trampa) await p.locator('#alta-sitio').evaluate((el, v) => { el.value = v }, trampa)
  await p.getByRole('button', { name: 'Crear mi cuenta y guardarla' }).click()
}
/** Los dos primeros pasos de /empezar (la página, todavía sin cuenta), hasta llegar al de la cuenta. */
async function armarLocalEnPantalla(p, { nombre, ciudad = 'Caballito', direccion = 'Av. Siempre Viva 742', whatsapp = '11 5555 0101', rubro = 'unas', slug = '', plan = '' }) {
  if (!(await p.locator(`input[name="rubro"][value="${rubro}"]`).isChecked())) await p.locator(`label:has(input[name="rubro"][value="${rubro}"])`).click()
  await p.fill('#local-nombre', nombre)
  await p.fill('#local-ciudad', ciudad)
  await p.getByRole('button', { name: 'Me gusta: seguir' }).click()
  await p.locator('#local-direccion').waitFor({ timeout: 15_000 })
  await p.fill('#local-direccion', direccion)
  await p.fill('#local-whatsapp', whatsapp)
  if (slug) await p.fill('#local-slug', slug)
  await esperarDireccion(p, /Está libre/)
  if (plan) await p.locator(`label:has(input[name="plan"][value="${plan}"])`).click()
  await p.getByRole('button', { name: 'Seguir: crear mi cuenta' }).click()
  await p.locator('#alta-email').waitFor({ timeout: 15_000 })
}
/** Espera a que la revisión de la dirección web diga algo que cumpla `re`. */
const esperarDireccion = (p, re) => p.waitForFunction(
  (fuente) => new RegExp(fuente).test(document.querySelector('#local-slug-estado')?.textContent ?? ''), re.source, { timeout: 15_000 },
).then(() => true).catch(() => false)
/** El próximo día de lunes a sábado, al menos a 2 días (el horario de base del alta). */
function proximoDiaHabil() {
  const d = new Date()
  d.setDate(d.getDate() + 2)
  while (d.getDay() === 0) d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

let localId = null
try {
  // ─── 1. De la página del rubro a ver su página, sin cuenta ────────────────
  titulo('1. De la página de su rubro (/para/unas) a ver su página, sin cuenta')
  const pd = await nuevaPagina('celu') // la dueña: la sesión queda en este navegador
  await pd.goto(`${APP}/para/unas`, { waitUntil: 'networkidle' })
  anotar(/Desde \$\s?[\d.]+ por mes/.test(await texto(pd)), 'la página del rubro dice el precio arriba ("Desde $… por mes")')
  await Promise.all([pd.waitForURL((u) => u.pathname === '/empezar', { timeout: 30_000 }), pd.locator('main a', { hasText: 'Empezá gratis' }).first().click()])
  anotar(new URL(pd.url()).searchParams.get('rubro') === 'unas', '"Empezá gratis" lleva a /empezar con el rubro ya elegido', pd.url())
  anotar((await robots(pd))?.includes('noindex'), '/empezar no va a Google', await robots(pd))
  anotar(await pd.locator('input[name="rubro"][value="unas"]').isChecked(), 'el rubro ya está marcado')
  await pd.fill('#local-nombre', NOMBRE_LOCAL)
  await pd.fill('#local-ciudad', 'Caballito')
  const vista = await texto(pd)
  anotar(vista.includes(NOMBRE_LOCAL) && vista.includes('Caballito') && vista.includes('Esmaltado semipermanente'),
    'la vista previa se arma mientras escribe: el nombre, el barrio y los servicios de uñas')
  anotar(await sinScrollDeCostado(pd), 'en el celu, sin scroll de costado')
  await pd.screenshot({ path: resolve(CAPTURAS, 'alta-vista-previa-celu.png'), fullPage: true })
  anotar(!(await uno(`select id from public.locales where nombre = $1`, [NOMBRE_LOCAL])), 'y en la base no se guardó nada')

  // ─── 2. El resto de los datos, todavía sin cuenta ─────────────────────────
  titulo('2. El resto de los datos del local, todavía sin cuenta')
  await pd.getByRole('button', { name: 'Me gusta: seguir' }).click()
  await pd.locator('#local-direccion').waitFor({ timeout: 15_000 })
  anotar((await pd.inputValue('#local-slug')) === SLUG_AUTO, 'la dirección web se arma sola con el nombre', await pd.inputValue('#local-slug'))
  anotar(await esperarDireccion(pd, /Está libre/), 'y dice que está libre')
  anotar(await pd.locator('input[name="plan"][value="basico"]').isChecked(), 'el plan Básico viene marcado (el de por defecto)')
  await pd.getByRole('button', { name: 'Seguir: crear mi cuenta' }).click()
  await alerta(pd).waitFor({ timeout: 5_000 }).catch(() => {})
  anotar((await alerta(pd).innerText().catch(() => '')).includes('dirección del local'), 'sin la dirección del local no sigue, y avisa')
  await pd.fill('#local-slug', 'empezar')
  anotar(await esperarDireccion(pd, /reservada para la plataforma/), '"empezar": reservada para la plataforma')
  await pd.fill('#local-slug', 'roble')
  anotar(await esperarDireccion(pd, /Ya es de otro local/), '"roble": ya es de otro local')
  const sugerencias = pd.locator('#local-slug-estado button')
  anotar((await sugerencias.count()) > 0, 'y sugiere direcciones libres', await pd.locator('#local-slug-estado').innerText())
  if ((await sugerencias.count()) > 0) {
    const elegida = (await sugerencias.first().innerText()).trim()
    await sugerencias.first().click()
    anotar((await pd.inputValue('#local-slug')) === elegida && await esperarDireccion(pd, /Está libre/), 'tocar una sugerencia la usa, y está libre', elegida)
  }
  await pd.fill('#local-slug', SLUG)
  anotar(await esperarDireccion(pd, /Está libre/), `la que elige (${SLUG}) está libre`)
  await pd.fill('#local-direccion', 'Av. Siempre Viva 742')
  await pd.fill('#local-whatsapp', '11 5555 0101')
  await pd.locator('label:has(input[name="plan"][value="pro"])').click()
  await pd.waitForTimeout(400) // que termine la transición del color de la tarjeta (para la captura)
  anotar(await sinScrollDeCostado(pd), 'el paso del local, en el celu, sin scroll de costado')
  await pd.screenshot({ path: resolve(CAPTURAS, 'alta-local-celu.png'), fullPage: true })
  await pd.getByRole('button', { name: 'Seguir: crear mi cuenta' }).click()
  await pd.locator('#alta-email').waitFor({ timeout: 15_000 })
  anotar(!(await uno(`select id from public.locales where slug = $1`, [SLUG])), 'pasa a la cuenta, y en la base sigue sin haber nada')
  await pd.screenshot({ path: resolve(CAPTURAS, 'alta-cuenta-celu.png'), fullPage: true })

  // ─── 3. La cuenta la guarda, y se publica con un toque ────────────────────
  titulo('3. La cuenta guarda la página, y se publica con un toque')
  {
    const robot = await nuevaPagina('celu')
    await robot.goto(`${APP}/empezar?rubro=unas`, { waitUntil: 'networkidle' })
    await armarLocalEnPantalla(robot, { nombre: `Robot ${sello}` })
    await crearCuentaEnPantalla(robot, { email: mailDe('robot'), trampa: 'https://spam.example.com' })
    await alerta(robot).waitFor({ timeout: 15_000 }).catch(() => {})
    const cuentaRobot = await uno(`select id from auth.users where email = $1`, [mailDe('robot')])
    anotar(!cuentaRobot && (await alerta(robot).count()) > 0, 'un robot que llena el campo escondido no crea la cuenta')
    await robot.context().close()
  }
  await crearCuentaEnPantalla(pd, { email: MAIL_DUENA })
  await pd.waitForURL((u) => u.pathname === '/empezar/local', { timeout: 30_000 }).catch(() => {})
  anotar(new URL(pd.url()).pathname === '/empezar/local', 'la cuenta nueva sigue derecho a publicar (en la PC no se confirma el mail)', pd.url())
  const cuenta = await uno(`select id, raw_user_meta_data as datos from auth.users where email = $1`, [MAIL_DUENA])
  anotar(cuenta?.datos?.alta === true && cuenta?.datos?.rubro === 'unas' && cuenta?.datos?.plan === 'pro' && cuenta?.datos?.nombre === 'Sofía',
    'la cuenta guarda que se está dando de alta un local, el rubro y el plan', JSON.stringify(cuenta?.datos))
  const borrador = cuenta?.datos?.borrador
  anotar(borrador?.nombre === NOMBRE_LOCAL && borrador?.slug === SLUG && borrador?.whatsapp === '5491155550101' && borrador?.ciudad === 'Caballito'
    && borrador?.direccion === 'Av. Siempre Viva 742', 'y el borrador del local, para seguir desde cualquier celu', JSON.stringify(borrador))
  anotar(!(await uno(`select id from public.locales where slug = $1`, [SLUG])), 'el local todavía no existe: se crea al publicar')
  {
    const otra = await nuevaPagina('celu')
    await otra.goto(`${APP}/empezar?rubro=unas`, { waitUntil: 'networkidle' })
    await armarLocalEnPantalla(otra, { nombre: `Otra ${sello}` })
    await crearCuentaEnPantalla(otra, { email: MAIL_DUENA })
    await alerta(otra).waitFor({ timeout: 15_000 }).catch(() => {})
    anotar((await alerta(otra).innerText().catch(() => '')).includes('Ya hay una cuenta con ese mail'), 'el mismo mail otra vez: avisa, en castellano, que ya tiene cuenta')
    await otra.context().close()
  }
  const resumen = await texto(pd)
  anotar(resumen.includes('Tu página está lista para publicar') && resumen.includes(`/${SLUG}`) && resumen.includes(NOMBRE_LOCAL),
    've el resumen de lo que armó, listo para publicar')
  anotar(await sinScrollDeCostado(pd), 'el resumen, en el celu, sin scroll de costado')
  await pd.screenshot({ path: resolve(CAPTURAS, 'alta-publicar-celu.png'), fullPage: true })
  await Promise.all([
    pd.waitForURL((u) => u.pathname === '/empezar/listo', { timeout: 30_000 }).catch(() => {}),
    pd.getByRole('button', { name: 'Publicar mi página' }).click(),
  ])
  anotar(new URL(pd.url()).pathname === '/empezar/listo', '"Publicar mi página" lleva a la pantalla de listo', pd.url())
  const listo = await texto(pd)
  anotar(listo.includes('¡Tu página ya está andando!') && listo.includes(`/${SLUG}`), 'que dice que la página ya anda, con su link')
  anotar(/Gratis hasta el \d+ de \w+/.test(listo), 'y hasta cuándo es gratis', listo.match(/Gratis hasta el [^.]*/)?.[0] ?? '')
  anotar((await pd.getByRole('link', { name: 'Ir a mi panel' }).getAttribute('href')) === `/${SLUG}/admin/dashboard`, '"Ir a mi panel" lleva a su panel')
  const compartir = await pd.locator('a[href^="https://wa.me/?text="]').first().getAttribute('href').catch(() => '')
  anotar(decodeURIComponent(compartir ?? '').includes(`/${SLUG}`), 'y se puede compartir por WhatsApp')
  anotar((await pd.getByRole('button', { name: /Cerrá la sesión/ }).count()) === 1, 'y ofrece cerrar la sesión (si la armó desde el celu de otra persona)')
  anotar(!(await pd.evaluate(() => sessionStorage.getItem('retoque-alta-borrador'))), 'el borrador del navegador se borró')
  anotar(await sinScrollDeCostado(pd), 'listo, en el celu, sin scroll de costado')
  await pd.screenshot({ path: resolve(CAPTURAS, 'alta-listo-celu.png'), fullPage: true })

  // ─── 4. Lo que quedó en la base ───────────────────────────────────────────
  titulo('4. Lo que quedó en la base')
  const local = await uno(`select l.*, ((now() at time zone 'America/Argentina/Buenos_Aires')::date + 30) as gratis_esperado
                             from public.locales l where slug = $1`, [SLUG])
  localId = local?.id ?? null
  anotar(local?.estado === 'activo' && local?.origen === 'alta' && local?.rubro === 'unas' && local?.plan === 'pro',
    'activo, "se dio de alta solo", de uñas y con el plan Pro', JSON.stringify({ estado: local?.estado, origen: local?.origen, rubro: local?.rubro, plan: local?.plan }))
  anotar(local && String(local.gratis_hasta) === String(local.gratis_esperado), '30 días gratis desde hoy (en Buenos Aires)', `${local?.gratis_hasta} / ${local?.gratis_esperado}`)
  anotar(local?.sena_porcentaje === 0, 'sin seña: todavía no tiene cómo cobrarla', String(local?.sena_porcentaje))
  anotar(local?.whatsapp === '5491155550101' && local?.direccion === 'Av. Siempre Viva 742' && local?.ciudad === 'Caballito',
    'el WhatsApp (con el 549), la dirección y el barrio', JSON.stringify({ w: local?.whatsapp, d: local?.direccion, c: local?.ciudad }))
  if (localId) {
    const servicios = (await q(`select nombre from public.servicios where local_id = $1 order by nombre`, [localId])).map((s) => s.nombre)
    anotar(servicios.length === 3 && servicios.includes('Esmaltado semipermanente'), 'los servicios de la plantilla de uñas', servicios.join(', '))
    const profesionales = await q(`select nombre, apellido from public.barberos where local_id = $1`, [localId])
    anotar(profesionales.length === 1 && profesionales[0].nombre === 'Sofía', 'la dueña es la primera profesional', JSON.stringify(profesionales))
    const horario = await q(`select dia_semana, desde::text, hasta::text from public.horarios where local_id = $1 order by dia_semana`, [localId])
    anotar(horario.length === 6 && horario.every((h, i) => h.dia_semana === i + 1 && h.desde.startsWith('10:00') && h.hasta.startsWith('20:00')),
      'el horario de base: de lunes a sábado, de 10 a 20', JSON.stringify(horario))
    const membresia = await uno(`select rol from public.membresias where local_id = $1 and user_id = $2`, [localId, cuenta?.id])
    anotar(membresia?.rol === 'dueno', 'y la cuenta es la dueña')
  }

  // ─── 5. El aviso al equipo ────────────────────────────────────────────────
  titulo('5. El aviso por mail al equipo')
  const aviso = await esperarMail((m) => m.to.includes(AVISOS) && m.subject?.includes(NOMBRE_LOCAL))
  anotar(Boolean(aviso), `llega un mail a la casilla de avisos (${AVISOS})`,
    'nada en el Resend de mentira: la app tiene que correr con RESEND_BASE_URL=http://127.0.0.1:3998, RESEND_API_KEY=prueba, EMAIL_FROM y AVISOS_MAIL=avisos@retoque.test')
  if (aviso) {
    anotar(aviso.replyTo === MAIL_DUENA, 'respondiéndolo, le escribís a la dueña', String(aviso.replyTo))
    anotar(aviso.html.includes(`/${SLUG}`) && aviso.html.includes(`/plataforma/${SLUG}`), 'con el link a su página y a su ficha en la plataforma')
  }

  // ─── 6. La página del local, andando ──────────────────────────────────────
  titulo('6. La página del local, andando')
  {
    const pv = await nuevaPagina('celu')
    const r = await pv.goto(`${APP}/${SLUG}`, { waitUntil: 'networkidle' })
    const t = await texto(pv)
    anotar(r.status() === 200 && t.includes(NOMBRE_LOCAL) && !t.includes('Esto es una muestra'), 'anda, con su nombre y sin el cartel de muestra')
    anotar(!(await robots(pv))?.includes('noindex'), 'Google la puede indexar (está activa)', await robots(pv))
    const og = await pv.locator('meta[property="og:image"]').getAttribute('content').catch(() => null)
    const imagen = og ? await fetch(og.replace(/^https?:\/\/[^/]+/, APP)) : null
    anotar(og?.includes(`/${SLUG}/opengraph-image`) && imagen?.ok && imagen.headers.get('content-type') === 'image/png', 'tiene su imagen para compartir', og ?? 'sin og:image')
    const canonical = await pv.locator('link[rel="canonical"]').getAttribute('href').catch(() => null)
    anotar(canonical?.endsWith(`/${SLUG}`), 'y su dirección canónica', canonical ?? 'sin canonical')

    const fecha = proximoDiaHabil()
    await pv.goto(`${APP}/${SLUG}/reservar`, { waitUntil: 'networkidle' })
    await pv.getByRole('button', { name: /Esmaltado semipermanente/ }).click()
    await pv.getByRole('button', { name: /Sofía/ }).click()
    await pv.fill('input[type="date"]', fecha)
    await pv.getByRole('button', { name: '11:00', exact: true }).click({ timeout: 30_000 })
    anotar((await pv.getByText('¿Cómo querés dejar la seña?').count()) === 0, 'sin seña: no pide pagar nada')
    await pv.fill('input[name="nombre"]', 'Clienta Prueba')
    await pv.fill('input[name="telefono"]', '11 5555 0199')
    await pv.fill('input[name="email"]', MAIL_CLIENTE)
    await pv.getByRole('button', { name: 'Confirmar reserva' }).click()
    const confirmado = await pv.getByText('¡Turno confirmado!').waitFor({ timeout: 30_000 }).then(() => true).catch(() => false)
    anotar(confirmado, 'una clienta reserva sin cuenta y queda confirmado')
    const turno = localId ? await uno(`select estado, sena_monto from public.turnos where local_id = $1 and fecha = $2`, [localId, fecha]) : null
    anotar(turno?.estado === 'confirmado' && Number(turno?.sena_monto) === 0, 'en la base: confirmado y sin seña', JSON.stringify(turno))
    const mailTurno = await esperarMail((m) => m.to.includes(MAIL_CLIENTE))
    anotar(Boolean(mailTurno), 'y le llega el mail de confirmación (el local está activo)')
    await pv.context().close()
  }

  // ─── 7. El panel de la dueña ──────────────────────────────────────────────
  titulo('7. El panel de la dueña')
  await pd.goto(`${APP}/${SLUG}/admin/dashboard`, { waitUntil: 'networkidle' })
  const panel = await texto(pd)
  anotar(new URL(pd.url()).pathname === `/${SLUG}/admin/dashboard` && /Prueba gratis: te quedan 30 días/.test(panel),
    'entra a su panel, que le dice cuántos días gratis le quedan', panel.match(/Prueba gratis:[^.]*/)?.[0] ?? pd.url())
  await pd.goto(`${APP}/empezar/local`, { waitUntil: 'networkidle' })
  anotar(new URL(pd.url()).pathname === '/empezar/listo', 'con su local ya creado, /empezar/local la lleva a "listo"', pd.url())
  const segundo = await comoServidor('alta_de_local', {
    p_usuario: cuenta?.id, p_nombre: 'Otro local', p_slug: `otro-${sello}`, p_rubro: 'unas', p_plan: 'basico',
    p_datos: { whatsapp: '5491155550102', direccion: 'Calle 1', ciudad: 'Caballito' }, p_servicios: [{ nombre: 'Algo', precio: 1, duracion: 30 }],
  })
  anotar(!segundo.ok && String(segundo.datos?.message).includes('ya tiene un local'), 'y la base no le deja armar un segundo local', JSON.stringify(segundo.datos))

  // ─── 8. La confirmación por mail ──────────────────────────────────────────
  titulo('8. La confirmación por mail (como en producción)')
  {
    const sinConfirmar = await admin('POST', '/auth/v1/admin/users', {
      email: mailDe('sinconfirmar'), password: CLAVE, email_confirm: false, user_metadata: { nombre: 'Sin', apellido: 'Confirmar', alta: true },
    })
    const intento = await comoServidor('alta_de_local', {
      p_usuario: sinConfirmar.id, p_nombre: 'Sin Confirmar', p_slug: `sin-confirmar-${sello}`, p_rubro: 'unas', p_plan: 'basico',
      p_datos: { whatsapp: '5491155550103', direccion: 'Calle 1', ciudad: 'Caballito' }, p_servicios: [{ nombre: 'Algo', precio: 1, duracion: 30 }],
    })
    anotar(!intento.ok && String(intento.datos?.message).includes('Confirmá tu mail'), 'sin confirmar el mail, la base no crea el local', JSON.stringify(intento.datos))

    // El link del mail de producción: {{ .SiteURL }}/auth/callback?token_hash=...&type=signup
    const link = await admin('POST', '/auth/v1/admin/generate_link', {
      type: 'signup', email: mailDe('conlink'), password: CLAVE, data: {
        nombre: 'Con', apellido: 'Link', alta: true, rubro: 'estetica', plan: 'basico',
        borrador: { nombre: `Con Link ${sello}`, slug: `con-link-${sello}`, direccion: 'Calle 1', ciudad: 'Palermo', whatsapp: '5491155550105' },
      },
    })
    const hash = link?.hashed_token ?? link?.properties?.hashed_token
    anotar(Boolean(hash), 'Supabase arma el link de confirmación', JSON.stringify(link).slice(0, 200))
    if (hash) {
      const pc = await nuevaPagina('celu')
      await pc.goto(`${APP}/auth/callback?token_hash=${hash}&type=signup`, { waitUntil: 'networkidle' })
      anotar(new URL(pc.url()).pathname === '/empezar/local', 'tocar el link del mail sigue con el alta (/empezar/local), con la sesión abierta', pc.url())
      anotar(await pc.locator('input[name="rubro"][value="estetica"]').isChecked().catch(() => false), 'y con el rubro que había elegido')
      const lista = await texto(pc)
      anotar(lista.includes('Tu página está lista para publicar') && lista.includes(`/con-link-${sello}`) && lista.includes(`Con Link ${sello}`),
        'y con la página que armó antes de la cuenta, lista para publicar (aunque abra el mail en otro celu)')
      await pc.context().close()
    }

    // Punto 5 del pase: quien se registra desde un local vuelve a ese local.
    const desdeRoble = await admin('POST', '/auth/v1/admin/generate_link', {
      type: 'signup', email: mailDe('desderoble'), password: CLAVE, data: { nombre: 'Desde', apellido: 'Roble', local: 'roble' },
    })
    const hashRoble = desdeRoble?.hashed_token ?? desdeRoble?.properties?.hashed_token
    if (hashRoble) {
      const pr = await nuevaPagina('celu')
      await pr.goto(`${APP}/auth/callback?token_hash=${hashRoble}&type=signup`, { waitUntil: 'networkidle' })
      const u = new URL(pr.url())
      anotar(u.pathname === '/auth/confirmado' && u.searchParams.get('local') === 'roble', 'registrándose desde Roble, al confirmar vuelve a Roble (punto 5 del pase)', pr.url())
      anotar((await pr.locator('a[href^="/roble"]').count()) > 0, 'con un botón para volver a Roble')
      await pr.context().close()
    } else {
      anotar(false, 'Supabase arma el link de confirmación (desde Roble)', JSON.stringify(desdeRoble).slice(0, 200))
    }
    const vencido = await nuevaPagina('celu')
    await vencido.goto(`${APP}/auth/callback?token_hash=no-existe-${sello}&type=signup`, { waitUntil: 'networkidle' })
    anotar(new URL(vencido.url()).searchParams.get('error') === '1', 'un link vencido o inventado no deja entrar', vencido.url())
    await vencido.context().close()
  }

  // ─── 9. Los errores del login, en castellano ──────────────────────────────
  titulo('9. Los errores del login, en castellano (punto 6 del pase)')
  {
    const pl = await nuevaPagina('celu')
    await pl.goto(`${APP}/login`, { waitUntil: 'networkidle' })
    await pl.fill('#email', MAIL_DUENA)
    await pl.fill('#password', 'una-clave-que-no-es')
    await pl.click('button[type="submit"]')
    const cartel = pl.locator('form [role="alert"]').first()
    await cartel.waitFor({ timeout: 15_000 }).catch(() => {})
    const error = await cartel.innerText().catch(() => '')
    anotar(error.includes('El mail o la contraseña no coinciden'), 'la clave equivocada: "El mail o la contraseña no coinciden"', error)
    anotar(!/invalid|credentials|email not confirmed/i.test(await texto(pl)), 'ningún mensaje en inglés')
    await pl.context().close()
  }

  // ─── 10. Los frenos ───────────────────────────────────────────────────────
  titulo('10. Los frenos contra robots')
  {
    // Cinco cuentas por hora desde la misma conexión. La IP la pone el encabezado (en la PC no hay proxy).
    const ip = `10.77.${sello % 250}.${(sello >> 8) % 250}`
    const resultados = []
    for (let i = 1; i <= 6; i++) {
      const pt = await nuevaPagina('celu', { extraHTTPHeaders: { 'x-forwarded-for': ip } })
      await pt.goto(`${APP}/empezar?rubro=unas`, { waitUntil: 'networkidle' })
      await armarLocalEnPantalla(pt, { nombre: `Tope ${sello} ${i}` })
      await crearCuentaEnPantalla(pt, { nombre: 'Tope', apellido: `Numero${i}`, email: mailDe(`tope${i}`) })
      const llego = await Promise.race([
        pt.waitForURL((u) => u.pathname === '/empezar/local', { timeout: 20_000 }).then(() => 'cuenta'),
        alerta(pt).waitFor({ timeout: 20_000 }).then(async () => (await alerta(pt).innerText())),
      ]).catch(() => 'nada')
      resultados.push(llego)
      await pt.context().close()
    }
    anotar(resultados.slice(0, 5).every((r) => r === 'cuenta') && /Demasiados intentos/.test(resultados[5]),
      'desde la misma conexión, la sexta cuenta en una hora se frena', JSON.stringify(resultados))

    // Veinte altas solas en 24 horas, entre todos: la siguiente se frena (se prueba y se deshace).
    const libre = await uno(`select id from auth.users where email = $1`, [mailDe('tope1')])
    await q('begin')
    try {
      await q(`insert into public.locales (slug, nombre, origen, estado)
               select 'tope-' || $1::text || '-' || n, 'Tope', 'alta', 'activo' from generate_series(1, 20) n`, [String(sello)])
      let frenado = ''
      try {
        await q(`select public.alta_de_local($1, 'Uno Más', $2, 'unas', 'basico', '{"whatsapp":"5491155550104","direccion":"Calle 1","ciudad":"Caballito"}'::jsonb,
                 '[{"nombre":"Algo","precio":1,"duracion":30}]'::jsonb)`, [libre?.id, `uno-mas-${sello}`])
      } catch (e) { frenado = e.message }
      anotar(frenado.includes('muchas altas juntas'), 'con 20 altas en el día, la siguiente espera a mañana', frenado)
    } finally {
      await q('rollback')
    }

    for (const slug of ['empezar', 'para', 'retoque', 'retoque-turnos', 'andmar', 'plataforma', 'opengraph-image']) {
      const r = await uno(`select public.revisar_direccion($1) as estado`, [slug])
      anotar(['reservada', 'parecida'].includes(r?.estado), `"${slug}": no se puede usar (${r?.estado})`)
    }
  }

  // ─── 11. La plataforma: pausar y volver ───────────────────────────────────
  titulo('11. La plataforma: pausar un local y que vuelva')
  {
    const jefe = await admin('POST', '/auth/v1/admin/users', {
      email: mailDe('jefe'), password: CLAVE, email_confirm: true, user_metadata: { nombre: 'Jefe', apellido: 'Prueba' },
    })
    await q(`insert into public.equipo (user_id, rol) values ($1, 'admin')`, [jefe.id])
    const pa = await nuevaPagina('compu')
    await entrar(pa, mailDe('jefe'), CLAVE)
    await pa.goto(`${APP}/plataforma`, { waitUntil: 'networkidle' })
    const lista = await texto(pa)
    anotar(lista.includes(NOMBRE_LOCAL), 'el local nuevo aparece en la plataforma')
    await pa.goto(`${APP}/plataforma/${SLUG}`, { waitUntil: 'networkidle' })
    anotar((await texto(pa)).includes('Se dio de alta solo'), 'marcado como "Se dio de alta solo"')

    await pa.getByRole('button', { name: 'Pausar para revisarlo' }).click()
    await pa.getByRole('button', { name: 'Sí, pausar' }).click()
    await pa.waitForFunction(() => document.body.innerText.includes('Reactivar'), null, { timeout: 30_000 })
    const pausado = await uno(`select estado, pausa_motivo from public.locales where id = $1`, [localId])
    anotar(pausado?.estado === 'suspendido' && pausado?.pausa_motivo === 'revision', 'el admin lo pausa para revisarlo', JSON.stringify(pausado))

    const pv = await nuevaPagina('celu')
    await pv.goto(`${APP}/${SLUG}`, { waitUntil: 'networkidle' })
    const publico = await texto(pv)
    anotar(publico.includes('no está tomando turnos') && !/revis|pausad|pago/i.test(publico), 'el público ve un aviso, sin el motivo')
    anotar((await pv.getByRole('link', { name: 'Escribir por WhatsApp' }).count()) === 1, 'con un botón para escribirle al local por WhatsApp')
    anotar(await sinScrollDeCostado(pv), 'el aviso, en el celu, sin scroll de costado')
    await pv.screenshot({ path: resolve(CAPTURAS, 'alta-pausado-celu.png'), fullPage: true })
    await pv.goto(`${APP}/${SLUG}/reservar`, { waitUntil: 'networkidle' })
    anotar((await pv.getByRole('button', { name: 'Confirmar reserva' }).count()) === 0 && (await texto(pv)).includes('no está tomando turnos'), 'y no puede reservar')
    await pd.goto(`${APP}/${SLUG}/admin/dashboard`, { waitUntil: 'networkidle' })
    anotar((await texto(pd)).includes('Tu página está pausada mientras la revisamos'), 'la dueña entra a su panel y ve que la están revisando')
    const turnosSiguen = await uno(`select count(*)::int as n from public.turnos where local_id = $1`, [localId])
    anotar(turnosSiguen?.n === 1, 'no se borró nada (su turno sigue)')

    await pa.getByRole('button', { name: 'Reactivar' }).click()
    await pa.getByRole('button', { name: 'Sí, reactivar' }).click()
    await pa.waitForFunction(() => document.body.innerText.includes('Pausar por falta de pago'), null, { timeout: 30_000 })
    await pa.getByRole('button', { name: 'Pausar por falta de pago' }).click()
    await pa.getByRole('button', { name: 'Sí, pausar' }).click()
    await pa.waitForFunction(() => document.body.innerText.includes('Reactivar'), null, { timeout: 30_000 })
    anotar((await uno(`select pausa_motivo from public.locales where id = $1`, [localId]))?.pausa_motivo === 'pago', 'reactivado y pausado otra vez, ahora por el pago')
    await pd.goto(`${APP}/${SLUG}/admin/dashboard`, { waitUntil: 'networkidle' })
    const panelPausado = await texto(pd)
    anotar(panelPausado.includes('Tu página está pausada') && panelPausado.includes('Apenas pagás, vuelve'), 'la dueña ve que se pausó por el pago y que vuelve apenas paga')

    const precio = (await uno(`select precio_ars from public.planes where codigo = 'pro'`))?.precio_ars
    await pa.getByRole('button', { name: 'Anotar un pago' }).click()
    const monto = pa.getByLabel('Cuánto pagó (pesos)')
    anotar((await monto.inputValue()) === String(precio), 'el monto sugerido es el precio del plan', `${await monto.inputValue()} / ${precio}`)
    await pa.getByRole('button', { name: 'Anotar el pago' }).click()
    await pa.getByRole('button', { name: 'Sí, anotar' }).click()
    await pa.waitForFunction(() => document.body.innerText.includes('Pago anotado'), null, { timeout: 30_000 }).catch(() => {})
    anotar((await texto(pa)).includes('Su página volvió a andar'), 'anotar el pago avisa que la página volvió')
    const pagado = await uno(`select l.estado, l.pausa_motivo, l.pagado_hasta, l.gratis_hasta,
                                     (select count(*)::int from public.pagos_de_locales p where p.local_id = l.id) as pagos,
                                     (select monto from public.pagos_de_locales p where p.local_id = l.id limit 1) as monto
                                from public.locales l where l.id = $1`, [localId])
    anotar(pagado?.estado === 'activo' && pagado?.pausa_motivo === null && pagado?.pagos === 1 && Number(pagado?.monto) === Number(precio),
      'en la base: activo otra vez, con el pago anotado', JSON.stringify(pagado))
    anotar(pagado?.pagado_hasta && new Date(pagado.pagado_hasta) > new Date(pagado.gratis_hasta), 'y pago hasta después de la prueba gratis', `${pagado?.pagado_hasta} / ${pagado?.gratis_hasta}`)
    await pv.goto(`${APP}/${SLUG}`, { waitUntil: 'networkidle' })
    anotar(!(await texto(pv)).includes('no está tomando turnos'), 'la página vuelve tal cual')
    await pv.context().close()
    await pa.context().close()
  }

  // ─── 12. Las pantallas del alta, en todos los tamaños ─────────────────────
  titulo('12. Las pantallas del alta, de 320 a 1920 px, en Chromium y en WebKit')
  {
    const otroNavegador = await webkit.launch({ headless: true }).catch(() => null)
    if (!otroNavegador) anotar(false, 'WebKit no está instalado', 'npx playwright install webkit (en codigo-rojo-web)')
    // Una cuenta sin local, para ver /empezar/local (la del link de confirmación, que quedó sin local).
    const sinLocal = { email: mailDe('conlink'), clave: CLAVE }
    for (const [nombreNav, nav] of [['Chromium', navegador], ['WebKit', otroNavegador]]) {
      if (!nav) continue
      // Se entra una vez por cuenta y se reusa la sesión (Supabase pone un tope a los inicios de sesión).
      const sesiones = {}
      for (const [clave, cuentaDe] of [['sinLocal', sinLocal], ['duena', { email: MAIL_DUENA, clave: CLAVE }]]) {
        const ctx = await nav.newContext()
        await entrar(await ctx.newPage(), cuentaDe.email, cuentaDe.clave)
        sesiones[clave] = await ctx.storageState()
        await ctx.close()
      }
      for (const ancho of [320, 375, 768, 1024, 1440, 1920]) {
        const malos = []
        for (const [ruta, sesion] of [['/empezar', null], ['/empezar/local', 'sinLocal'], ['/empezar/listo', 'duena']]) {
          const ctx = await nav.newContext({ viewport: { width: ancho, height: 900 }, ...(sesion && { storageState: sesiones[sesion] }) })
          const p = await ctx.newPage()
          await p.goto(`${APP}${ruta}`, { waitUntil: 'networkidle' })
          if (new URL(p.url()).pathname !== ruta) malos.push(`${ruta} → ${new URL(p.url()).pathname}`)
          else if (!(await sinScrollDeCostado(p))) malos.push(`${ruta} con scroll de costado`)
          if (ancho === 1440 || ancho === 320) {
            await p.screenshot({ path: resolve(CAPTURAS, `alta${ruta.replace(/\//g, '-')}-${ancho}-${nombreNav.toLowerCase()}.png`), fullPage: true })
          }
          await ctx.close()
        }
        anotar(malos.length === 0, `${nombreNav}, ${ancho} px: /empezar, /empezar/local y /empezar/listo`, malos.join(' · '))
      }
    }
    if (otroNavegador) await otroNavegador.close()
  }
  await pd.context().close()
} catch (e) {
  fallas++
  console.error(`\n✗ La prueba se cortó: ${e.message}`)
} finally {
  await navegador.close()
  // ─── Limpieza: todo lo que se creó ──────────────────────────────────────
  const cuentas = (await q(`select id from auth.users where email like $1`, [`%.${marca}@example.com`])).map((f) => f.id)
  const ids = (await q(`select id from public.locales where slug = $1 or creado_por = any($2::uuid[])`, [SLUG, cuentas])).map((f) => f.id)
  if (ids.length) {
    for (const t of ['pagos_de_locales', 'transacciones', 'pedidos', 'turnos', 'mp_conexion', 'horarios', 'ausencias', 'resenas', 'productos', 'servicios', 'categorias', 'barberos', 'membresias']) {
      await q(`delete from public.${t} where local_id = any($1::uuid[])`, [ids])
    }
    await q(`delete from public.locales where id = any($1::uuid[])`, [ids])
  }
  if (cuentas.length) await q(`delete from public.equipo where user_id = any($1::uuid[])`, [cuentas])
  await db.end()
  for (const id of cuentas) await admin('DELETE', `/auth/v1/admin/users/${id}`)
  if (resendPropio) resendPropio.kill()
}

console.log(fallas === 0 ? '\n✓ El alta sola anda de punta a punta.' : `\n✗ ${fallas} control(es) fallaron.`)
process.exit(fallas === 0 ? 0 : 1)
