/**
 * scripts/probar-recordatorios.mjs
 *
 * Los recordatorios por WhatsApp desde el inicio del panel (0025, 06/12/2026):
 * la lista de los turnos del próximo día con turnos, con un botón de WhatsApp
 * por cliente y el mensaje escrito. Lo manda el local: no sale nada solo.
 *
 * Qué prueba:
 *   1. La lista: el próximo día con turnos (acá, pasado mañana: mañana no hay),
 *      sin los cancelados ni los de otros días.
 *   2. El mensaje: el nombre, el local, el día, la hora, el servicio y con quién;
 *      si falta la seña, lo dice. Va al WhatsApp en formato internacional, y
 *      nunca lleva el link del turno. Sin WhatsApp, lo avisa.
 *   3. "Recordar": queda anotado en la base y se ve al volver; "Deshacer" lo saca.
 *   4. Quién puede: un cliente no puede marcar, nadie sin sesión tampoco, y un
 *      turno cancelado no se marca.
 *   5. Un local sin turnos en los próximos 7 días: lo dice, sin lista.
 *   6. De 320 a 1920, sin nada que se salga.
 *
 * Solo desarrollo: arma sus datos y los borra al final. La app tiene que estar
 * levantada (ver arriba de probar-cobros.mjs).
 */
import { createRequire } from 'module'
import { resolve } from 'path'
import { leerEnv } from './lib/entorno.mjs'

const PROYECTO = resolve(import.meta.dirname, '..')
const APP = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '')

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
  console.error(`✗ La app no responde en ${APP}. Levantala primero (ver arriba de probar-cobros.mjs).`)
  process.exit(1)
}

const SB = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')
const MAESTRA = env.SUPABASE_SERVICE_ROLE_KEY
const ANONIMA = env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const admin = (metodo, ruta, cuerpo) => fetch(`${SB}${ruta}`, {
  method: metodo,
  headers: { apikey: MAESTRA, Authorization: `Bearer ${MAESTRA}`, 'Content-Type': 'application/json' },
  body: cuerpo ? JSON.stringify(cuerpo) : undefined,
}).then((r) => r.json().catch(() => ({})))

const db = new pg.Client({ connectionString: env.SUPABASE_DB_URL })
try { await db.connect() } catch {
  console.error('✗ No me puedo conectar a la base de desarrollo. ¿Está prendido el Supabase local?')
  process.exit(1)
}
const q = async (sql, p = []) => (await db.query(sql, p)).rows
const uno = async (sql, p = []) => (await q(sql, p))[0]
const navegador = await chromium.launch({ headless: true })

const sello = Date.now()
const SLUG = `recordar-${sello}`
const SLUG_VACIO = `recordar-vacio-${sello}`
const cuentas = []
const locales = []
let fallas = 0
const anotar = (ok, texto, detalle = '') => { if (!ok) fallas++; console.log(`  ${ok ? '✓' : '✗'} ${texto}${!ok && detalle ? ` — ${detalle}` : ''}`) }
const titulo = (t) => console.log(`\n${t}`)
const texto = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')

