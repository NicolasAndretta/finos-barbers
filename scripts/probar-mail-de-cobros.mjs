/**
 * scripts/probar-mail-de-cobros.mjs
 *
 * El mail diario de cobros para el equipo (0030, 16/12/2026), con un Resend de
 * mentira (scripts/resend-falso.mjs): no sale nada a internet.
 *
 * Qué prueba:
 *   1. La puerta: /api/recordatorios sin la llave, o con otra, no toma el día.
 *   2. Quién va y dónde: con las fechas corridas en la base local, cada local
 *      en su apartado (para pausar, vencidos, vencen hoy, para avisar hoy), en
 *      ese orden y con el link a su ficha; y los que no tocan hoy (a 4 días,
 *      al día, pausado, una muestra) no van.
 *   3. Una vez por día: llamarlo de nuevo, o dos veces a la vez, no manda otro.
 *   4. Si Resend se cae: el día se suelta y la vuelta siguiente lo manda.
 *   5. Si no hay nada, no se manda (y el día queda resuelto igual).
 *   6. El mail entra en un celu de 320 y de 390, sin scroll de costado.
 *
 * Solo desarrollo: arma sus locales y los borra al final, y borra el renglón
 * de hoy de mails_de_cobros (al empezar y al terminar). La app tiene que estar
 * levantada contra desarrollo, apuntando al Resend de mentira, con la casilla
 * del equipo y la hora del mail en 0 (si no, antes de las 9 no sale):
 *   RESEND_BASE_URL=http://127.0.0.1:3998 RESEND_API_KEY=prueba EMAIL_FROM=turnos@retoque.test \
 *   AVISOS_MAIL=avisos@retoque.test MAIL_COBROS_DESDE_HORA=0
 * (además de lo de arriba de probar-cobros.mjs).
 *
 *   node scripts/probar-mail-de-cobros.mjs [--capturas <carpeta>]
 * Con --capturas, deja la foto del mail (390 y 1280) en esa carpeta.
 */
import { createRequire } from 'module'
import { spawn } from 'child_process'
import { randomBytes } from 'crypto'
import { mkdirSync } from 'fs'
import { resolve } from 'path'
import { leerArgumentos, leerEnv } from './lib/entorno.mjs'

const PROYECTO = resolve(import.meta.dirname, '..')
const APP = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '')
const RESEND = 'http://127.0.0.1:3998'
const ASUNTO = 'Cobros de hoy'
const { opciones } = leerArgumentos(['capturas'])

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

// ─── El Resend de mentira ────────────────────────────────────────────────────
const resendAnda = () => fetch(`${RESEND}/__control/registro`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok).catch(() => false)
let resendPropio = null
if (!(await resendAnda())) {
  resendPropio = spawn(process.execPath, [resolve(PROYECTO, 'scripts/resend-falso.mjs')], { stdio: 'ignore' })
  for (let i = 0; i < 40 && !(await resendAnda()); i++) await new Promise((r) => setTimeout(r, 250))
  if (!(await resendAnda())) { console.error('✗ No pude levantar el Resend de mentira (scripts/resend-falso.mjs).'); process.exit(1) }
}
const control = (ruta, cuerpo) => fetch(`${RESEND}/__control/${ruta}`, cuerpo === undefined ? {} : {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
}).then((r) => r.json())
const mailsDeCobros = () => control('registro').then((l) => l.filter((m) => m.subject.startsWith(ASUNTO)))

const db = new pg.Client({ connectionString: env.SUPABASE_DB_URL })
try { await db.connect() } catch {
  console.error('✗ No me puedo conectar a la base de desarrollo. ¿Está prendido el Supabase local?')
  process.exit(1)
}
const q = async (sql, p = []) => (await db.query(sql, p)).rows
const uno = async (sql, p = []) => (await q(sql, p))[0]
const salir = async (codigo) => {
  if (resendPropio) resendPropio.kill()
  await db.end()
  process.exit(codigo)
}

if (!(await uno(`select to_regprocedure('public.tomar_mail_de_cobros(text)') is not null as hay`)).hay) {
  console.error('✗ Falta la migración 0030 en desarrollo: node scripts/migrate.mjs supabase/migrations/0030_mail_de_cobros.sql')
  await salir(1)
}
const llave = (await uno(`select decrypted_secret as v from vault.decrypted_secrets where name = 'recordatorios_llave'`))?.v
if (!llave) {
  console.error('✗ No está la llave de los recordatorios: falta correr la migración 0027 en desarrollo.')
  await salir(1)
}
const correr = async (conLlave = llave) => {
  const r = await fetch(`${APP}/api/recordatorios`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(conLlave !== null && { Authorization: `Bearer ${conLlave}` }) },
    body: '{}',
  })
  return { estado: r.status, cuerpo: await r.json().catch(() => ({})) }
}

