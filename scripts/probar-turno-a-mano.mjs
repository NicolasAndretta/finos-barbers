/**
 * scripts/probar-turno-a-mano.mjs
 *
 * El local carga un turno de alguien sin cuenta (0024, 03/12/2026): quien lo
 * pidió por WhatsApp o en el mostrador. Antes, "Nueva reserva" solo dejaba elegir
 * clientes con cuenta.
 *
 * Qué prueba:
 *   1. La base: un turno sin cuenta necesita nombre y WhatsApp (el mail, no);
 *      sin WhatsApp no entra.
 *   2. En el celu, la dueña carga uno sin cuenta, sin mail: queda confirmado, con
 *      sus datos y la huella de su link; el modal le da el link y el botón de
 *      WhatsApp va al número en formato internacional (11 2345-6789 → 549…).
 *   3. El link del turno abre la página del turno.
 *   4. En la lista, el botón de WhatsApp de ese turno va al 549… (antes, wa.me/11…
 *      abría un chat con un número de otro país).
 *   5. Con cuenta sigue andando: un cliente con cuenta, elegido de la lista.
 *   6. El modal, sin scroll de costado de 320 a 1920.
 *
 * Solo desarrollo: arma sus datos y los borra al final. La app tiene que estar
 * levantada (ver arriba de probar-cobros.mjs).
 */
import { createRequire } from 'module'
import { createHash } from 'crypto'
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
const SLUG = `mostrador-${sello}`
const cuentas = []
let localId = null
let fallas = 0
const anotar = (ok, texto, detalle = '') => { if (!ok) fallas++; console.log(`  ${ok ? '✓' : '✗'} ${texto}${!ok && detalle ? ` — ${detalle}` : ''}`) }
const titulo = (t) => console.log(`\n${t}`)
const huella = (token) => createHash('sha256').update(token).digest('hex')

async function crearCuenta(nombre, apellido) {
  const email = `${nombre.toLowerCase()}.mostrador.${sello}@example.com`
  const clave = `Mostrador-${sello}-x`
  const { id } = await admin('POST', '/auth/v1/admin/users', { email, password: clave, email_confirm: true, user_metadata: { nombre, apellido } })
  cuentas.push(id)
  return { id, email, clave }
}
async function entrar(p, cuenta) {
  await p.goto(`${APP}/login?local=${SLUG}`, { waitUntil: 'networkidle' })
  await p.fill('#email', cuenta.email); await p.fill('#password', cuenta.clave)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }), p.click('button[type="submit"]')])
}
const sinScrollDeCostado = (p) => p.evaluate(() => {
  if (document.documentElement.scrollWidth > window.innerWidth) return false
  for (const el of document.querySelectorAll('[role="dialog"] *')) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.right > window.innerWidth + 1) return false
  }
  return true
})
/** Carga un turno desde el modal, hasta la pantalla de confirmar. */
async function hastaConfirmar(p, { fecha, hora }) {
  await p.getByRole('button', { name: 'Corte Mostrador' }).click()
  await p.getByRole('button', { name: 'Beto Mostrador' }).click()
  await p.fill('[role="dialog"] input[type="date"]', fecha)
  await p.getByRole('button', { name: hora, exact: true }).click({ timeout: 30_000 })
  await p.getByRole('button', { name: 'Continuar →' }).click()
}

