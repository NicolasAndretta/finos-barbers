/**
 * scripts/probar-sin-cuenta.mjs
 *
 * Prueba reservar sin cuenta y todo lo que vino con eso (migraciones 0020 y
 * 0021, decisiones de Nico del 11 y el 12/11/2026):
 *
 *   1. Reservar sin cuenta, en el celu: nombre, WhatsApp y mail. Sin seña, el
 *      turno queda confirmado al instante, y la pantalla muestra el link.
 *   2. La página del link: muestra el turno, no se indexa, y un link inventado
 *      o de otro local no muestra nada.
 *   3. El tope: hasta 5 turnos por venir con el mismo WhatsApp o mail en un
 *      local. Los cancelados y los que ya pasaron no cuentan.
 *   4. El plazo para cancelar lo elige el local, y cada turno guarda el que
 *      regía al reservar.
 *   5. Dos reservas a la vez que se pisan (a medias): entra una sola.
 *   6. Reseñas por link: solo si el local marcó "vino", hasta 14 días, una vez.
 *   7. El panel del dueño: el nombre y el WhatsApp de quien reservó sin cuenta,
 *      y marcar "vino" a varios turnos seleccionados.
 *   8. La caja: la seña entra al confirmarla, el saldo con "Cobrado", "vino"
 *      no anota plata, y un turno anotado a la antigua no se duplica.
 *   9. El exportado y lo que no se ve desde afuera.
 *  10. Todos los tamaños, sin scroll de costado.
 *
 * Solo DESARROLLO: arma un local de prueba y lo borra al final. Necesita la
 * app levantada:
 *   NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 npm run build
 *   NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 npx next start -H 127.0.0.1 -p 3000
 */
import { createRequire } from 'module'
import { createHash, randomBytes } from 'crypto'
import { mkdirSync } from 'fs'
import { resolve } from 'path'
import { leerEnv } from './lib/entorno.mjs'

const PROYECTO = resolve(import.meta.dirname, '..')
const APP = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '')
const CAPTURAS = resolve(PROYECTO, '_e2e_shots')

const env = leerEnv(resolve(PROYECTO, '.env.local'))
if ((env.SUPABASE_ENTORNO || '').toLowerCase() !== 'desarrollo') {
  console.error('✗ .env.local no dice SUPABASE_ENTORNO=desarrollo: esta prueba crea y borra datos, solo corre en desarrollo.')
  process.exit(1)
}
function cargarPlaywright() {
  for (const lugar of [PROYECTO, resolve(PROYECTO, '../codigo-rojo-web')]) {
    try { return createRequire(resolve(lugar, 'package.json'))('playwright') } catch { /* el siguiente */ }
  }
  console.error('✗ No encuentro Playwright. Instalalo en codigo-rojo-web: npm ci && npx playwright install chromium')
  process.exit(1)
}
const { chromium } = cargarPlaywright()
const pg = createRequire(resolve(PROYECTO, 'package.json'))('pg')
try {
  await fetch(`${APP}/roble`, { signal: AbortSignal.timeout(10_000) })
} catch {
  console.error(`✗ La app no responde en ${APP}. Levantala primero (ver el comentario de arriba de este archivo).`)
  process.exit(1)
}

