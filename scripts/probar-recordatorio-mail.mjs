/**
 * scripts/probar-recordatorio-mail.mjs
 *
 * El recordatorio automático por mail, 24 horas antes (0027, 08/12/2026), con
 * un Resend de mentira (scripts/resend-falso.mjs): no sale nada a internet.
 *
 * Qué prueba:
 *   1. La puerta: /api/recordatorios sin la llave, o con otra, no hace nada.
 *   2. A quién le llega: solo los turnos de un local activo, pendientes o
 *      confirmados, con mail, que empiezan en las próximas 24 horas y que se
 *      reservaron con más de 24 horas de anticipación. Una vez cada uno.
 *   3. El mail: el local como remitente, el asunto, los datos, "Sí, voy" y "No
 *      puedo ir" con un link nuevo (el de la reserva sigue andando), la seña
 *      que falta y el plazo para cancelar. Entra en un celu de 320.
 *   4. Si Resend rechaza uno o se cae: los demás salen, y los que no vuelven a
 *      la cola (hasta 3 intentos).
 *   5. Los botones: "Sí, voy" pide un toque y queda anotado; "No puedo ir" abre
 *      la pregunta de cancelar, o el WhatsApp del local si ya pasó el plazo.
 *   6. El panel: "Confirmó que viene" y "Le llegó el recordatorio por mail", en
 *      los turnos y en los recordatorios por WhatsApp.
 *   7. El reloj de la base: está programado, apagado no llama a nadie, y
 *      prendido le pide a la app los recordatorios (pg_net) y ella contesta.
 *   8. La página del link, de 320 a 1920.
 *
 * Solo desarrollo: arma sus datos y los borra al final. La app tiene que estar
 * levantada (ver arriba de probar-cobros.mjs) y apuntando al Resend de mentira:
 *   RESEND_BASE_URL=http://127.0.0.1:3998 RESEND_API_KEY=prueba EMAIL_FROM=turnos@retoque.test
 */
import { createRequire } from 'module'
import { spawn } from 'child_process'
import { randomBytes, createHash } from 'crypto'
import { resolve } from 'path'
import { leerEnv } from './lib/entorno.mjs'

const PROYECTO = resolve(import.meta.dirname, '..')
const APP = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '')
const RESEND = 'http://127.0.0.1:3998'
const REMITENTE = 'turnos@retoque.test'
const MAIL_DEL_LOCAL = 'local-aviso@retoque.test'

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
// Solo los recordatorios: la misma llamada puede mandar también el mail de cobros al equipo (0030),
// que tiene su prueba (probar-mail-de-cobros.mjs).
const registro = () => control('registro').then((lista) => lista.filter((m) => !m.subject.startsWith('Cobros de hoy')))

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

const llave = (await uno(`select decrypted_secret as v from vault.decrypted_secrets where name = 'recordatorios_llave'`))?.v
if (!llave) {
  console.error('✗ No está la llave de los recordatorios: falta correr la migración 0027 en desarrollo.')
  process.exit(1)
}
const correr = async (conLlave = llave) => {
  const r = await fetch(`${APP}/api/recordatorios`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(conLlave !== null && { Authorization: `Bearer ${conLlave}` }) },
    body: '{}',
  })
  return { estado: r.status, cuerpo: await r.json().catch(() => ({})) }
}

// ¿La app apunta al Resend de mentira? Si no, ni se toma nada (dice "apagado").
const prueba = await correr()
if (prueba.cuerpo?.apagado) {
  console.error(`✗ La app no apunta al Resend de mentira (${prueba.cuerpo.apagado}). Levantala con:`)
  console.error(`  RESEND_BASE_URL=${RESEND} RESEND_API_KEY=prueba EMAIL_FROM=${REMITENTE} (además de lo de arriba de probar-cobros.mjs)`)
  if (resendPropio) resendPropio.kill()
  await db.end()
  process.exit(1)
}