try {
  localId = (await uno(`insert into public.locales (slug, nombre, estado, rubro, ciudad) values ($1, 'Barbería Mostrador', 'activo', 'barberia', 'Córdoba') returning id`, [SLUG])).id
  const beto = (await uno(`insert into public.barberos (nombre, apellido, local_id) values ('Beto', 'Mostrador', $1) returning id`, [localId])).id
  const servicio = (await uno(`insert into public.servicios (nombre, precio, duracion_minutos, local_id) values ('Corte Mostrador', 9000, 30, $1) returning id`, [localId])).id
  await q(`insert into public.horarios (local_id, dia_semana, desde, hasta) select $1, d, '08:00', '22:00' from generate_series(0, 6) d`, [localId])
  const duena = await crearCuenta('Duena', 'Mostrador')
  await q(`insert into public.membresias (user_id, local_id, rol) values ($1, $2, 'dueno')`, [duena.id, localId])
  const conCuenta = await crearCuenta('Clara', 'ConCuenta')
  await q(`insert into public.membresias (user_id, local_id, rol) values ($1, $2, 'cliente')`, [conCuenta.id, localId])
  const { manana, pasado } = await uno(`select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date + 2, 'YYYY-MM-DD') as manana,
                                               to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date + 3, 'YYYY-MM-DD') as pasado`)

  // ─── 1. La base ────────────────────────────────────────────────────────────
  titulo('1. La base: nombre y WhatsApp alcanzan, sin WhatsApp no')
  const insertar = (telefono, email) => db.query(
    `insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, cliente_nombre, cliente_telefono, cliente_email)
     values ($1, $2, $3, $4::date + 30, '21:00', 'confirmado', 'Prueba Base', $5, $6) returning id`, [localId, beto, servicio, manana, telefono, email])
  const sinMail = await insertar('1123456789', null).then((r) => r.rows[0].id).catch((e) => e.message)
  anotar(/^[0-9a-f-]{36}$/.test(sinMail), 'un turno sin cuenta con nombre y WhatsApp, sin mail, entra', sinMail)
  if (/^[0-9a-f-]{36}$/.test(sinMail)) await q('delete from public.turnos where id = $1', [sinMail])
  const sinTel = await insertar(null, 'algo@example.com').then(() => 'entró').catch((e) => e.message)
  anotar(sinTel.includes('turnos_cliente_identificado'), 'sin WhatsApp, la base no lo deja entrar', sinTel)

  // ─── 2. Cargar uno sin cuenta, en el celu ──────────────────────────────────
  titulo('2. En el celu, la dueña carga un turno sin cuenta y sin mail')
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP }).catch(() => {})
  const p = await ctx.newPage()
  await entrar(p, duena)
  await p.goto(`${APP}/${SLUG}/admin/turnos`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'Nueva Reserva' }).click()
  await p.getByRole('radio', { name: 'Sin cuenta' }).waitFor({ timeout: 30_000 })
  anotar(await p.getByRole('radio', { name: 'Sin cuenta' }).getAttribute('aria-checked') === 'true', 'el modal arranca en "Sin cuenta"')
  // 06/12: el encabezado del panel (sticky, z-40) tapaba el título y la ✕ del
  // modal en el celu: el modal quedaba adentro de un contenedor con z-10.
  const tapado = await p.evaluate(() => {
    const dialogo = document.querySelector('[role="dialog"]')
    const arriba = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      const enCima = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return r.top >= 0 && !!enCima && dialogo.contains(enCima)
    }
    return { titulo: arriba(dialogo.querySelector('#modal-title')), cerrar: arriba(dialogo.querySelector('button[aria-label="Cerrar la ventana"]')) }
  })
  anotar(tapado.titulo && tapado.cerrar, 'el título y la ✕ del modal se ven y se tocan (el encabezado del panel no los tapa)', JSON.stringify(tapado))
  const continuar = p.getByRole('button', { name: 'Continuar →' })
  anotar(await continuar.isDisabled(), 'sin nombre ni WhatsApp, "Continuar" está apagado')
  await p.fill('#invitado-nombre', 'Martín Mostrador')
  await p.fill('#invitado-telefono', '11 2345-6789')
  anotar(await sinScrollDeCostado(p), 'el paso del cliente, en el celu, sin scroll de costado')
  await continuar.click()
  await hastaConfirmar(p, { fecha: manana, hora: '10:00' })
  const resumen = (await p.locator('[role="dialog"]').innerText()).replace(/\s+/g, ' ')
  anotar(resumen.includes('Martín Mostrador (sin cuenta)') && resumen.includes('No sale ningún mail'), 'el resumen dice que es sin cuenta y que no sale mail')
  await p.getByRole('button', { name: 'Confirmar Turno' }).click()
  await p.getByText('quedó confirmado').waitFor({ timeout: 30_000 })
  const link = (await p.locator('[role="dialog"] p.break-all').innerText()).trim()
  const token = link.split('/mi-turno/')[1] ?? ''
  anotar(/^[A-Za-z0-9_-]{43}$/.test(token), 'el modal da el link propio del turno', link)
  const wa = await p.getByRole('link', { name: 'Mandárselo por WhatsApp' }).getAttribute('href')
  anotar(wa?.startsWith('https://wa.me/5491123456789?text=') && decodeURIComponent(wa).includes(token), 'el botón de WhatsApp va al 5491123456789, con el link en el mensaje', wa?.slice(0, 60))
  anotar(await sinScrollDeCostado(p), 'la pantalla del link, sin scroll de costado')
  const turno = await uno(`select cliente_id, cliente_nombre, cliente_telefono, cliente_email, estado, link_huella from public.turnos where local_id = $1 and fecha = $2`, [localId, manana])
  anotar(turno && turno.cliente_id === null && turno.cliente_nombre === 'Martín Mostrador' && turno.cliente_telefono === '1123456789' && turno.cliente_email === null && turno.estado === 'confirmado',
    'en la base: confirmado, sin cuenta, con su nombre y su WhatsApp, sin mail', JSON.stringify(turno))
  anotar(turno?.link_huella === huella(token), 'y con la huella de su link (el link no se guarda)')
  await p.locator('[role="dialog"]').getByRole('button', { name: 'Cerrar', exact: true }).click()

  // ─── 3. El link ────────────────────────────────────────────────────────────
  titulo('3. El link del turno')
  const pl = await navegador.newPage()
  await pl.goto(link.startsWith('http') ? link : `${APP}${link}`, { waitUntil: 'networkidle' })
  const pagina = (await pl.locator('body').innerText()).replace(/\s+/g, ' ')
  anotar(pagina.includes('Corte Mostrador') && /cancelar/i.test(pagina), 'abre la página del turno, con el servicio y para cancelarlo', pagina.slice(0, 120))
  await pl.close()

  // ─── 4. La lista ───────────────────────────────────────────────────────────
  titulo('4. En la lista, el WhatsApp de ese turno')
  await p.getByText('Martín Mostrador').first().waitFor({ timeout: 30_000 })
  const waLista = await p.locator('[data-turno]', { hasText: 'Martín Mostrador' }).getByRole('link', { name: 'WhatsApp' }).first().getAttribute('href').catch(() => null)
  anotar(waLista === 'https://wa.me/5491123456789', 'va a wa.me/5491123456789 (antes, wa.me/1123456789: otro país)', waLista ?? 'sin link')

  // ─── 5. Con cuenta ─────────────────────────────────────────────────────────
  titulo('5. Con cuenta sigue andando')
  await p.getByRole('button', { name: 'Nueva Reserva' }).click()
  await p.getByRole('radio', { name: 'Con cuenta' }).click()
  await p.getByRole('button', { name: /Clara ConCuenta/ }).click()
  await hastaConfirmar(p, { fecha: pasado, hora: '11:00' })
  await p.getByRole('button', { name: 'Confirmar Turno' }).click()
  // Con cuenta, el modal se cierra solo al crear el turno (el aviso de arriba ya estaba del anterior).
  await p.locator('[role="dialog"]').waitFor({ state: 'detached', timeout: 30_000 })
  const conC = await uno(`select cliente_id, link_huella, to_char(fecha, 'YYYY-MM-DD') as fecha from public.turnos where local_id = $1 and cliente_id is not null`, [localId])
  anotar(conC?.cliente_id === conCuenta.id && conC?.link_huella === null && conC?.fecha === pasado, 'queda a nombre de su cuenta, en su día (sin link: entra con su cuenta)', JSON.stringify(conC ?? 'no se guardó'))

  // ─── 6. El modal en todos los anchos ───────────────────────────────────────
  titulo('6. El modal, de 320 a 1920')
  const malos = []
  for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width: ancho, height: 900 })
    await p.getByRole('button', { name: 'Nueva Reserva' }).click()
    await p.getByRole('radio', { name: 'Sin cuenta' }).waitFor({ timeout: 30_000 })
    if (!(await sinScrollDeCostado(p))) malos.push(ancho)
    await p.keyboard.press('Escape')
  }
  anotar(malos.length === 0, 'sin nada que se salga del ancho', `en ${malos.join(', ')}`)
  await ctx.close()
} catch (e) {
  fallas++
  console.error(`\n✗ La prueba se cortó: ${e.message.split('\n')[0]}`)
} finally {
  await navegador.close()
  if (localId) {
    for (const tabla of ['turnos', 'horarios', 'membresias', 'servicios', 'barberos']) await db.query(`delete from public.${tabla} where local_id = $1`, [localId])
    await db.query('delete from public.locales where id = $1', [localId])
  }
  const ids = cuentas.filter(Boolean)
  if (ids.length) await db.query('delete from public.membresias where user_id = any($1::uuid[])', [ids])
  await db.end()
  for (const id of ids) await admin('DELETE', `/auth/v1/admin/users/${id}`)
}

console.log(fallas === 0 ? '\n✓ Turnos cargados por el local: todo bien.' : `\n✗ Turnos cargados por el local: ${fallas} control(es) fallaron.`)
process.exit(fallas === 0 ? 0 : 1)