const SB = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')
const PUBLICA = env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const MAESTRA = env.SUPABASE_SERVICE_ROLE_KEY
const admin = (metodo, ruta, cuerpo) => fetch(`${SB}${ruta}`, {
  method: metodo,
  headers: { apikey: MAESTRA, Authorization: `Bearer ${MAESTRA}`, 'Content-Type': 'application/json' },
  body: cuerpo ? JSON.stringify(cuerpo) : undefined,
}).then((r) => r.json().catch(() => ({})))
async function pedir(metodo, ruta, { token, cuerpo, llave = PUBLICA } = {}) {
  const r = await fetch(`${SB}${ruta}`, {
    method: metodo,
    headers: { apikey: llave, Authorization: `Bearer ${token ?? llave}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const datos = await r.json().catch(() => null)
  return { ok: r.ok, datos, mensaje: datos?.message ?? '', codigo: datos?.code ?? '' }
}
const servidor = (funcion, cuerpo) => pedir('POST', `/rest/v1/rpc/${funcion}`, { llave: MAESTRA, cuerpo })
const comoCuenta = (token, funcion, cuerpo) => pedir('POST', `/rest/v1/rpc/${funcion}`, { token, cuerpo })
async function sesion(cuenta) {
  return (await pedir('POST', '/auth/v1/token?grant_type=password', { cuerpo: { email: cuenta.email, password: cuenta.clave } })).datos?.access_token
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
const SLUG = `sin-cuenta-${sello}`
const WHATSAPP = '5491100000099'
const MAIL = `invitado.${sello}@example.com`
const cuentas = []
let localId = null
let fallas = 0
const anotar = (ok, texto, detalle = '') => { if (!ok) fallas++; console.log(`  ${ok ? '✓' : '✗'} ${texto}${!ok && detalle ? ` — ${detalle}` : ''}`) }
const titulo = (t) => console.log(`\n${t}`)

async function crearCuenta(nombre) {
  const email = `${nombre}.sincuenta.${sello}@example.com`
  const clave = `Prueba-${sello}-x`
  const { id } = await admin('POST', '/auth/v1/admin/users', { email, password: clave, email_confirm: true, user_metadata: { nombre, apellido: 'Prueba' } })
  cuentas.push(id)
  return { id, email, clave }
}
const PANTALLA = { compu: { viewport: { width: 1280, height: 860 } }, celu: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } }
async function nuevaPagina(pantalla = 'compu') {
  return (await navegador.newContext(PANTALLA[pantalla])).newPage()
}
async function entrar(p, cuenta) {
  await p.goto(`${APP}/login?local=${SLUG}`, { waitUntil: 'networkidle' })
  await p.fill('#email', cuenta.email); await p.fill('#password', cuenta.clave)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }), p.click('button[type="submit"]')])
}
const texto = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const sinScrollDeCostado = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const huella = (token) => createHash('sha256').update(token).digest('hex')
const nuevoToken = () => randomBytes(32).toString('base64url')

/** Una fecha (AAAA-MM-DD) a `dias` días, en la PC. */
const enDias = (dias) => { const d = new Date(); d.setDate(d.getDate() + dias); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** El día y la hora (en Buenos Aires) dentro de `horas` horas, redondeado al minuto. */
const enHoras = (horas) => uno(`select to_char(t, 'YYYY-MM-DD') as fecha, to_char(t, 'HH24:MI:00') as hora
                                  from (select date_trunc('minute', now() at time zone 'America/Argentina/Buenos_Aires' + make_interval(mins => $1)) as t) x`, [Math.round(horas * 60)])

try {
  // ─── El local de prueba ────────────────────────────────────────────────────
  localId = (await uno(
    `insert into public.locales (slug, nombre, estado, rubro, ciudad, whatsapp, alias_pago, sena_porcentaje, plan, cancelacion_horas)
     values ($1, 'Barbería Sin Cuenta', 'activo', 'barberia', 'CABA', '5491100000055', 'sin.cuenta.prueba', 0, 'pro', 2) returning id`, [SLUG])).id
  const barbero = (await uno(`insert into public.barberos (nombre, apellido, local_id) values ('Tito', 'Prueba', $1) returning id`, [localId])).id
  const servicio = (await uno(`insert into public.servicios (nombre, descripcion, precio, duracion_minutos, local_id) values ('Corte Sin Cuenta', 'Prueba', 10000, 30, $1) returning id`, [localId])).id
  await q(`insert into public.horarios (local_id, dia_semana, desde, hasta) select $1, d, '08:00', '23:00' from generate_series(0, 6) d`, [localId])
  const dueno = await crearCuenta('dueno')
  const cualquiera = await crearCuenta('cualquiera')
  await q(`insert into public.membresias (user_id, local_id, rol) values ($1, $2, 'dueno')`, [dueno.id, localId])
  const tDueno = await sesion(dueno)
  const tCualquiera = await sesion(cualquiera)

  /** Reservar como lo hace el servidor de la app. */
  const reservar = (fecha, hora, extra = {}) => {
    const token = extra.token ?? nuevoToken()
    return servidor('reservar_turno', {
      p_local: localId, p_barbero: barbero, p_servicio: servicio, p_fecha: fecha, p_hora: hora, p_metodo: 'transferencia',
      p_cliente: null, p_nombre: 'Invitado Prueba', p_telefono: extra.telefono ?? WHATSAPP, p_email: extra.email ?? MAIL, p_token: token,
    }).then((r) => ({ ...r, token }))
  }

  // ─── 1. Reservar sin cuenta, en el celu ────────────────────────────────────
  titulo('1. Reservar sin cuenta, en el celu')
  const fechaUI = enDias(4)
  let tokenUI = ''
  {
    const p = await nuevaPagina('celu')
    await p.goto(`${APP}/${SLUG}/reservar`, { waitUntil: 'networkidle' })
    anotar(new URL(p.url()).pathname === `/${SLUG}/reservar`, 'sin sesión, la reserva se ve (no manda al login)')
    await p.getByRole('button', { name: /Corte Sin Cuenta/ }).click()
    await p.getByRole('button', { name: /Tito/ }).click()
    await p.fill('input[type="date"]', fechaUI)
    await p.getByRole('button', { name: '11:00', exact: true }).click({ timeout: 30_000 })
    const resumen = await texto(p)
    anotar(resumen.includes('¿Ya tenés cuenta? Entrá') && resumen.includes('Podés cancelarlo hasta 2 horas antes'), 'pide los datos, ofrece entrar con la cuenta, y dice hasta cuándo se cancela')
    anotar(await p.getByText('¿Cómo querés dejar la seña?').count() === 0, 'sin seña en este local: no pregunta cómo pagarla')
    await p.fill('input[name="nombre"]', 'Invitado Prueba')
    await p.fill('input[name="telefono"]', '+54 9 11 0000-0099')
    await p.fill('input[name="email"]', MAIL)
    await p.screenshot({ path: resolve(CAPTURAS, 'sin-cuenta-datos-celu.png'), fullPage: true })
    await p.getByRole('button', { name: 'Confirmar reserva' }).click()
    await p.getByText('¡Turno confirmado!').waitFor({ timeout: 30_000 })
    const link = await p.locator('input[aria-label="El link de tu turno"]').inputValue()
    tokenUI = link.split('/mi-turno/')[1] ?? ''
    anotar(link.startsWith(`${APP}/${SLUG}/mi-turno/`) && /^[A-Za-z0-9_-]{43}$/.test(tokenUI), 'la pantalla muestra el link del turno', link)
    anotar(await p.getByRole('link', { name: 'Guardarlo en mi WhatsApp' }).count() === 1 && await p.getByRole('button', { name: 'Copiar el link' }).count() === 1,
      'con "Copiar el link" y "Guardarlo en mi WhatsApp"')
    const wa = await p.getByRole('link', { name: 'Guardarlo en mi WhatsApp' }).getAttribute('href')
    anotar(wa.startsWith('https://wa.me/?text=') && !wa.includes('5491100000055'), 'el WhatsApp abre el del cliente (sin número): nunca le manda el link al local')
    anotar(await sinScrollDeCostado(p), 'la confirmación, en el celu, sin scroll de costado')
    await p.screenshot({ path: resolve(CAPTURAS, 'sin-cuenta-listo-celu.png'), fullPage: true })
    const t = await uno(`select cliente_id, cliente_nombre, cliente_telefono, cliente_email, estado, link_huella, cancelacion_horas
                           from public.turnos where local_id = $1 and fecha = $2`, [localId, fechaUI])
    anotar(t && t.cliente_id === null && t.cliente_nombre === 'Invitado Prueba' && t.cliente_telefono === WHATSAPP && t.cliente_email === MAIL,
      'el turno quedó sin cuenta, con el nombre, el WhatsApp (solo números) y el mail', JSON.stringify(t))
    anotar(t?.estado === 'confirmado', 'sin seña: confirmado al instante')
    anotar(t?.link_huella === huella(tokenUI) && !JSON.stringify(t).includes(tokenUI), 'en la base está la huella del link, no el link')
    anotar(t?.cancelacion_horas === 2, 'y el plazo del local (2 horas)')
    await p.context().close()
  }

  // ─── 2. La página del link ─────────────────────────────────────────────────
  titulo('2. La página del link')
  {
    const p = await nuevaPagina('celu')
    await p.goto(`${APP}/${SLUG}/mi-turno/${tokenUI}`, { waitUntil: 'networkidle' })
    const t = await texto(p)
    anotar(t.includes('Corte Sin Cuenta') && t.includes('Confirmado') && t.includes('Invitado Prueba'), 'muestra el turno, confirmado')
    anotar(await p.getByRole('button', { name: 'Cancelar el turno' }).count() === 1, 'y se puede cancelar (falta mucho)')
    anotar(/noindex/.test(await p.locator('meta[name="robots"]').getAttribute('content').catch(() => '')), 'no se indexa')
    anotar(await p.locator('meta[name="referrer"][content="no-referrer"]').count() === 1, 'y no le pasa la dirección a otros sitios')
    anotar(await sinScrollDeCostado(p), 'en el celu, sin scroll de costado')
    await p.screenshot({ path: resolve(CAPTURAS, 'sin-cuenta-mi-turno-celu.png'), fullPage: true })
    await p.goto(`${APP}/${SLUG}/mi-turno/${nuevoToken()}`, { waitUntil: 'networkidle' })
    anotar((await texto(p)).includes('No encontramos ese turno'), 'un link inventado no muestra nada')
    await p.goto(`${APP}/roble/mi-turno/${tokenUI}`, { waitUntil: 'networkidle' })
    anotar((await texto(p)).includes('No encontramos ese turno'), 'el link en la página de otro local, tampoco')
    await p.context().close()
  }

  // ─── 3. El tope ────────────────────────────────────────────────────────────
  titulo('3. Hasta 5 turnos por venir con el mismo WhatsApp o mail')
  {
    // Uno que ya pasó, con el mismo WhatsApp: no cuenta.
    await q(`insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, cliente_nombre, cliente_telefono, cliente_email)
             values ($1, $2, $3, $4, '10:00', 'confirmado', 'Invitado Prueba', $5, $6)`, [localId, barbero, servicio, enDias(-2), WHATSAPP, MAIL])
    const f = enDias(5)
    const r = []
    for (const [hora, telefono, email] of [['10:00:00', '11 0000-0099', MAIL], ['11:00:00', WHATSAPP, `otro.${sello}@example.com`], ['12:00:00', '+5491100000099', MAIL.toUpperCase()], ['13:00:00', WHATSAPP, MAIL]]) {
      r.push(await reservar(f, hora, { telefono, email }))
    }
    anotar(r.every((x) => x.ok), 'con el de la pantalla, 5 turnos por venir (el WhatsApp con o sin código de país es el mismo)', r.map((x) => x.mensaje).join(' | '))
    const sexto = await reservar(f, '14:00:00')
    anotar(!sexto.ok && sexto.codigo === 'RT001' && /5 turnos/.test(sexto.mensaje), 'el sexto, no', sexto.mensaje)
    const cancelo = await servidor('cancelar_por_link', { p_token: r[0].token })
    const ahora = await reservar(f, '14:00:00')
    anotar(cancelo.ok && ahora.ok, 'cancelado uno, se libera el lugar (los cancelados no cuentan)')
    const otraPersona = await reservar(f, '15:00:00', { telefono: '5491166666666', email: `otra.${sello}@example.com` })
    anotar(otraPersona.ok, 'otra persona reserva sin problema')
    // Por mail: 5 turnos con el mismo mail y WhatsApp distintos; el sexto, no.
    const mailTope = `tope.${sello}@example.com`
    const f2 = enDias(10)
    const porMail = []
    for (let i = 0; i < 5; i++) porMail.push(await reservar(f2, `${String(10 + i).padStart(2, '0')}:00:00`, { telefono: `54911777700${i}0`, email: mailTope }))
    const sextoMail = await reservar(f2, '16:00:00', { telefono: '5491177770099', email: mailTope.toUpperCase() })
    anotar(porMail.every((x) => x.ok) && !sextoMail.ok && sextoMail.codigo === 'RT001', 'y por mail: con 5 turnos del mismo mail, el sexto no (aunque cambie el WhatsApp)')
  }

  // ─── 4. El plazo para cancelar ─────────────────────────────────────────────
  titulo('4. El plazo para cancelar, por local y por turno')
  {
    const telefonoPlazo = (n) => ({ telefono: `54911222200${n}`, email: `plazo${n}.${sello}@example.com` })
    await q(`update public.locales set cancelacion_horas = 6 where id = $1`, [localId])
    const a7 = await enHoras(7)
    const a5 = await enHoras(5)
    const tA = await reservar(a7.fecha, a7.hora, telefonoPlazo(1))
    const tB = await reservar(a5.fecha, a5.hora, { ...telefonoPlazo(2) })
    anotar(tA.ok && tB.ok && tA.datos?.cancelacion_horas === 6, 'con el plazo del local en 6 horas, el turno guarda 6')
    const cA = await servidor('cancelar_por_link', { p_token: tA.token })
    const cB = await servidor('cancelar_por_link', { p_token: tB.token })
    anotar(cA.ok, 'a 7 horas: se cancela')
    anotar(!cB.ok && cB.codigo === 'RT003', 'a 5 horas: no (ya pasó el plazo)', cB.mensaje)
    const tC = await reservar(a7.fecha, a7.hora, telefonoPlazo(3))
    await q(`update public.locales set cancelacion_horas = 48 where id = $1`, [localId])
    const a7b = await enHoras(7.5)
    const tD = await reservar(a7b.fecha, a7b.hora, telefonoPlazo(4))
    const vC = (await servidor('turno_por_link', { p_token: tC.token })).datos
    const vD = (await servidor('turno_por_link', { p_token: tD.token })).datos
    anotar(vC?.cancelacion_horas === 6 && vC?.en_plazo === true, 'el local cambia a 48 horas: el turno reservado antes sigue con 6 (y se puede cancelar)')
    anotar(vD?.cancelacion_horas === 48 && vD?.en_plazo === false, 'el reservado después tiene 48 (y ya no se puede cancelar solo)')
    const pD = await nuevaPagina('celu')
    await pD.goto(`${APP}/${SLUG}/mi-turno/${tD.token}`, { waitUntil: 'networkidle' })
    anotar(await pD.getByRole('button', { name: 'Cancelar el turno' }).count() === 0 && (await texto(pD)).includes('Escribirle por WhatsApp'),
      'fuera de plazo, la página muestra el WhatsApp del local en vez de cancelar')
    await pD.screenshot({ path: resolve(CAPTURAS, 'sin-cuenta-fuera-de-plazo-celu.png'), fullPage: true })
    await pD.context().close()
    await q(`update public.locales set cancelacion_horas = 2 where id = $1`, [localId])
  }

  // ─── 5. Dos reservas a la vez que se pisan a medias ───────────────────────
  titulo('5. Dos reservas a la vez que se pisan a medias')
  {
    const f = enDias(6)
    const [x, y] = await Promise.all([
      reservar(f, '16:00:00', { telefono: '5491133330001', email: `carrera1.${sello}@example.com` }),
      reservar(f, '16:15:00', { telefono: '5491133330002', email: `carrera2.${sello}@example.com` }),
    ])
    const entraron = [x, y].filter((r) => r.ok).length
    const frenada = [x, y].find((r) => !r.ok)
    anotar(entraron === 1 && frenada?.codigo === 'RT002', 'de 16:00 a 16:30 y de 16:15 a 16:45, a la vez: entra una sola', `${entraron} entraron; ${frenada?.mensaje ?? ''}`)
  }

  // ─── 6. Reseñas por link ───────────────────────────────────────────────────
  titulo('6. Reseñas por link: solo si el local marcó que vino')
  {
    // Turnos de ayer a la tarde, uno cada media hora (no se pisan con los de la caja, a la mañana).
    let minutos = 18 * 60
    const pasado = async ({ completadoHaceDias = null, noVino = false } = {}) => {
      const token = nuevoToken()
      const hora = `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`
      minutos += 30
      const id = (await uno(
        `insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, cliente_nombre, cliente_telefono, cliente_email, link_huella, no_vino, completado_at)
         values ($1, $2, $3, $4, $5, 'confirmado', 'Invitado Prueba', '5491144440000', $6, $7, $8,
                 case when $9::integer is null then null else now() - make_interval(days => $9::integer) end) returning id`,
        [localId, barbero, servicio, enDias(-1), hora, `resena.${sello}@example.com`, huella(token), noVino, completadoHaceDias])).id
      return { id, token }
    }
    const t1 = await pasado()
    const antes = await servidor('dejar_resena_por_link', { p_token: t1.token, p_rating: 5, p_texto: 'Muy bueno' })
    anotar(!antes.ok && /marca que fuiste/.test(antes.mensaje), 'pasó la hora, pero el local no marcó "vino": todavía no', antes.mensaje)
    const ajeno = await comoCuenta(tCualquiera, 'marcar_asistencia', { p_turnos: [t1.id], p_marca: 'vino' })
    anotar(ajeno.ok && Number(ajeno.datos) === 0, 'una cuenta que no es del local no marca nada')
    const marca = await comoCuenta(tDueno, 'marcar_asistencia', { p_turnos: [t1.id], p_marca: 'vino' })
    anotar(marca.ok && Number(marca.datos) === 1, 'el dueño marca "vino"')
    const p = await nuevaPagina('celu')
    await p.goto(`${APP}/${SLUG}/mi-turno/${t1.token}`, { waitUntil: 'networkidle' })
    anotar((await texto(p)).includes('¿Cómo te fue?'), 'la página del link ofrece dejar la reseña')
    await p.getByLabel('Tu reseña').fill('Excelente atención')
    await p.getByRole('button', { name: 'Publicar reseña' }).click()
    await p.getByText('Ya dejaste tu reseña de este turno').waitFor({ timeout: 30_000 })
    const resena = await uno(`select nombre, cliente_id, turno_id, visible from public.resenas where turno_id = $1`, [t1.id])
    anotar(resena?.nombre === 'Invitado P.' && resena?.cliente_id === null && resena?.visible === true, 'quedó la reseña verificada, con nombre e inicial, sin cuenta', JSON.stringify(resena))
    await p.screenshot({ path: resolve(CAPTURAS, 'sin-cuenta-resena-celu.png'), fullPage: true })
    await p.context().close()
    const otraVez = await servidor('dejar_resena_por_link', { p_token: t1.token, p_rating: 1, p_texto: 'De nuevo' })
    anotar(!otraVez.ok && /Ya dejaste/.test(otraVez.mensaje), 'una sola vez')
    const viejo = await pasado({ completadoHaceDias: 15 })
    const tarde = await servidor('dejar_resena_por_link', { p_token: viejo.token, p_rating: 5, p_texto: 'Tarde' })
    anotar(!tarde.ok && /14 días/.test(tarde.mensaje), 'marcado hace 15 días: ya no', tarde.mensaje)
    const noVino = await pasado({ noVino: true })
    const sinIr = await servidor('dejar_resena_por_link', { p_token: noVino.token, p_rating: 5, p_texto: 'No fui' })
    anotar(!sinIr.ok, 'marcado "No vino": no')
    const vinoYNo = await comoCuenta(tDueno, 'marcar_asistencia', { p_turnos: [noVino.id], p_marca: 'vino' })
    const estadoNoVino = await uno('select no_vino, completado_at from public.turnos where id = $1', [noVino.id])
    anotar(vinoYNo.ok && estadoNoVino.no_vino === false && !!estadoNoVino.completado_at, '"Vino" y "No vino" no van juntos: marcar uno saca el otro')
  }

  // ─── 7. El panel del dueño ─────────────────────────────────────────────────
  titulo('7. El panel del dueño')
  {
    // Dos turnos que ya pasaron, sin marcar, para seleccionarlos.
    const ids = []
    for (const hora of ['08:00', '08:30']) {
      ids.push((await uno(`insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, cliente_nombre, cliente_telefono, cliente_email)
                           values ($1, $2, $3, $4, $5, 'confirmado', 'Seleccion Prueba', '5491155550000', $6) returning id`,
        [localId, barbero, servicio, enDias(-3), hora, `seleccion.${sello}@example.com`])).id)
    }
    const p = await nuevaPagina()
    await entrar(p, dueno)
    await p.goto(`${APP}/${SLUG}/admin/turnos`, { waitUntil: 'networkidle' })
    await p.getByText('Invitado Prueba').first().waitFor({ timeout: 30_000 })
    const t = await texto(p)
    anotar(t.includes('Invitado Prueba') && t.includes('(sin cuenta)'), 've el nombre de quien reservó sin cuenta')
    anotar(await p.locator(`a[href^="https://wa.me/${WHATSAPP}"]`).count() > 0, 'y su WhatsApp, para escribirle')
    let cuantas = 0
    for (const id of ids) {
      const casilla = p.locator(`[data-turno="${id}"] input[aria-label="Seleccionar este turno"]`)
      await casilla.waitFor({ timeout: 10_000 })
      await casilla.check()
      cuantas++
    }
    // La barra de los seleccionados se tiene que ver donde está el dueño (abajo, en el último que
    // eligió): pegada arriba quedaba tapada por el encabezado del panel (capturas del 02/12).
    await p.locator(`[data-turno="${ids.at(-1)}"]`).scrollIntoViewIfNeeded()
    const barraSeVe = await p.getByText('2 turnos seleccionados').evaluate((t) => {
      const barra = t.parentElement
      const r = barra.getBoundingClientRect()
      const encima = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height, 40) / 2)
      return r.top >= 0 && r.bottom <= window.innerHeight && barra.contains(encima)
    })
    anotar(barraSeVe, 'con dos turnos elegidos, la barra "Marcar que vinieron" se ve (no la tapa el encabezado)')
    await p.getByRole('button', { name: 'Marcar que vinieron' }).click()
    await p.getByText('Listo: turnos marcados.').waitFor({ timeout: 30_000 })
    const marcados = await q(`select completado_at from public.turnos where id = any($1::uuid[])`, [ids])
    anotar(cuantas === 2 && marcados.every((m) => m.completado_at), 'selecciona los dos que eligió y los marca "vino" juntos (nada se marca solo)')
    anotar(await sinScrollDeCostado(p), 'el panel de turnos, en compu, sin scroll de costado')
    await p.screenshot({ path: resolve(CAPTURAS, 'sin-cuenta-panel-compu.png'), fullPage: true })
    await p.setViewportSize(PANTALLA.celu.viewport)
    await p.reload({ waitUntil: 'networkidle' })
    anotar(await sinScrollDeCostado(p), 'y en el celu')
    await p.screenshot({ path: resolve(CAPTURAS, 'sin-cuenta-panel-celu.png'), fullPage: true })

    // El plazo, en "Datos del local".
    await p.goto(`${APP}/${SLUG}/admin/local`, { waitUntil: 'networkidle' })
    await p.selectOption('#cancelacion_horas', '24')
    await p.getByRole('button', { name: 'Guardar los datos' }).click()
    await p.getByText('Datos guardados').waitFor({ timeout: 30_000 })
    anotar((await uno(`select cancelacion_horas from public.locales where id = $1`, [localId])).cancelacion_horas === 24, '"Datos del local": el dueño elige el plazo (24 horas)')
    await q(`update public.locales set cancelacion_horas = 2 where id = $1`, [localId])

    // El exportado (sección 9): con la sesión del dueño.
    const csv = await (await p.context().request.get(`${APP}/${SLUG}/admin/exportar/turnos`)).text()
    anotar(csv.includes('Invitado Prueba') && csv.includes(WHATSAPP) && csv.includes('WhatsApp') && csv.includes('Con cuenta'), 'el exportado de turnos trae el nombre y el WhatsApp de quien reservó sin cuenta')
    await p.context().close()
  }

  // ─── 8. La caja ────────────────────────────────────────────────────────────
  titulo('8. La caja: solo plata que entró')
  {
    await q(`update public.locales set sena_porcentaje = 30, plan = 'premium' where id = $1`, [localId])
    const caja = async (turno) => (await q(`select tipo, concepto, monto::int as monto from public.transacciones where turno_id = $1 order by created_at`, [turno]))
      .map((c) => `${c.tipo}:${c.concepto ?? 'viejo'}:${c.monto}`).join(',')
    const r = await reservar(enDias(7), '10:00:00', { telefono: '5491199990000', email: `caja.${sello}@example.com` })
    anotar(r.ok && r.datos?.estado === 'pendiente' && Number(r.datos?.sena_monto) === 3000, 'con seña (30%): el turno nace pendiente, con su seña de $3.000')
    anotar(await caja(r.datos.id) === '', 'reservar no anota nada en la caja')
    const conf = await comoCuenta(tDueno, 'confirmar_sena_manual', { p_turno: r.datos.id })
    const t = await uno('select estado, sena_estado from public.turnos where id = $1', [r.datos.id])
    anotar(conf.ok && t.estado === 'confirmado' && t.sena_estado === 'pagada' && await caja(r.datos.id) === 'ingreso:sena:3000',
      '"Confirmar seña": confirmado, y la seña entra a la caja', await caja(r.datos.id))
    const ajena = await comoCuenta(tCualquiera, 'confirmar_sena_manual', { p_turno: r.datos.id })
    anotar(!ajena.ok, 'nadie de afuera confirma una seña')
    await comoCuenta(tDueno, 'confirmar_sena_manual', { p_turno: r.datos.id })
    anotar(await caja(r.datos.id) === 'ingreso:sena:3000', 'confirmarla dos veces no la anota dos veces')
    const cobro = await comoCuenta(tDueno, 'cobrar_saldo_turno', { p_turno: r.datos.id, p_cobrado: true })
    anotar(cobro.ok && await caja(r.datos.id) === 'ingreso:sena:3000,ingreso:saldo:7000', '"Cobrado": entra el saldo (el precio menos la seña)', await caja(r.datos.id))
    await comoCuenta(tDueno, 'cobrar_saldo_turno', { p_turno: r.datos.id, p_cobrado: false })
    anotar(await caja(r.datos.id) === 'ingreso:sena:3000', 'deshacer "Cobrado" saca el saldo')
    await q(`update public.turnos set fecha = $2 where id = $1`, [r.datos.id, enDias(-1)])
    await comoCuenta(tDueno, 'marcar_asistencia', { p_turnos: [r.datos.id], p_marca: 'vino' })
    anotar(await caja(r.datos.id) === 'ingreso:sena:3000', '"Vino" no anota plata')
    // Un turno de antes, anotado entero al confirmarlo (como hacía el código viejo).
    const viejo = (await uno(`insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, cliente_nombre, cliente_telefono, cliente_email, metodo_pago, sena_monto, sena_estado)
                              values ($1, $2, $3, $4, '09:00', 'confirmado', 'Viejo Prueba', '5491188880000', $5, 'transferencia', 3000, 'pendiente') returning id`,
      [localId, barbero, servicio, enDias(8), `viejo.${sello}@example.com`])).id
    await q(`insert into public.transacciones (local_id, tipo, categoria, monto, descripcion, fecha, origen, turno_id) values ($1, 'ingreso', 'servicios', 10000, 'Turno: Viejo Prueba', $2, 'turno', $3)`, [localId, enDias(8), viejo])
    await comoCuenta(tDueno, 'confirmar_sena_manual', { p_turno: viejo })
    await comoCuenta(tDueno, 'cobrar_saldo_turno', { p_turno: viejo, p_cobrado: true })
    anotar(await caja(viejo) === 'ingreso:viejo:10000', 'un turno anotado entero a la antigua no suma seña ni saldo (no se duplica)', await caja(viejo))
    await q(`update public.locales set sena_porcentaje = 0, plan = 'pro' where id = $1`, [localId])
  }

  // ─── 9. Lo que no se ve desde afuera ──────────────────────────────────────
  titulo('9. Lo que no se ve desde afuera')
  {
    const turnosPublico = await pedir('GET', `/rest/v1/turnos?local_id=eq.${localId}&select=id,cliente_nombre`)
    anotar(!turnosPublico.ok || (Array.isArray(turnosPublico.datos) && turnosPublico.datos.length === 0), 'la clave pública no ve ningún turno ni sus datos')
    const linkPublico = await pedir('POST', '/rest/v1/rpc/turno_por_link', { cuerpo: { p_token: tokenUI } })
    const reservaPublico = await pedir('POST', '/rest/v1/rpc/reservar_turno', { cuerpo: { p_local: localId } })
    anotar(!linkPublico.ok && !reservaPublico.ok, 'ni puede llamar a las funciones del link ni a la de reservar (solo el servidor)')
    const directo = await pedir('POST', '/rest/v1/turnos', { token: tCualquiera, cuerpo: { local_id: localId, cliente_id: cualquiera.id, barbero_id: barbero, servicio_id: servicio, fecha: enDias(9), hora: '10:00', estado: 'pendiente' } })
    anotar(!directo.ok, 'una cuenta no reserva escribiendo directo en la tabla (0022)')
  }

  // ─── 10. Todos los tamaños ─────────────────────────────────────────────────
  titulo('10. La reserva y el link, en todos los tamaños')
  for (const ancho of [320, 390, 768, 1024, 1280, 1920]) {
    const p = await (await navegador.newContext({ viewport: { width: ancho, height: ancho < 768 ? 844 : 900 } })).newPage()
    await p.goto(`${APP}/${SLUG}/reservar`, { waitUntil: 'networkidle' })
    const reserva = await sinScrollDeCostado(p)
    await p.goto(`${APP}/${SLUG}/mi-turno/${tokenUI}`, { waitUntil: 'networkidle' })
    const link = await sinScrollDeCostado(p)
    anotar(reserva && link, `a ${ancho} px, sin scroll de costado`)
    await p.context().close()
  }
} catch (e) {
  fallas++
  console.error(`\n✗ La prueba se cortó: ${e.message.split('\n')[0]}`)
} finally {
  await navegador.close()
  if (localId) {
    for (const t of ['transacciones', 'resenas', 'turnos', 'horarios', 'ausencias', 'servicios', 'barberos', 'membresias']) {
      await q(`delete from public.${t} where local_id = $1`, [localId])
    }
    await q(`delete from public.locales where id = $1`, [localId])
  }
  await db.end()
  for (const id of cuentas) await admin('DELETE', `/auth/v1/admin/users/${id}`)
}

console.log(fallas === 0 ? '\n✓ Reservar sin cuenta anda, con sus reglas.' : `\n✗ ${fallas} control(es) fallaron.`)
process.exit(fallas === 0 ? 0 : 1)
