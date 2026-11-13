/**
 * scripts/probar-solicitudes.mjs
 *
 * Prueba los pedidos de baja y de arrepentimiento guardados (migración 0019):
 *
 *   1. Nadie de afuera toca la tabla: ni la clave pública ni una sesión la leen,
 *      y la función que guarda (registrar_solicitud) la llama solo el servidor.
 *   2. La base: revisa los datos, arma el código con la fecha de Buenos Aires,
 *      vence a las 24 horas, y no acepta más de 3 por día con el mismo mail.
 *   3. La lista y "respondido": solo el equipo. Para cualquier otra cuenta, la
 *      lista viene vacía y marcar falla. Un pedido se marca una sola vez.
 *   4. En la plataforma: el aviso arriba de la lista de locales, la página de
 *      pedidos, y "Marcar como respondido". En celu y en compu, sin scroll de
 *      costado.
 *
 * Solo DESARROLLO: crea pedidos y cuentas de prueba, y los borra al final.
 * Necesita la app levantada (parte 4):
 *   NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 npm run build
 *   NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 npx next start -H 127.0.0.1 -p 3000
 */
import { createRequire } from 'module'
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
/** Un pedido a Supabase: con la clave pública (y una sesión, si hay) o con la del servidor. */
async function pedir(metodo, ruta, { token, cuerpo, llave = PUBLICA } = {}) {
  const r = await fetch(`${SB}${ruta}`, {
    method: metodo,
    headers: { apikey: llave, Authorization: `Bearer ${token ?? llave}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const datos = await r.json().catch(() => null)
  return { ok: r.ok, datos, mensaje: datos?.message ?? '' }
}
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
const MAIL = (n) => `pedido.${n}.${sello}@example.com`
const cuentas = []
let fallas = 0
const anotar = (ok, texto, detalle = '') => { if (!ok) fallas++; console.log(`  ${ok ? '✓' : '✗'} ${texto}${!ok && detalle ? ` — ${detalle}` : ''}`) }
const titulo = (t) => console.log(`\n${t}`)

async function crearCuenta(nombre) {
  const email = `${nombre}.solicitudes.${sello}@example.com`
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
  await p.goto(`${APP}/login`, { waitUntil: 'networkidle' })
  await p.fill('#email', cuenta.email); await p.fill('#password', cuenta.clave)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }), p.click('button[type="submit"]')])
}
const texto = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const sinScrollDeCostado = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

/** Guarda un pedido como lo hace el servidor de la app. */
const registrar = (cuerpo) => pedir('POST', '/rest/v1/rpc/registrar_solicitud', {
  llave: MAESTRA,
  cuerpo: { p_tipo: 'baja', p_nombre: 'Persona Prueba', p_mail: MAIL('a'), p_local: 'Local Prueba', p_detalle: '', ...cuerpo },
})

try {
  const jefe = await crearCuenta('jefe')
  const comercial = await crearCuenta('comercial')
  const cualquiera = await crearCuenta('cualquiera')
  await q(`insert into public.equipo (user_id, rol) values ($1, 'admin'), ($2, 'comercial')`, [jefe.id, comercial.id])
  const tJefe = await sesion(jefe)
  const tComercial = await sesion(comercial)
  const tCualquiera = await sesion(cualquiera)

  // ─── 1. Nadie de afuera toca la tabla ──────────────────────────────────────
  titulo('1. Nadie de afuera lee ni escribe los pedidos')
  const leePublico = await pedir('GET', '/rest/v1/solicitudes?select=id')
  const leeCuenta = await pedir('GET', '/rest/v1/solicitudes?select=id', { token: tJefe })
  anotar(!leePublico.ok || (Array.isArray(leePublico.datos) && leePublico.datos.length === 0), 'la clave pública no lee la tabla')
  anotar(!leeCuenta.ok || (Array.isArray(leeCuenta.datos) && leeCuenta.datos.length === 0), 'ni una sesión, ni siquiera la del admin (todo pasa por funciones)')
  const escribePublico = await pedir('POST', '/rest/v1/solicitudes', { cuerpo: { tipo: 'baja', codigo: `X-${sello}`, nombre: 'x', mail: 'x@x.com', local_texto: 'x' } })
  anotar(!escribePublico.ok, 'nadie inserta un pedido directo en la tabla')
  const funcionPublico = await pedir('POST', '/rest/v1/rpc/registrar_solicitud', {
    cuerpo: { p_tipo: 'baja', p_nombre: 'Robot', p_mail: MAIL('robot'), p_local: 'x', p_detalle: '' },
  })
  const funcionCuenta = await pedir('POST', '/rest/v1/rpc/registrar_solicitud', {
    token: tCualquiera, cuerpo: { p_tipo: 'baja', p_nombre: 'Robot', p_mail: MAIL('robot'), p_local: 'x', p_detalle: '' },
  })
  anotar(!funcionPublico.ok && !funcionCuenta.ok, 'registrar_solicitud la llama solo el servidor (así el tope por conexión no se saltea)')

  // ─── 2. La base revisa y arma el código ────────────────────────────────────
  titulo('2. La base: datos, código, 24 horas y el tope por mail')
  const r1 = await registrar({ p_tipo: 'arrepentimiento' })
  const hoy = (await uno(`select to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'YYMMDD') as d`)).d
  anotar(r1.ok && new RegExp(`^RT-ARR-${hoy}-[A-HJ-NP-Z2-9]{4}$`).test(String(r1.datos)), 'el código: RT-ARR, la fecha de Buenos Aires y 4 caracteres sin los que se confunden', String(r1.datos))
  const fila = await uno(`select tipo, mail, extract(epoch from vence_at - creada_at) / 3600 as horas, respondida_at from public.solicitudes where codigo = $1`, [r1.datos])
  anotar(fila?.tipo === 'arrepentimiento' && Number(fila?.horas) === 24 && !fila?.respondida_at, 'quedó guardado, sin responder y con 24 horas para responderlo')
  const malMail = await registrar({ p_mail: 'esto-no-es-un-mail' })
  const sinLocal = await registrar({ p_mail: MAIL('b'), p_local: '  ' })
  const otroTipo = await registrar({ p_mail: MAIL('b'), p_tipo: 'reclamo' })
  anotar(!malMail.ok && !sinLocal.ok && !otroTipo.ok, 'revisa el mail, el local y el tipo', [malMail.mensaje, sinLocal.mensaje, otroTipo.mensaje].join(' | '))
  const r2 = await registrar({ p_mail: MAIL('a').toUpperCase() })
  const r3 = await registrar({})
  const r4 = await registrar({})
  anotar(r2.ok && r3.ok && !r4.ok && /Ya recibimos/.test(r4.mensaje), 'hasta 3 por día con el mismo mail (sin importar mayúsculas)', r4.mensaje)

  // ─── 3. La lista y "respondido": solo el equipo ───────────────────────────
  titulo('3. La lista y "respondido", solo para el equipo')
  const listaJefe = await pedir('POST', '/rest/v1/rpc/solicitudes_del_equipo', { token: tJefe, cuerpo: {} })
  const listaComercial = await pedir('POST', '/rest/v1/rpc/solicitudes_del_equipo', { token: tComercial, cuerpo: {} })
  const listaCualquiera = await pedir('POST', '/rest/v1/rpc/solicitudes_del_equipo', { token: tCualquiera, cuerpo: {} })
  const listaPublico = await pedir('POST', '/rest/v1/rpc/solicitudes_del_equipo', { cuerpo: {} })
  const delTest = (r) => (Array.isArray(r.datos) ? r.datos : []).filter((s) => s.mail === MAIL('a'))
  anotar(delTest(listaJefe).length === 3 && delTest(listaComercial).length === 3, 'el admin y la comercial ven los pedidos')
  anotar(delTest(listaCualquiera).length === 0 && !(listaPublico.ok && Array.isArray(listaPublico.datos) && listaPublico.datos.length), 'cualquier otra cuenta, vacía; sin sesión, nada')
  const id1 = delTest(listaJefe).find((s) => s.codigo === r1.datos)?.id
  const marcaAjena = await pedir('POST', '/rest/v1/rpc/marcar_solicitud_respondida', { token: tCualquiera, cuerpo: { p_solicitud: id1, p_nota: 'no' } })
  anotar(!marcaAjena.ok, 'una cuenta que no es del equipo no marca nada')
  const marca = await pedir('POST', '/rest/v1/rpc/marcar_solicitud_respondida', { token: tComercial, cuerpo: { p_solicitud: id1, p_nota: 'Respondido por mail' } })
  const otraVez = await pedir('POST', '/rest/v1/rpc/marcar_solicitud_respondida', { token: tJefe, cuerpo: { p_solicitud: id1, p_nota: 'de nuevo' } })
  const marcado = await uno(`select respondida_por, nota from public.solicitudes where id = $1`, [id1])
  anotar(marca.ok && marcado?.respondida_por === comercial.id && marcado?.nota === 'Respondido por mail', 'el equipo lo marca: queda quién y qué se hizo')
  anotar(!otraVez.ok, 'y se marca una sola vez')

  // ─── 4. En la plataforma ──────────────────────────────────────────────────
  titulo('4. En la plataforma')
  // Uno que vence en 2 horas: el aviso tiene que salir en rojo.
  await q(`update public.solicitudes set vence_at = now() + interval '2 hours' where codigo = $1`, [r2.datos])
  for (const pantalla of ['celu', 'compu']) {
    const p = await nuevaPagina(pantalla)
    await entrar(p, jefe)
    await p.goto(`${APP}/plataforma`, { waitUntil: 'networkidle' })
    const t = await texto(p)
    anotar(/pedidos? de baja o arrepentimiento sin responder/.test(t) && /quedan (1|2) h/.test(t), `${pantalla}: arriba de los locales, el aviso de los pedidos sin responder (el más urgente: 2 h)`)
    anotar(await sinScrollDeCostado(p), `${pantalla}: la lista de la plataforma, sin scroll de costado`)
    await p.getByRole('link', { name: /Ver los pedidos/ }).click()
    await p.waitForURL((u) => u.pathname === '/plataforma/solicitudes', { timeout: 30_000 })
    const tl = await texto(p)
    anotar(tl.includes(r2.datos) && tl.includes(r3.datos) && tl.includes('Respondidos'), `${pantalla}: la página de pedidos, con los sin responder y los respondidos`)
    anotar(await sinScrollDeCostado(p), `${pantalla}: la página de pedidos, sin scroll de costado`)
    await p.screenshot({ path: resolve(CAPTURAS, `solicitudes-${pantalla}.png`), fullPage: true })
    if (pantalla === 'compu') {
      const tarjeta = p.locator('article', { hasText: r3.datos })
      await tarjeta.getByRole('button', { name: 'Marcar como respondido' }).click()
      await tarjeta.getByPlaceholder(/baja hecha/).fill('Baja hecha')
      await tarjeta.getByRole('button', { name: 'Listo, respondido' }).click()
      await p.waitForFunction((codigo) => !document.querySelector('main')?.innerText.split('Respondidos')[0].includes(codigo), r3.datos, { timeout: 30_000 })
      anotar(!!(await uno(`select respondida_at from public.solicitudes where codigo = $1`, [r3.datos]))?.respondida_at, '"Marcar como respondido" desde la pantalla: queda marcado')
    }
    await p.context().close()
  }
  const pc = await nuevaPagina()
  await entrar(pc, cualquiera)
  await pc.goto(`${APP}/plataforma/solicitudes`, { waitUntil: 'networkidle' })
  anotar(!new URL(pc.url()).pathname.startsWith('/plataforma'), 'una cuenta que no es del equipo no entra a la página de pedidos')
  await pc.context().close()
} catch (e) {
  fallas++
  console.error(`\n✗ La prueba se cortó: ${e.message.split('\n')[0]}`)
} finally {
  await navegador.close()
  await q(`delete from public.solicitudes where mail like $1`, [`%.${sello}@example.com`])
  if (cuentas.length) await q(`delete from public.equipo where user_id = any($1::uuid[])`, [cuentas])
  await db.end()
  for (const id of cuentas) await admin('DELETE', `/auth/v1/admin/users/${id}`)
}

console.log(fallas === 0 ? '\n✓ Los pedidos de baja y arrepentimiento quedan guardados y a la vista del equipo.' : `\n✗ ${fallas} control(es) fallaron.`)
process.exit(fallas === 0 ? 0 : 1)