// Hoy en Argentina, como lo ve la base, y el renglón de hoy.
const HOY = (await uno(`select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD') as d`)).d
const borrarElDia = () => q('delete from public.mails_de_cobros where fecha = $1', [HOY])
const elDia = () => uno('select * from public.mails_de_cobros where fecha = $1', [HOY])
await borrarElDia()

// ¿La app está lista para mandarlo?
const prueba = await correr()
const cob = prueba.cuerpo?.cobros ?? {}
if (cob.apagado || cob.esperando) {
  console.error(`✗ La app no apunta al Resend de mentira o no tiene la casilla del equipo (${cob.apagado ?? cob.esperando}). Levantala con:`)
  console.error(`  RESEND_BASE_URL=${RESEND} RESEND_API_KEY=prueba EMAIL_FROM=turnos@retoque.test AVISOS_MAIL=avisos@retoque.test MAIL_COBROS_DESDE_HORA=0`)
  await borrarElDia()
  await salir(1)
}
await borrarElDia()

let fallas = 0
const anotar = (ok, texto, detalle = '') => { if (!ok) fallas++; console.log(`  ${ok ? '✓' : '✗'} ${texto}${!ok && detalle ? ` — ${detalle}` : ''}`) }
const aviso = (texto) => console.log(`  · ${texto}`)
const titulo = (t) => console.log(`\n${t}`)
const sello = Date.now()
const locales = []
let navegador = null