const navegador = await chromium.launch({ headless: true })
const sello = Date.now()
const SLUG = `aviso-${sello}`
const SLUG_MUESTRA = `aviso-muestra-${sello}`
const cuentas = []
const locales = []
let fallas = 0
const anotar = (ok, texto, detalle = '') => { if (!ok) fallas++; console.log(`  ${ok ? '✓' : '✗'} ${texto}${!ok && detalle ? ` — ${detalle}` : ''}`) }
const titulo = (t) => console.log(`\n${t}`)
const texto = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const huella = (token) => createHash('sha256').update(token, 'utf8').digest('hex')
const mail = (n) => `${n}.aviso.${sello}@example.com`
const seSaleAlgo = (p) => p.evaluate(() => {
  if (document.documentElement.scrollWidth > window.innerWidth) return 'scroll de costado'
  for (const el of document.querySelectorAll('main *')) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.right > window.innerWidth + 1) {
      return `<${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 50)}"> "${(el.textContent || '').trim().slice(0, 40)}"`
    }
  }
  return ''
})

try {
  const crearLocal = async (slug, nombre, estado) => {
    const id = (await uno(
      `insert into public.locales (slug, nombre, estado, rubro, ciudad, whatsapp, alias_pago, sena_porcentaje, email)
       values ($1, $2, $3, 'barberia', 'Córdoba', '5491100000005', 'aviso.alias', 40, $4) returning id`, [slug, nombre, estado, MAIL_DEL_LOCAL])).id
    locales.push(id)
    return id
  }
  const localId = await crearLocal(SLUG, 'Barbería Aviso', 'activo')
  const muestraId = await crearLocal(SLUG_MUESTRA, 'Barbería Muestra Aviso', 'demo')
  const nuevoBarbero = async (local, nombre) => (await uno(`insert into public.barberos (nombre, apellido, local_id) values ($1, 'Aviso', $2) returning id`, [nombre, local])).id
  const nuevoServicio = async (local) => (await uno(`insert into public.servicios (nombre, precio, duracion_minutos, local_id) values ('Corte Aviso', 10000, 30, $1) returning id`, [local])).id
  const beto = await nuevoBarbero(localId, 'Beto')
  const otro = await nuevoBarbero(localId, 'Otro')
  const servicio = await nuevoServicio(localId)
  const betoMuestra = await nuevoBarbero(muestraId, 'Muestra')
  const servicioMuestra = await nuevoServicio(muestraId)

  const crearCuenta = async (nombre) => {
    const email = mail(nombre.toLowerCase())
    const clave = `Aviso-${sello}-x`
    const { id } = await admin('POST', '/auth/v1/admin/users', { email, password: clave, email_confirm: true, user_metadata: { nombre, apellido: 'Aviso' } })
    cuentas.push(id)
    return { id, email, clave }
  }
  const duena = await crearCuenta('Duena')
  const conCuenta = await crearCuenta('Carla')
  await q(`insert into public.membresias (user_id, local_id, rol) values ($1, $2, 'dueno'), ($3, $2, 'cliente')`, [duena.id, localId, conCuenta.id])

  // Un turno a tantas horas de ahora (en la hora de Argentina). "antes": hace
  // cuánto se reservó (por defecto, hace 3 días).
  const turno = async (horas, datos = {}) => {
    const { fecha, hora } = await uno(`
      select to_char(x, 'YYYY-MM-DD') as fecha, to_char(x, 'HH24:MI') as hora
        from (select date_trunc('minute', (now() at time zone 'America/Argentina/Buenos_Aires') + make_interval(mins => $1)) as x) y`,
    [Math.round(horas * 60)])
    const id = (await uno(
      `insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, metodo_pago, sena_monto, sena_estado,
                                   cliente_id, cliente_nombre, cliente_telefono, cliente_email, cancelacion_horas, created_at,
                                   link_huella, recordatorio_intentos)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 'pendiente', $9, $10, $11, $12, $13, now() - $14::interval, $15, $16) returning id`,
      [datos.local ?? localId, datos.barbero ?? beto, datos.servicio ?? servicio, fecha, hora, datos.estado ?? 'confirmado',
       datos.metodo ?? null, datos.sena ?? 0, datos.cliente ?? null, datos.cliente ? null : (datos.nombre ?? 'Cliente Aviso'),
       datos.cliente ? null : '1123456789', datos.cliente ? null : (datos.email === undefined ? null : datos.email),
       datos.plazo ?? null, datos.antes ?? '3 days', datos.link ? huella(datos.link) : null, datos.intentos ?? 0])).id
    return { id, fecha, hora }
  }
  const tokenReserva = randomBytes(32).toString('base64url')
  const T = {
    ok: await turno(20, { nombre: 'Martín Gómez', email: mail('martin'), link: tokenReserva }),
    sena: await turno(19, { nombre: 'Lucía Pérez', email: mail('lucia'), estado: 'pendiente', metodo: 'transferencia', sena: 4000 }),
    plazo48: await turno(18, { nombre: 'Pedro Plazo', email: mail('pedro'), plazo: 48 }),
    cuenta: await turno(14, { cliente: conCuenta.id }),
    cancelar: await turno(21, { nombre: 'Nora Cancela', email: mail('nora') }),
    rechazado: await turno(13, { nombre: 'Raúl Rechazo', email: mail('raul') }),
    caido: await turno(11, { nombre: 'Celia Caída', email: mail('celia') }),
    // Los que NO:
    tarde: await turno(17, { nombre: 'Tomás Tarde', email: mail('tomas'), antes: '2 hours' }),
    lejos: await turno(30, { nombre: 'Lola Lejos', email: mail('lola') }),
    cancelado: await turno(16, { nombre: 'Carlos Cancelado', email: mail('carlos'), estado: 'cancelado' }),
    sinMail: await turno(15, { nombre: 'Sin Mail', email: null }),
    paso: await turno(-1, { nombre: 'Pablo Pasado', email: mail('pablo') }),
    muestra: await turno(20, { nombre: 'Mónica Muestra', email: mail('monica'), local: muestraId, barbero: betoMuestra, servicio: servicioMuestra }),
    tope: await turno(12, { nombre: 'Tito Tope', email: mail('tito'), intentos: 3 }),
  }
  const hoyAR = (await uno(`select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD') as h`)).h
  const cuandoDe = (fecha) => (fecha === hoyAR ? 'hoy' : 'mañana')
  const dbTurno = (id) => uno('select * from public.turnos where id = $1', [id])

  // ─── 1. La puerta ──────────────────────────────────────────────────────────
  titulo('1. La puerta: sin la llave no se manda nada')
  // Con cuerpo, para que vaya por POST: sin cuerpo sale un GET, que el Resend de mentira no toma
  // como reset (y si ya estaba prendido, quedaban los mails de las otras pruebas).
  await control('reset', {})
  const sinLlave = await correr(null)
  const otraLlave = await correr(randomBytes(32).toString('hex'))
  const cualquiera = await correr('hola')
  anotar(sinLlave.estado === 401 && otraLlave.estado === 401 && cualquiera.estado === 401, 'sin llave, con otra o con cualquier cosa: 401', `${sinLlave.estado} / ${otraLlave.estado} / ${cualquiera.estado}`)
  anotar((await registro()).length === 0 && !(await dbTurno(T.ok.id)).recordatorio_mail_at, 'y no se tomó ni salió nada')

  // ─── 2. A quién le llega ───────────────────────────────────────────────────
  titulo('2. A quién le llega, y una sola vez')
  await control('config', { caido: false, rechazar: [mail('raul')] })
  const r1 = await correr()
  anotar(r1.estado === 200 && r1.cuerpo.tomados >= 7, 'con la llave: 200, y toma los que tocan', JSON.stringify(r1.cuerpo))
  let mails = await registro()
  const para = (email) => mails.filter((m) => m.to.includes(email))
  for (const [n, email] of [['al confirmado', mail('martin')], ['al que le falta la seña', mail('lucia')], ['al de 48 horas de plazo', mail('pedro')],
                             ['al de una cuenta (al mail de la cuenta)', conCuenta.email], ['al que después cancela', mail('nora')]]) {
    anotar(para(email).length === 1, `le llega ${n}`, `${para(email).length} mails`)
  }
  for (const [n, email] of [['reservó hace 2 horas', mail('tomas')], ['es en 30 horas', mail('lola')], ['está cancelado', mail('carlos')],
                             ['ya pasó', mail('pablo')], ['es de una muestra', mail('monica')], ['ya se intentó 3 veces', mail('tito')]]) {
    anotar(para(email).length === 0, `no le llega al que ${n}`)
  }
  const sinMail = await dbTurno(T.sinMail.id)
  anotar(!sinMail.recordatorio_mail_at && sinMail.recordatorio_intentos === 0, 'al que no dejó mail no se le intenta')
  anotar(mails.every((m) => m.via === 'tanda-permisiva'), 'salen todos en una tanda, y si Resend rechaza uno los demás salen igual')

  // ─── 3. El mail ────────────────────────────────────────────────────────────
  titulo('3. El mail')
  const m = para(mail('martin'))[0]
  anotar(m?.from === `Barbería Aviso <${REMITENTE}>`, 'sale con el nombre del local y el remitente de EMAIL_FROM', m?.from)
  anotar(m?.replyTo === MAIL_DEL_LOCAL, 'si el cliente contesta, le llega al mail del local', m?.replyTo ?? 'sin responder a')
  anotar(m?.subject === `Recordatorio: ${cuandoDe(T.ok.fecha)} a las ${T.ok.hora} tenés turno`, 'el asunto: cuándo y a qué hora', m?.subject)
  const html = m?.html ?? ''
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, '&'))
  const voy = links.find((l) => l.endsWith('?voy=1')) ?? ''
  const noPuedo = links.find((l) => l.endsWith('?cancelar=1')) ?? ''
  const token = (voy.match(/\/mi-turno\/([A-Za-z0-9_-]{43})\?voy=1$/) ?? [])[1] ?? ''
  anotar(voy.startsWith(`${APP}/${SLUG}/mi-turno/`) && Boolean(token), '"Sí, voy" lleva al link del turno, con ?voy=1', voy)
  anotar(noPuedo === voy.replace('?voy=1', '?cancelar=1'), '"No puedo ir" lleva al mismo link, con ?cancelar=1', noPuedo)
  anotar(/>\s*Sí, voy\s*</.test(html) && />\s*No puedo ir\s*</.test(html), 'los dos botones dicen "Sí, voy" y "No puedo ir"')
  anotar(token !== tokenReserva, 'el link es nuevo (el de la reserva no está guardado en ningún lado)')
  const ok = await dbTurno(T.ok.id)
  anotar(ok.recordatorio_huella === huella(token) && ok.link_huella === huella(tokenReserva), 'en la base queda la huella del link nuevo, y la del de la reserva no cambia')
  anotar(Boolean(ok.recordatorio_mail_at) && ok.recordatorio_intentos === 1, 'queda anotado que salió (1 intento)')
  anotar(html.includes('Martín') && !html.includes('Gómez') && html.includes('Corte Aviso') && html.includes('Beto Aviso') && html.includes(T.ok.hora),
    'saluda por el nombre y tiene el servicio, con quién y la hora')
  anotar(html.includes('Se puede cancelar hasta 2 horas antes'), 'dice hasta cuándo se puede cancelar desde el link')
  const htmlSena = para(mail('lucia'))[0]?.html ?? ''
  anotar(htmlSena.includes('Todavía falta la seña de $4.000'), 'si falta la seña, lo dice')
  const htmlPlazo = para(mail('pedro'))[0]?.html ?? ''
  anotar(htmlPlazo.includes('ya pasó el plazo para cancelarlo desde el link') && !htmlPlazo.includes('Se puede cancelar hasta'),
    'si ya pasó el plazo para cancelar (48 horas), le dice que le avise al local')

  // El mail, en un celu de 320 y en una compu.
  const vistaMail = await navegador.newPage({ viewport: { width: 320, height: 900 } })
  await vistaMail.setContent(html)
  const anchoMail = await vistaMail.evaluate(() => document.documentElement.scrollWidth)
  anotar(anchoMail <= 320, 'el mail entra en un celu de 320 sin scroll de costado', `${anchoMail}px`)
  await vistaMail.close()

  // ─── 4. Resend rechaza uno, o se cae ───────────────────────────────────────
  titulo('4. Si no sale, vuelve a la cola (hasta 3 intentos)')
  const raul = await dbTurno(T.rechazado.id)
  anotar(!raul.recordatorio_mail_at && raul.recordatorio_intentos === 1 && para(mail('raul')).length === 0,
    'el que Resend rechazó no salió y volvió a la cola (1 intento)', `${raul.recordatorio_mail_at} / ${raul.recordatorio_intentos}`)
  await control('config', { rechazar: [] })
  const r2 = await correr()
  mails = await registro()
  anotar(para(mail('raul')).length === 1 && (await dbTurno(T.rechazado.id)).recordatorio_intentos === 2, 'en la vuelta siguiente sale (2.º intento)')
  anotar(para(mail('martin')).length === 1 && para(mail('lucia')).length === 1, 'y a los que ya les llegó no se les manda de nuevo', JSON.stringify(r2.cuerpo))
  // Resend caído: el de Celia ya salió en la primera vuelta; se arma otro.
  const caido = await turno(10, { nombre: 'Celia Otra', email: mail('celia2') })
  await control('config', { caido: true })
  const r3 = await correr()
  const celia = await dbTurno(caido.id)
  anotar(r3.estado === 200 && r3.cuerpo.fallaron >= 1 && !celia.recordatorio_mail_at && celia.recordatorio_intentos === 1,
    'con Resend caído no sale ninguno, y vuelven a la cola', JSON.stringify(r3.cuerpo))
  await control('config', { caido: false })
  await correr()
  mails = await registro()
  anotar(para(mail('celia2')).length === 1, 'cuando vuelve Resend, sale')
  await q('update public.turnos set recordatorio_intentos = 2, recordatorio_mail_at = null where id = $1', [caido.id])
  await control('config', { caido: true })
  await correr()
  await control('config', { caido: false })
  await correr()
  const agotado = await dbTurno(caido.id)
  anotar(agotado.recordatorio_intentos === 3 && !agotado.recordatorio_mail_at && para(mail('celia2')).length === 1,
    'al tercer intento fallido no se intenta más', `${agotado.recordatorio_intentos}`)

  // ─── 5. Los botones ────────────────────────────────────────────────────────
  titulo('5. "Sí, voy" y "No puedo ir"')
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  await ctx.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'WhatsApp (de mentira)' }))
  const p = await ctx.newPage()
  await p.goto(voy, { waitUntil: 'networkidle' })
  const venis = p.getByRole('region', { name: 'Confirmar que venís' })
  anotar(await venis.count() === 1 && (await texto(venis)).includes('¿Venís?'), 'desde "Sí, voy" la página pregunta "¿Venís?"')
  anotar(!(await dbTurno(T.ok.id)).asistencia_confirmada_at, 'abrir el link solo no cuenta como confirmado (los correos abren links para revisarlos)')
  await venis.getByRole('button', { name: 'Sí, voy' }).click()
  await p.getByText('✓ Confirmaste que venís. ¡Te esperamos!').waitFor({ timeout: 30_000 })
  anotar(await venis.count() === 0, 'al tocarlo: "✓ Confirmaste que venís", sin el botón')
  anotar(Boolean((await dbTurno(T.ok.id)).asistencia_confirmada_at), 'y queda anotado en la base')
  await p.goto(`${APP}/${SLUG}/mi-turno/${tokenReserva}`, { waitUntil: 'networkidle' })
  anotar((await texto(p.locator('main'))).includes('Confirmaste que venís') && await venis.count() === 0,
    'el link de la reserva sigue andando, y también lo muestra confirmado')
  const tokenSena = ([...(para(mail('lucia'))[0]?.html ?? '').matchAll(/mi-turno\/([A-Za-z0-9_-]{43})\?voy=1/g)][0] ?? [])[1]
  await p.goto(`${APP}/${SLUG}/mi-turno/${tokenSena}`, { waitUntil: 'networkidle' })
  anotar(await venis.count() === 0 && (await texto(p.locator('main'))).includes('Falta la seña'), 'sin ?voy=1 la página es la de siempre (no pregunta)')

  const htmlNora = para(mail('nora'))[0]?.html ?? ''
  const noPuedoNora = ([...htmlNora.matchAll(/href="([^"]+\?cancelar=1)"/g)][0] ?? [])[1] ?? ''
  await p.goto(noPuedoNora, { waitUntil: 'networkidle' })
  const pregunta = p.getByText('¿Cancelar este turno?')
  anotar(await pregunta.isVisible().catch(() => false), 'desde "No puedo ir" la pregunta de cancelar ya está abierta y a la vista')
  await p.getByRole('button', { name: 'Sí, cancelar' }).click()
  await p.getByText('Cancelado', { exact: true }).waitFor({ timeout: 30_000 })
  const nora = await dbTurno(T.cancelar.id)
  anotar(nora.estado === 'cancelado' && nora.cancelado_por === 'cliente', 'y se cancela: el horario queda libre')

  const noPuedoPedro = ([...htmlPlazo.matchAll(/href="([^"]+\?cancelar=1)"/g)][0] ?? [])[1] ?? ''
  await p.goto(noPuedoPedro, { waitUntil: 'networkidle' })
  const cuerpoPedro = await texto(p.locator('main'))
  anotar(cuerpoPedro.includes('se podía cancelar desde acá hasta 2 días antes') && await p.getByRole('link', { name: 'Escribirle por WhatsApp' }).count() === 1
    && await p.getByRole('button', { name: 'Cancelar el turno' }).count() === 0,
  'si ya pasó el plazo, "No puedo ir" muestra el WhatsApp del local (y no deja cancelar)')

  // Lo que la base no deja, directo.
  const intento = async (sql, p2) => { try { await q(sql, p2); return '' } catch (e) { return e.message } }
  const tokenNora = noPuedoNora.match(/mi-turno\/([A-Za-z0-9_-]{43})/)?.[1] ?? ''
  anotar(await intento('select public.confirmar_asistencia_por_link($1)', [tokenNora]) === 'Este turno está cancelado.', 'un turno cancelado no se confirma')
  anotar(await intento('select public.confirmar_asistencia_por_link($1)', [randomBytes(32).toString('base64url')]) === 'Ese link no es de ningún turno.', 'un link que no existe tampoco')
  anotar(await intento('select public.dejar_resena_por_link($1, 5, $2)', [token, 'Muy bien todo']) !== 'Ese link no es de ningún turno.',
    'la reseña también reconoce el link del recordatorio')
  await p.goto(`${APP}/${SLUG}/mi-turno/${randomBytes(32).toString('base64url')}?voy=1`, { waitUntil: 'networkidle' })
  anotar((await texto(p.locator('main'))).includes('No encontramos ese turno'), 'un link inventado con ?voy=1: "No encontramos ese turno"')

  // ─── 6. El panel ───────────────────────────────────────────────────────────
  titulo('6. El panel del local')
  await p.goto(`${APP}/login?local=${SLUG}`, { waitUntil: 'networkidle' })
  await p.fill('#email', duena.email); await p.fill('#password', duena.clave)
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }), p.click('button[type="submit"]')])
  await p.goto(`${APP}/${SLUG}/admin/turnos`, { waitUntil: 'networkidle' })
  await p.locator(`[data-turno="${T.ok.id}"]`).waitFor({ timeout: 30_000 })
  anotar((await texto(p.locator(`[data-turno="${T.ok.id}"]`))).includes('Confirmó que viene'), 'Turnos: el que tocó "Sí, voy" dice "Confirmó que viene"')
  const filaSena = await texto(p.locator(`[data-turno="${T.sena.id}"]`))
  anotar(filaSena.includes('Le llegó el recordatorio por mail') && !filaSena.includes('Confirmó que viene'), 'el que solo recibió el mail dice "Le llegó el recordatorio por mail"')
  const filaLejos = await texto(p.locator(`[data-turno="${T.lejos.id}"]`))
  anotar(!filaLejos.includes('recordatorio') && !filaLejos.includes('Confirmó'), 'y el que todavía no, nada')

  // Los recordatorios por WhatsApp del inicio: el próximo día con turnos (de
  // mañana en adelante). Dos turnos de mañana, con otro profesional.
  const manana = (await uno(`select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date + 1, 'YYYY-MM-DD') as d`)).d
  const enManana = async (hora, extra) => (await uno(
    `insert into public.turnos (local_id, barbero_id, servicio_id, fecha, hora, estado, cliente_nombre, cliente_telefono, cliente_email, recordatorio_mail_at, asistencia_confirmada_at)
     values ($1, $2, $3, $4, $5, 'confirmado', $6, '1199998888', $7, $8, $9) returning id`,
    [localId, otro, servicio, manana, hora, extra.nombre, mail(extra.nombre.toLowerCase().replace(/\s/g, '')), extra.mail ? new Date() : null, extra.va ? new Date() : null])).id
  const dMail = await enManana('09:07', { nombre: 'Dani Mail', mail: true })
  const dVa = await enManana('09:13', { nombre: 'Dani Va', mail: true, va: true })
  const dNada = await enManana('09:19', { nombre: 'Dani Nada' })
  await p.goto(`${APP}/${SLUG}/admin/dashboard`, { waitUntil: 'networkidle' })
  const fila = (id) => p.locator(`[data-recordatorio="${id}"]`)
  await fila(dMail).waitFor({ timeout: 30_000 })
  anotar((await texto(fila(dMail))).includes('Le llegó el recordatorio por mail'), 'Inicio: el que recibió el mail lo dice')
  anotar((await texto(fila(dVa))).includes('✓ Confirmó que viene (desde el mail)'), 'el que confirmó, "✓ Confirmó que viene (desde el mail)"')
  const nada = await texto(fila(dNada))
  anotar(!nada.includes('mail') && !nada.includes('Confirmó'), 'el que no, nada (y sigue su botón de WhatsApp)')

  // ─── 7. El reloj de la base ────────────────────────────────────────────────
  titulo('7. El reloj de la base')
  const job = await uno(`select schedule, command from cron.job where jobname = 'recordatorios-por-mail'`)
  anotar(job?.schedule === '*/10 * * * *', 'está programado cada 10 minutos', job?.schedule)
  await q(`select public.prender_recordatorios(null)`)
  anotar((await q(job.command)).length === 0, 'apagado (sin dirección): no le pide nada a nadie')
  const errorDir = await intento(`select public.prender_recordatorios('ftp://algo')`)
  anotar(errorDir.includes('tiene que empezar con https://'), 'prender con algo que no es una dirección: no deja')
  // La base corre en Docker: para ella, la PC es host.docker.internal.
  const puerto = new URL(APP).port || '80'
  await q(`select public.prender_recordatorios($1)`, [`http://host.docker.internal:${puerto}/`])
  const pedido = (await q(job.command))[0]
  const idPedido = Object.values(pedido ?? {})[0]
  let respuesta = null
  for (let i = 0; i < 60 && !respuesta; i++) {
    await new Promise((r) => setTimeout(r, 500))
    respuesta = await uno('select status_code, content, error_msg from net._http_response where id = $1', [idPedido])
  }
  anotar(respuesta?.status_code === 200 && /"tomados"/.test(respuesta?.content ?? ''),
    'prendido: la base le pide los recordatorios a la app (con su llave) y la app contesta', JSON.stringify(respuesta).slice(0, 200))
  await q(`select public.prender_recordatorios(null)`)

  // ─── 8. Todos los anchos ───────────────────────────────────────────────────
  titulo('8. La página del link con "¿Venís?", de 320 a 1920')
  const malos = []
  const htmlLucia = para(mail('lucia'))[0]?.html ?? ''
  const voyLucia = ([...htmlLucia.matchAll(/href="([^"]+\?voy=1)"/g)][0] ?? [])[1] ?? ''
  const p2 = await ctx.newPage()
  for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
    await p2.setViewportSize({ width: ancho, height: 900 })
    await p2.goto(voyLucia, { waitUntil: 'networkidle' })
    if (await p2.getByRole('region', { name: 'Confirmar que venís' }).count() !== 1) malos.push(`${ancho}: no está "¿Venís?"`)
    const problema = await seSaleAlgo(p2)
    if (problema) malos.push(`${ancho}: ${problema}`)
  }
  anotar(malos.length === 0, 'sin nada que se salga del ancho', malos.join(' · '))
  await ctx.close()
} catch (e) {
  fallas++
  console.error(`\n✗ La prueba se cortó: ${e.message.split('\n')[0]}`)
} finally {
  await navegador.close()
  await q(`select public.prender_recordatorios(null)`).catch(() => {})
  for (const id of locales) {
    for (const tabla of ['turnos', 'horarios', 'membresias', 'servicios', 'barberos']) await db.query(`delete from public.${tabla} where local_id = $1`, [id])
    await db.query('delete from public.locales where id = $1', [id])
  }
  const ids = cuentas.filter(Boolean)
  if (ids.length) await db.query('delete from public.membresias where user_id = any($1::uuid[])', [ids])
  await db.end()
  for (const id of ids) await admin('DELETE', `/auth/v1/admin/users/${id}`)
  if (resendPropio) resendPropio.kill()
}

console.log(fallas === 0 ? '\n✓ Recordatorio por mail: todo bien.' : `\n✗ Recordatorio por mail: ${fallas} control(es) fallaron.`)
process.exit(fallas === 0 ? 0 : 1)
