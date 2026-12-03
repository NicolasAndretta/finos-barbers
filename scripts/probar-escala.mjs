/**
 * scripts/probar-escala.mjs
 *
 * Lo que se rompe con volumen y no se ve con un local de prueba (03/12/2026).
 * La API de la base devuelve como mucho 1000 filas por pedido y no avisa cuando
 * corta: las listas que pedían "todo" perdían filas a partir de ahí. Esta prueba
 * arma un local con historia de verdad (más de 1500 turnos y 1300 movimientos
 * de caja) y revisa que cada pantalla muestre lo que tiene que mostrar.
 *
 * Qué prueba:
 *   1. La base: los índices de la 0023, y resumen_de_caja (las cuentas bien
 *      para la dueña; nada para un cliente ni sin sesión).
 *   2. El panel de turnos: aparecen los de hoy y los próximos (antes, pasados
 *      los 1000, salían los más viejos y los de hoy no); los de hace más de dos
 *      semanas, recién con "Ver un mes más atrás"; "Hoy" es el hoy del local.
 *   3. La caja: el "Balance acumulado" y los ingresos del mes, iguales a los de
 *      la base (antes se sumaban en el navegador con las primeras 1000 filas).
 *   4. Exportar: el archivo trae todos los turnos (antes, los primeros 1000).
 *   5. El panel del barbero: "Mi agenda" trae los próximos (no los pasados), y
 *      "Clientes" a todos, aunque el último esté después del turno 1000.
 *   6. Las pantallas que cambiaron, sin scroll de costado de 320 a 1920.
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
const PUBLICA = env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const MAESTRA = env.SUPABASE_SERVICE_ROLE_KEY
async function pedir(metodo, ruta, { token, cuerpo, llave = PUBLICA } = {}) {
  const r = await fetch(`${SB}${ruta}`, {
    method: metodo,
    headers: { apikey: llave, Authorization: `Bearer ${token ?? llave}`, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const texto = await r.text()
  let datos = null
  try { datos = texto ? JSON.parse(texto) : null } catch { datos = texto }
  return { ok: r.ok, estado: r.status, datos }
}
const rpc = (token, funcion, cuerpo) => pedir('POST', `/rest/v1/rpc/${funcion}`, { token, cuerpo })

const db = new pg.Client({ connectionString: env.SUPABASE_DB_URL })
try { await db.connect() } catch {
  console.error('✗ No me puedo conectar a la base de desarrollo. ¿Está prendido el Supabase local?')
  process.exit(1)
}
const q = async (sql, p = []) => (await db.query(sql, p)).rows
const uno = async (sql, p = []) => (await q(sql, p))[0]
const navegador = await chromium.launch({ headless: true })

const sello = Date.now()
const SLUG = `escala-${sello}`
const cuentas = []
let localId = null
let fallas = 0
const anotar = (ok, texto, detalle = '') => { if (!ok) fallas++; console.log(`  ${ok ? '✓' : '✗'} ${texto}${!ok && detalle ? ` — ${detalle}` : ''}`) }
const titulo = (t) => console.log(`\n${t}`)

async function crearCuenta(nombre, apellido) {
  const email = `${nombre.toLowerCase()}.escala.${sello}@example.com`
  const clave = `Escala-${sello}-x`
  const alta = await pedir('POST', '/auth/v1/admin/users', { llave: MAESTRA, cuerpo: { email, password: clave, email_confirm: true, user_metadata: { nombre, apellido } } })
  if (!alta.datos?.id) throw new Error(`no pude crear la cuenta ${nombre} (${alta.estado})`)
  cuentas.push(alta.datos.id)
  const entrada = await pedir('POST', '/auth/v1/token?grant_type=password', { cuerpo: { email, password: clave } })
  return { id: alta.datos.id, email, clave, token: entrada.datos?.access_token }
}
async function nuevaPagina(ancho = 1280) {
  return (await navegador.newContext({ viewport: { width: ancho, height: 900 } })).newPage()
}
async function entrar(p, cuenta) {
  await p.goto(`${APP}/login?local=${SLUG}`, { waitUntil: 'networkidle' })
  await p.fill('#email', cuenta.email); await p.fill('#password', cuenta.clave)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }), p.click('button[type="submit"]')])
}
const texto = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
/** Sin scroll de costado. El sitio corta lo que se sale (overflow-x: clip), así que además se mide el ancho de lo que hay adentro. */
const sinScrollDeCostado = (p) => p.evaluate(() => {
  if (document.documentElement.scrollWidth > window.innerWidth) return false
  for (const el of document.querySelectorAll('main *')) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.right > window.innerWidth + 1) return false
  }
  return true
})
/** "$1.234.567,00" → 1234567 */
const aNumero = (t) => Number(String(t).replace(/[^\d,-]/g, '').replace(',', '.'))