async function crearCuenta(nombre, apellido) {
  const email = `${nombre.toLowerCase()}.recordar.${sello}@example.com`
  const clave = `Recordar-${sello}-x`
  const { id } = await admin('POST', '/auth/v1/admin/users', { email, password: clave, email_confirm: true, user_metadata: { nombre, apellido } })
  cuentas.push(id)
  return { id, email, clave }
}
async function entrar(p, cuenta) {
  await p.goto(`${APP}/login?local=${SLUG}`, { waitUntil: 'networkidle' })
  await p.fill('#email', cuenta.email); await p.fill('#password', cuenta.clave)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }), p.click('button[type="submit"]')])
}
/** Llama a marcar_recordado como esa cuenta (o sin sesión), directo a la base. */
async function marcarComo(cuenta, turno, recordado = true) {
  let token = ANONIMA
  if (cuenta) {
    const sesion = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: ANONIMA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cuenta.email, password: cuenta.clave }),
    }).then((r) => r.json())
    token = sesion.access_token
  }
  const r = await fetch(`${SB}/rest/v1/rpc/marcar_recordado`, {
    method: 'POST', headers: { apikey: ANONIMA, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_turno: turno, p_recordado: recordado }),
  })
  return { estado: r.status, cuerpo: await r.json().catch(() => ({})) }
}
const seSaleAlgo = (p) => p.evaluate(() => {
  if (document.documentElement.scrollWidth > window.innerWidth) return 'scroll de costado'
  for (const el of document.querySelectorAll('main *')) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.right > window.innerWidth + 1) {
      return `<${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 50)}"> "${(el.textContent || '').trim().slice(0, 40)}" (ancho ${Math.round(r.width)}, adentro de class="${String(el.parentElement?.className).slice(0, 50)}")`
    }
  }
  return ''
})
const recordadoEnLaBase = async (id) => Boolean((await uno('select recordado_at from public.turnos where id = $1', [id]))?.recordado_at)