try {
  // HOY más (o menos) n días, AAAA-MM-DD.
  const fecha = (n) => {
    if (n === null) return null
    const [a, m, d] = HOY.split('-').map(Number)
    return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
  }
  const crear = async (clave, nombre, { estado = 'activo', gratis = null, pagado = null, motivo = null }) => {
    const slug = `cobro-${clave}-${sello}`
    const { id } = await uno(
      `insert into public.locales (slug, nombre, estado, rubro, plan, gratis_hasta, pagado_hasta, pausa_motivo)
       values ($1, $2, $3, 'barberia', 'basico', $4, $5, $6) returning id`,
      [slug, `${nombre} ${sello}`, estado, fecha(gratis), fecha(pagado), motivo])
    locales.push(id)
    return { id, slug, nombre: `${nombre} ${sello}` }
  }

  // ─── Los locales, con las fechas corridas ──────────────────────────────────
  const L = {
    avisar: await crear('avisar', 'Avisar Hoy', { gratis: 5 }),
    cuatro: await crear('cuatro', 'Cuatro Dias', { gratis: 4 }),
    venceHoy: await crear('vence-hoy', 'Vence Hoy', { pagado: 0 }),
    vencido: await crear('vencido', 'Vencido', { gratis: -2 }),
    pausar: await crear('pausar', 'Pausar', { pagado: -6 }),
    alDia: await crear('al-dia', 'Al Dia', { pagado: 20 }),
    pausado: await crear('pausado', 'Pausado', { estado: 'suspendido', pagado: -10, motivo: 'pago' }),
    muestra: await crear('muestra', 'Muestra', { estado: 'demo', gratis: -10 }),
  }

  // ─── 1. La puerta ──────────────────────────────────────────────────────────
  titulo('1. La puerta: sin la llave no se toma el día')
  await control('reset', {})
  const sinLlave = await correr(null)
  const otraLlave = await correr(randomBytes(32).toString('hex'))
  anotar(sinLlave.estado === 401 && otraLlave.estado === 401, 'sin llave o con otra: 401', `${sinLlave.estado} / ${otraLlave.estado}`)
  anotar(!(await elDia()) && (await mailsDeCobros()).length === 0, 'y no se tomó el día ni salió nada')

  // ─── 2. Quién va y dónde ───────────────────────────────────────────────────
  titulo('2. Quién va y dónde')
  const r1 = await correr()
  anotar(r1.estado === 200 && r1.cuerpo.cobros?.salio === true && r1.cuerpo.cobros?.locales >= 4, 'con la llave: 200 y sale el mail', JSON.stringify(r1.cuerpo.cobros))
  anotar(typeof r1.cuerpo.tomados === 'number', 'los recordatorios siguen contestando igual', JSON.stringify(r1.cuerpo))
  let mails = await mailsDeCobros()
  anotar(mails.length === 1, 'sale uno solo', `${mails.length} mails`)
  const m = mails[0] ?? { html: '', subject: '', to: [] }
  anotar(m.to.length === 1 && m.to[0] === 'avisos@retoque.test', 'a la casilla del equipo (AVISOS_MAIL)', JSON.stringify(m.to))
  anotar(/^Cobros de hoy: \d+ para pausar · \d+ vencidos? · \d+ vencen? hoy · \d+ para avisar$/.test(m.subject), 'el asunto dice cuántos de cada uno, lo más urgente primero', m.subject)
  const html = m.html
  const donde = (texto) => html.indexOf(texto)
  const titulos = ['Para pausar', 'Vencidos', 'Vencen hoy', 'Para avisar hoy'].map(donde)
  anotar(titulos.every((p) => p >= 0) && titulos.every((p, i) => i === 0 || p > titulos[i - 1]), 'los cuatro apartados, en orden: para pausar, vencidos, vencen hoy, para avisar hoy', titulos.join(', '))
  const enApartado = (local, desde, hasta) => {
    const p = donde(local.nombre)
    return p > titulos[desde] && (hasta === undefined || p < titulos[hasta])
  }
  anotar(enApartado(L.pausar, 0, 1), 'el que venció hace 6 días, en "para pausar"')
  anotar(enApartado(L.vencido, 1, 2), 'el que venció hace 2 días, en "vencidos"')
  anotar(enApartado(L.venceHoy, 2, 3), 'el que vence hoy, en "vencen hoy"')
  anotar(enApartado(L.avisar, 3), 'al que le faltan 5 días, en "para avisar hoy"')
  for (const [n, l] of [['al que le faltan 4 (ya se le avisó)', L.cuatro], ['al que está al día', L.alDia], ['al pausado', L.pausado], ['a la muestra', L.muestra]]) {
    anotar(donde(l.nombre) === -1, `no va ${n}`)
  }
  anotar(['roble', 'malva'].every((s) => !html.includes(`/plataforma/${s}"`)), 'no van las demos del producto (Roble, Malva)')
  anotar([L.pausar, L.vencido, L.venceHoy, L.avisar].every((l) => html.includes(`href="${APP}/plataforma/${l.slug}"`)), 'cada uno con el link a su ficha')
  anotar(/Prueba gratis, plan Básico · venció el \d+ de \w+ · se pausa el \d+ de \w+/.test(html), 'el vencido dice cuándo venció y cuándo se pausa')
  anotar(html.includes('Plan Básico · vence hoy') && /Plan Básico · venció el \d+ de \w+ \(hace 6 días\)/.test(html), 'el que pagó dice "Plan", el de la prueba "Prueba gratis"')
  const d1 = await elDia()
  anotar(d1?.salio_at && d1.intentos === 1 && !d1.en_curso_desde && d1.detalle?.startsWith('falso-'), 'el día queda resuelto, con el id del mail', JSON.stringify(d1))

  // ─── 3. Una vez por día ────────────────────────────────────────────────────
  titulo('3. Una sola vez por día')
  const [r2, r3, r4] = await Promise.all([correr(), correr(), correr()])
  anotar([r2, r3, r4].every((r) => r.estado === 200 && r.cuerpo.cobros?.yaResuelto === true), 'tres llamadas más (dos a la vez): "ya resuelto"', JSON.stringify([r2, r3, r4].map((r) => r.cuerpo.cobros)))
  anotar((await mailsDeCobros()).length === 1, 'y no sale ningún mail más')

  // Dos a la vez, con el día libre: sale uno solo.
  await borrarElDia()
  await control('reset', {})
  const juntos = await Promise.all([correr(), correr(), correr()])
  anotar(juntos.filter((r) => r.cuerpo.cobros?.salio === true).length === 1 && (await mailsDeCobros()).length === 1,
    'tres a la vez con el día libre: sale uno solo', JSON.stringify(juntos.map((r) => r.cuerpo.cobros)))

  // ─── 4. Si Resend se cae ───────────────────────────────────────────────────
  titulo('4. Si Resend se cae, sale en la vuelta siguiente')
  await borrarElDia()
  await control('reset', {})
  await control('config', { caido: true })
  const caido = await correr()
  const d2 = await elDia()
  anotar(caido.estado === 200 && caido.cuerpo.cobros?.salio === false && caido.cuerpo.cobros?.error, 'con Resend caído no sale, y lo dice', JSON.stringify(caido.cuerpo.cobros))
  anotar(d2 && !d2.salio_at && !d2.en_curso_desde && d2.intentos === 1, 'el día queda suelto (1 intento)', JSON.stringify(d2))
  await control('config', { caido: false })
  const vuelve = await correr()
  const d3 = await elDia()
  anotar(vuelve.cuerpo.cobros?.salio === true && (await mailsDeCobros()).length === 1 && d3?.salio_at && d3.intentos === 2, 'cuando vuelve, sale (2.º intento)', JSON.stringify(d3))

  // Un intento colgado (el servidor se cayó a mitad): a los 10 minutos se retoma.
  await borrarElDia()
  await control('reset', {})
  await q(`insert into public.mails_de_cobros (fecha, intentos, en_curso_desde) values ($1, 1, now() - interval '2 minutes')`, [HOY])
  const enCurso = await correr()
  anotar(enCurso.cuerpo.cobros?.yaResuelto === true && (await mailsDeCobros()).length === 0, 'si otro lo está mandando (hace 2 minutos), no se pisa')
  await q(`update public.mails_de_cobros set en_curso_desde = now() - interval '11 minutes' where fecha = $1`, [HOY])
  const colgado = await correr()
  anotar(colgado.cuerpo.cobros?.salio === true && (await mailsDeCobros()).length === 1, 'si quedó colgado más de 10 minutos, se retoma y sale')
  await q(`update public.mails_de_cobros set salio_at = null, en_curso_desde = null, intentos = 3 where fecha = $1`, [HOY])
  await control('reset', {})
  const agotado = await correr()
  anotar(agotado.cuerpo.cobros?.yaResuelto === true && (await mailsDeCobros()).length === 0, 'a los 3 intentos no se prueba más ese día')

  // ─── 5. Si no hay nada ─────────────────────────────────────────────────────
  titulo('5. Si no hay nada, no se manda')
  const otros = html.match(/\/plataforma\/[a-z0-9-]+"/g)?.filter((s) => !s.includes(`-${sello}"`)) ?? []
  if (otros.length) {
    aviso(`no se puede probar acá: hay otros locales de la base de desarrollo en etapa de cobro (${otros.join(', ')})`)
  } else {
    await q(`update public.locales set pagado_hasta = $2 where id = any($1::uuid[]) and estado = 'activo'`, [locales, fecha(20)])
    await borrarElDia()
    await control('reset', {})
    const nada = await correr()
    const d4 = await elDia()
    anotar(nada.cuerpo.cobros?.salio === false && nada.cuerpo.cobros?.locales === 0 && (await mailsDeCobros()).length === 0, 'con todos al día: no sale nada', JSON.stringify(nada.cuerpo.cobros))
    anotar(d4?.salio_at && d4.locales === 0, 'y el día queda resuelto igual (no lo vuelve a mirar cada 10 minutos)', JSON.stringify(d4))
  }

  // ─── 6. En el celu ─────────────────────────────────────────────────────────
  titulo('6. El mail en un celu y en la compu')
  navegador = await chromium.launch({ headless: true })
  for (const ancho of [320, 390, 1280]) {
    const pagina = await navegador.newPage({ viewport: { width: ancho, height: 900 } })
    await pagina.setContent(html)
    const scroll = await pagina.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    anotar(scroll <= 0, `a ${ancho} px, sin scroll de costado`, `${scroll} px de más`)
    if (opciones.capturas && ancho !== 320) {
      const carpeta = resolve(PROYECTO, opciones.capturas)
      mkdirSync(carpeta, { recursive: true })
      await pagina.screenshot({ path: resolve(carpeta, `mail-de-cobros-${ancho}.png`), fullPage: true })
    }
    await pagina.close()
  }
} catch (err) {
  fallas++
  console.log(`\n  ✗ La prueba se cortó: ${err instanceof Error ? err.stack : err}`)
} finally {
  if (navegador) await navegador.close()
  if (locales.length) await db.query('delete from public.locales where id = any($1::uuid[])', [locales])
  await borrarElDia()
  if (resendPropio) resendPropio.kill()
  await db.end()
}

console.log(`\n${fallas ? `✗ ${fallas} cosa(s) fallaron` : '✓ Todo bien'}`)
process.exit(fallas ? 1 : 0)