const TURNOS_VIEJOS = 1500
const MOVIMIENTOS = 1300

try {
  // ─── El local, con historia ────────────────────────────────────────────────
  localId = (await uno(`insert into public.locales (slug, nombre, estado, rubro, ciudad) values ($1, 'Barbería Escala', 'activo', 'barberia', 'Rosario') returning id`, [SLUG])).id
  const beto = (await uno(`insert into public.barberos (nombre, apellido, dias, local_id) values ('Beto', 'Escala', array['Lunes'], $1) returning id`, [localId])).id
  const servicio = (await uno(`insert into public.servicios (nombre, precio, duracion_minutos, local_id) values ('Corte Escala', 10000, 30, $1) returning id`, [localId])).id
  const duena = await crearCuenta('Duena', 'Escala')
  await q(`insert into public.membresias (user_id, local_id, rol) values ($1, $2, 'dueno')`, [duena.id, localId])
  const barbero = await crearCuenta('Beto', 'Escala')
  await q(`insert into public.membresias (user_id, local_id, rol, barbero_id) values ($1, $2, 'barbero', $3)`, [barbero.id, localId, beto])
  const habitual = await crearCuenta('Hugo', 'Habitual')
  const ultimo = await crearCuenta('Ultimo', 'Cliente')
  const ajeno = await crearCuenta('Ajeno', 'Escala')
  const { hoy } = await uno(`select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD') as hoy`)

  // 1500 turnos pasados de Hugo con Beto, de hace 20 días para atrás (10 por día).
  await q(`insert into public.turnos (local_id, cliente_id, barbero_id, servicio_id, fecha, hora, estado, metodo_pago)
           select $1, $2, $3, $4, $5::date - 20 - (i / 10), time '09:00' + make_interval(mins => (i % 10) * 30), 'confirmado', 'efectivo'
             from generate_series(0, $6 - 1) as i`, [localId, habitual.id, beto, servicio, hoy, TURNOS_VIEJOS])
  // El último cliente, con un solo turno, cargado al final (antes quedaba después de la fila 1000).
  await q(`insert into public.turnos (local_id, cliente_id, barbero_id, servicio_id, fecha, hora, estado, metodo_pago)
           values ($1, $2, $3, $4, $5::date - 400, '20:00', 'confirmado', 'efectivo')`, [localId, ultimo.id, beto, servicio, hoy])
  const sinCuenta = (nombre, dias, hora) => q(
    `insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, cliente_nombre, cliente_telefono, cliente_email)
     values ($1, $2, $3, $4::date + $5::integer, $6, 'confirmado', $7, '5491155550000', $8)`,
    [localId, beto, servicio, hoy, dias, hora, nombre, `${nombre.split(' ')[0].toLowerCase()}.${sello}@example.com`])
  await sinCuenta('Hoyita Escala', 0, '23:30')
  await sinCuenta('Futuro Escala', 3, '10:00')
  await sinCuenta('Mesatras Escala', -30, '20:30') // a esa hora no hay turnos viejos
  const totalTurnos = TURNOS_VIEJOS + 4

  // 1300 movimientos de caja en 15 meses: 3 de cada 4, ingresos.
  await q(`insert into public.transacciones (local_id, tipo, categoria, monto, descripcion, fecha, origen, created_by)
           select $1, case when i % 4 = 0 then 'egreso' else 'ingreso' end, case when i % 4 = 0 then 'insumos' else 'servicios' end,
                  1000 + i, 'Movimiento ' || i, $2::date - (i % 450), 'manual', $3
             from generate_series(1, $4) as i`, [localId, hoy, duena.id, MOVIMIENTOS])
  const esperado = await uno(`select sum(case when tipo = 'ingreso' then monto else -monto end)::numeric as acumulado,
                                     coalesce(sum(monto) filter (where tipo = 'ingreso' and to_char(fecha, 'YYYY-MM') = left($2, 7)), 0)::numeric as ingresos_mes
                                from public.transacciones where local_id = $1`, [localId, hoy])

  // ─── 1. La base ──────────────────────────────────────────────────────────
  titulo('1. La base: índices y las cuentas de la caja')
  // Por qué hace falta todo esto: un pedido sin tope vuelve con 1000 filas y sin error.
  const sinTope = await pedir('GET', `/rest/v1/turnos?select=id&local_id=eq.${localId}`, { llave: MAESTRA })
  anotar(Array.isArray(sinTope.datos) && sinTope.datos.length === 1000 && sinTope.ok,
    `la premisa: pedir los ${totalTurnos} turnos de una vez trae 1000, sin error (la API corta en max_rows)`, `trajo ${sinTope.datos?.length}`)
  const indices = (await q(`select indexname from pg_indexes where schemaname = 'public' and indexname = any($1)`,
    [['turnos_local_fecha_idx', 'turnos_cliente_idx', 'turnos_barbero_fecha_idx', 'transacciones_local_fecha_idx', 'pedidos_user_idx']])).map((r) => r.indexname)
  anotar(indices.length === 5, 'están los cinco índices de la 0023', `están: ${indices.join(', ')}`)
  const caja = await rpc(duena.token, 'resumen_de_caja', { p_local: localId, p_desde: `${hoy.slice(0, 7)}-01` })
  anotar(caja.ok && Number(caja.datos?.acumulado) === Number(esperado.acumulado), `a la dueña, el balance de toda la historia da lo mismo que la base (${esperado.acumulado})`, JSON.stringify(caja.datos)?.slice(0, 200))
  const delMes = caja.datos?.por_mes?.find((x) => x.mes === hoy.slice(0, 7))
  anotar(Number(delMes?.ingresos) === Number(esperado.ingresos_mes), 'y los ingresos del mes también', JSON.stringify(delMes))
  const deAjeno = await rpc(ajeno.token, 'resumen_de_caja', { p_local: localId, p_desde: hoy })
  anotar(!deAjeno.ok, 'a una cuenta que no administra el local no le contesta', `${deAjeno.estado}`)
  const sinSesion = await rpc(undefined, 'resumen_de_caja', { p_local: localId, p_desde: hoy })
  anotar(!sinSesion.ok, 'y sin sesión, tampoco', `${sinSesion.estado}`)

  // ─── 2. El panel de turnos ─────────────────────────────────────────────────
  titulo(`2. El panel de turnos, con ${totalTurnos} turnos`)
  const p = await nuevaPagina()
  await entrar(p, duena)
  let desde = Date.now()
  await p.goto(`${APP}/${SLUG}/admin/turnos`, { waitUntil: 'networkidle' })
  await p.getByText('Futuro Escala').first().waitFor({ timeout: 30_000 }).catch(() => {})
  console.log(`  · la lista tardó ${((Date.now() - desde) / 1000).toFixed(1)} s`)
  let t = await texto(p)
  anotar(t.includes('Hoyita Escala') && t.includes('Futuro Escala'), 'aparecen el turno de hoy y el próximo (antes se veían los 1000 más viejos)')
  anotar(!t.includes('Mesatras Escala') && !t.includes('Hugo Habitual'), 'los de hace más de dos semanas no se cargan de entrada')
  await p.getByRole('button', { name: 'Ver un mes más atrás' }).click()
  await p.getByText('Mesatras Escala').first().waitFor({ timeout: 30_000 }).catch(() => {})
  t = await texto(p)
  anotar(t.includes('Mesatras Escala'), '"Ver un mes más atrás" trae el de hace 30 días')
  await p.selectOption('select[aria-label="Qué fechas mostrar"]', 'hoy')
  await p.waitForLoadState('networkidle')
  await p.getByText('Hoyita Escala').first().waitFor({ timeout: 30_000 }).catch(() => {})
  t = await texto(p)
  anotar(t.includes('Hoyita Escala') && !t.includes('Futuro Escala'), '"Hoy" trae el de hoy a las 23:30 (es el hoy del local, no el del servidor)')

  // ─── 3. La caja ────────────────────────────────────────────────────────────
  titulo(`3. La caja, con ${MOVIMIENTOS} movimientos`)
  desde = Date.now()
  await p.goto(`${APP}/${SLUG}/admin/finanzas`, { waitUntil: 'networkidle' })
  const tarjeta = p.locator('div', { has: p.locator('span', { hasText: /^Balance acumulado$/ }) }).last()
  await p.waitForFunction(() => !document.querySelector('.animate-spin'), null, { timeout: 30_000 }).catch(() => {})
  console.log(`  · la caja tardó ${((Date.now() - desde) / 1000).toFixed(1)} s`)
  const valor = aNumero(await tarjeta.locator('span').last().innerText())
  anotar(valor === Number(esperado.acumulado), `el "Balance acumulado" da ${esperado.acumulado}, como la base`, `muestra ${valor}`)
  const ingresos = p.locator('div', { has: p.locator('span', { hasText: /^Ingresos — / }) }).last()
  const valorIng = aNumero(await ingresos.locator('span').last().innerText())
  anotar(valorIng === Number(esperado.ingresos_mes), 'los ingresos del mes, también', `muestra ${valorIng}, la base ${esperado.ingresos_mes}`)

  // ─── 4. Exportar ───────────────────────────────────────────────────────────
  titulo('4. Exportar')
  const csv = await (await p.context().request.get(`${APP}/${SLUG}/admin/exportar/turnos`)).text()
  const lineas = csv.split('\r\n').filter(Boolean).length - 1
  anotar(lineas === totalTurnos, `el archivo trae los ${totalTurnos} turnos (antes, los primeros 1000)`, `trae ${lineas}`)
  await p.context().close()

  // ─── 5. El panel del barbero ───────────────────────────────────────────────
  titulo('5. El panel del barbero')
  const pb = await nuevaPagina()
  await entrar(pb, barbero)
  await pb.goto(`${APP}/${SLUG}/barbero/calendario`, { waitUntil: 'networkidle' })
  t = await texto(pb)
  anotar(t.includes('Hoyita Escala') && t.includes('Futuro Escala'), '"Mi agenda" trae el de hoy y el próximo (antes, pasados los 1000, no)')
  anotar(!t.includes('Mesatras Escala') && !t.includes('Hugo Habitual'), 'y no los que ya pasaron (la pantalla dice "tus próximos turnos")')
  await pb.goto(`${APP}/${SLUG}/barbero/clientes`, { waitUntil: 'networkidle' })
  t = await texto(pb)
  anotar(t.includes('Ultimo Cliente') && t.includes('Hugo Habitual'), 'en "Clientes" están todos, también el que tiene un solo turno, cargado después de los 1500')
  await pb.context().close()

  // ─── 6. Sin scroll de costado ──────────────────────────────────────────────
  titulo('6. Las pantallas que cambiaron, de 320 a 1920')
  const pm = await nuevaPagina(320)
  await entrar(pm, duena)
  const malos = []
  for (const ruta of ['admin/turnos', 'admin/finanzas']) {
    for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
      await pm.setViewportSize({ width: ancho, height: 900 })
      await pm.goto(`${APP}/${SLUG}/${ruta}`, { waitUntil: 'networkidle' })
      if (!(await sinScrollDeCostado(pm))) malos.push(`${ruta} a ${ancho}`)
    }
  }
  anotar(malos.length === 0, 'el panel de turnos y la caja, sin nada que se salga del ancho', malos.join(', '))
  await pm.context().close()
} catch (e) {
  fallas++
  console.error(`\n✗ La prueba se cortó: ${e.message.split('\n')[0]}`)
} finally {
  await navegador.close()
  if (localId) {
    for (const tabla of ['transacciones', 'turnos', 'membresias', 'servicios', 'barberos']) await db.query(`delete from public.${tabla} where local_id = $1`, [localId])
    await db.query('delete from public.locales where id = $1', [localId])
  }
  const ids = cuentas.filter(Boolean)
  if (ids.length) await db.query('delete from public.membresias where user_id = any($1::uuid[])', [ids])
  await db.end()
  for (const id of ids) await pedir('DELETE', `/auth/v1/admin/users/${id}`, { llave: MAESTRA })
}

console.log(fallas === 0 ? '\n✓ Escala: todo bien.' : `\n✗ Escala: ${fallas} control(es) fallaron.`)
process.exit(fallas === 0 ? 0 : 1)