try {
  const crearLocal = async (slug, nombre) => {
    const id = (await uno(
      `insert into public.locales (slug, nombre, estado, rubro, ciudad, whatsapp, alias_pago, sena_porcentaje)
       values ($1, $2, 'activo', 'barberia', 'Córdoba', '5491100000004', 'recordar.alias', 40) returning id`, [slug, nombre])).id
    locales.push(id)
    return id
  }
  const localId = await crearLocal(SLUG, 'Barbería Recuerdo')
  const vacioId = await crearLocal(SLUG_VACIO, 'Barbería Vacía')
  const beto = (await uno(`insert into public.barberos (nombre, apellido, local_id) values ('Beto', 'Recuerdo', $1) returning id`, [localId])).id
  const servicio = (await uno(`insert into public.servicios (nombre, precio, duracion_minutos, local_id) values ('Corte Recuerdo', 10000, 30, $1) returning id`, [localId])).id
  const duena = await crearCuenta('Duena', 'Recuerdo')
  const cliente = await crearCuenta('Clara', 'Recuerdo')
  await q(`insert into public.membresias (user_id, local_id, rol) values ($1, $2, 'dueno'), ($1, $3, 'dueno'), ($4, $2, 'cliente')`, [duena.id, localId, vacioId, cliente.id])

  // Mañana NO hay turnos: el próximo día con turnos es pasado mañana.
  const { hoy, dia2, dia3, dow2 } = await uno(`
    select to_char(h, 'YYYY-MM-DD') as hoy, to_char(h + 2, 'YYYY-MM-DD') as dia2, to_char(h + 3, 'YYYY-MM-DD') as dia3,
           extract(dow from h + 2)::int as dow2
      from (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as h) x`)
  const turno = async (fecha, hora, estado, datos = {}) => (await uno(
    `insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, metodo_pago, sena_monto, sena_estado,
                                 cliente_id, cliente_nombre, cliente_telefono, cliente_email)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 'pendiente', $9, $10, $11, $12) returning id`,
    [localId, beto, servicio, fecha, hora, estado, datos.metodo ?? null, datos.sena ?? 0,
     datos.cliente ?? null, datos.nombre ?? null, datos.telefono ?? null, datos.email ?? null])).id
  const t1 = await turno(dia2, '10:00', 'confirmado', { nombre: 'Martín Gómez', telefono: '1123456789' })
  const t2 = await turno(dia2, '11:00', 'pendiente', { nombre: 'Lucía Pérez', telefono: '5491198765432', metodo: 'transferencia', sena: 4000 })
  const t3 = await turno(dia2, '12:00', 'cancelado', { nombre: 'Cancelado Prueba', telefono: '1122223333' })
  const t4 = await turno(dia2, '13:00', 'confirmado', { cliente: cliente.id })
  const t5 = await turno(dia3, '10:00', 'confirmado', { nombre: 'Otro Día', telefono: '1144445555' })
  const t0 = await turno(hoy, '23:59', 'confirmado', { nombre: 'De Hoy', telefono: '1166667777' })

  // ─── 1. La lista ───────────────────────────────────────────────────────────
  titulo('1. En el celu: la lista del próximo día con turnos')
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  // El botón abre WhatsApp en otra pestaña: acá no sale a internet.
  await ctx.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'WhatsApp (de mentira)' }))
  const p = await ctx.newPage()
  await entrar(p, duena)
  await p.goto(`${APP}/${SLUG}/admin/dashboard`, { waitUntil: 'networkidle' })
  const seccion = p.locator('section[aria-labelledby="recordatorios-titulo"]')
  await seccion.waitFor({ timeout: 30_000 })
  const [, mes2, d2] = dia2.split('-')
  const nombreDia = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][dow2]
  const encabezado = await texto(seccion.locator('h2'))
  anotar(encabezado === `Recordatorios · turnos del ${nombreDia} ${Number(d2)}/${Number(mes2)}`, 'mañana no hay turnos: muestra los de pasado mañana, con el día', encabezado)
  const ids = await seccion.locator('[data-recordatorio]').evaluateAll((els) => els.map((e) => e.getAttribute('data-recordatorio')))
  anotar(ids.join(',') === [t1, t2, t4].join(','), 'tres turnos, por hora: sin el cancelado, sin el de otro día y sin el de hoy', JSON.stringify(ids))
  anotar((await texto(seccion)).includes('0 de 3 recordados'), 'dice cuántos van recordados (0 de 3)')

  // ─── 2. El mensaje ─────────────────────────────────────────────────────────
  titulo('2. El mensaje de cada uno')
  const fila = (id) => seccion.locator(`[data-recordatorio="${id}"]`)
  const hrefDe = async (id) => (await fila(id).getByRole('link', { name: 'Recordar por WhatsApp' }).getAttribute('href').catch(() => '')) || ''
  const h1 = await hrefDe(t1)
  const m1 = decodeURIComponent(h1.split('?text=')[1] || '')
  anotar(h1.startsWith('https://wa.me/5491123456789?text='), 'va al WhatsApp del cliente, con el 549 (11 2345-6789 → 5491123456789)', h1.slice(0, 40))
  anotar(m1 === `¡Hola Martín! Te recuerdo tu turno en Barbería Recuerdo el ${nombreDia} ${Number(d2)}/${Number(mes2)} a las 10:00 (Corte Recuerdo con Beto). Si no podés venir, avisame por acá. ¡Te esperamos!`,
    'el mensaje: nombre, local, día, hora, servicio y con quién', m1)
  anotar(!/mi-turno|http/.test(m1), 'y no lleva el link del turno')
  const m2 = decodeURIComponent((await hrefDe(t2)).split('?text=')[1] || '')
  anotar(m2.includes('Todavía falta la seña de $4.000 para confirmarlo.') && (await texto(fila(t2))).includes('falta la seña'), 'si falta la seña, el mensaje y la lista lo dicen', m2)
  anotar((await texto(fila(t4))).includes('No dejó WhatsApp') && await fila(t4).getByRole('link').count() === 0, 'un turno sin WhatsApp lo avisa, sin botón')

  // ─── 3. Recordar y deshacer ────────────────────────────────────────────────
  titulo('3. "Recordar" queda anotado, y se puede deshacer')
  const [pestana] = await Promise.all([ctx.waitForEvent('page'), fila(t1).getByRole('link', { name: 'Recordar por WhatsApp' }).click()])
  await pestana.waitForLoadState().catch(() => {})
  anotar(pestana.url().startsWith('https://wa.me/5491123456789'), 'se abre WhatsApp en otra pestaña (el panel queda donde estaba)', pestana.url().slice(0, 40))
  await pestana.close()
  await fila(t1).getByText('✓ Recordado').waitFor({ timeout: 30_000 })
  for (let i = 0; i < 20 && !(await recordadoEnLaBase(t1)); i++) await p.waitForTimeout(250)
  anotar(await recordadoEnLaBase(t1), 'queda anotado en la base')
  anotar((await texto(seccion)).includes('1 de 3 recordados'), 'y el contador sube (1 de 3)')
  await p.reload({ waitUntil: 'networkidle' })
  anotar(await fila(t1).getByText('✓ Recordado').count() === 1 && await fila(t1).getByRole('link', { name: 'Mandar de nuevo' }).count() === 1,
    'al volver a entrar sigue recordado, con "Mandar de nuevo"')
  await fila(t1).getByRole('button', { name: 'Deshacer' }).click()
  await fila(t1).getByRole('link', { name: 'Recordar por WhatsApp' }).waitFor({ timeout: 30_000 })
  for (let i = 0; i < 20 && (await recordadoEnLaBase(t1)); i++) await p.waitForTimeout(250)
  anotar(!(await recordadoEnLaBase(t1)), '"Deshacer" lo saca de la base')

  // ─── 4. Quién puede ────────────────────────────────────────────────────────
  titulo('4. Quién puede marcar')
  const comoCliente = await marcarComo(cliente, t4)
  anotar(comoCliente.estado >= 400 && comoCliente.cuerpo?.code === '42501' && !(await recordadoEnLaBase(t4)), 'un cliente del local no puede (ni en su propio turno)', JSON.stringify(comoCliente))
  const sinSesion = await marcarComo(null, t1)
  anotar(sinSesion.estado >= 400 && !(await recordadoEnLaBase(t1)), 'sin sesión, tampoco', JSON.stringify(sinSesion))
  const cancelado = await marcarComo(duena, t3)
  anotar(cancelado.estado >= 400 && /cancelado/.test(cancelado.cuerpo?.message || '') && !(await recordadoEnLaBase(t3)), 'un turno cancelado no se marca', JSON.stringify(cancelado))
  const laDuena = await marcarComo(duena, t2)
  anotar(laDuena.estado === 200 && await recordadoEnLaBase(t2), 'la dueña, sí')

  // ─── 5. Sin turnos ─────────────────────────────────────────────────────────
  titulo('5. Un local sin turnos en los próximos 7 días')
  await p.goto(`${APP}/${SLUG_VACIO}/admin/dashboard`, { waitUntil: 'networkidle' })
  anotar((await texto(p.locator('main'))).includes('Recordatorios: no hay turnos en los próximos 7 días.') && await p.locator('section[aria-labelledby="recordatorios-titulo"]').count() === 0,
    'lo dice, sin lista')

  // ─── 6. Todos los anchos ───────────────────────────────────────────────────
  titulo('6. El inicio con la lista, de 320 a 1920')
  const malos = []
  for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width: ancho, height: 900 })
    await p.goto(`${APP}/${SLUG}/admin/dashboard`, { waitUntil: 'networkidle' })
    const problema = await seSaleAlgo(p)
    if (problema) malos.push(`${ancho}: ${problema}`)
  }
  anotar(malos.length === 0, 'sin nada que se salga del ancho', malos.join(' · '))
  await ctx.close()
  void t5; void t0
} catch (e) {
  fallas++
  console.error(`\n✗ La prueba se cortó: ${e.message.split('\n')[0]}`)
} finally {
  await navegador.close()
  for (const id of locales) {
    for (const tabla of ['turnos', 'horarios', 'membresias', 'servicios', 'barberos']) await db.query(`delete from public.${tabla} where local_id = $1`, [id])
    await db.query('delete from public.locales where id = $1', [id])
  }
  const ids = cuentas.filter(Boolean)
  if (ids.length) await db.query('delete from public.membresias where user_id = any($1::uuid[])', [ids])
  await db.end()
  for (const id of ids) await admin('DELETE', `/auth/v1/admin/users/${id}`)
}

console.log(fallas === 0 ? '\n✓ Recordatorios: todo bien.' : `\n✗ Recordatorios: ${fallas} control(es) fallaron.`)
process.exit(fallas === 0 ? 0 : 1)
