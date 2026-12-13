/**
 * scripts/resend-falso.mjs
 *
 * Un Resend de MENTIRA, para probar los mails en la PC (el recordatorio, 0027).
 * No manda nada a nadie: guarda lo que la app le pide, con las mismas
 * direcciones y respuestas que el de verdad.
 *
 *   POST /emails          un mail → { id }
 *   POST /emails/batch    varios → { data: [{ id }] }. Con
 *                         "x-batch-validation: permissive", los que rechaza
 *                         vuelven en errors: [{ index, message }] y los demás
 *                         salen, como el de verdad.
 *
 * Para las pruebas (scripts/probar-recordatorio-mail.mjs), un tablero:
 *   POST /__control/reset      empezar de cero
 *   POST /__control/config     { caido: true } → todo da error 500;
 *                              { rechazar: ['a@b.com'] } → esos mails los rechaza
 *   GET  /__control/registro   los mails que le pidieron (con el html)
 *
 * Uso: node scripts/resend-falso.mjs   (escucha en 127.0.0.1:3998)
 * La app le habla si corre con
 *   RESEND_BASE_URL=http://127.0.0.1:3998  RESEND_API_KEY=prueba  EMAIL_FROM=turnos@retoque.test
 * (la librería de Resend lee RESEND_BASE_URL sola). probar-recordatorio-mail.mjs
 * lo levanta solo.
 */
import http from 'node:http'

const PUERTO = Number(process.env.RESEND_FALSO_PUERTO || 3998)

let estado
function empezarDeCero() {
  estado = { contador: 0, registro: [], config: { caido: false, rechazar: [] } }
}
empezarDeCero()

const responder = (res, codigo, cuerpo) => {
  res.writeHead(codigo, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(cuerpo))
}
const leerCuerpo = (req) => new Promise((ok) => {
  let datos = ''
  req.on('data', (c) => { datos += c })
  req.on('end', () => { try { ok(datos ? JSON.parse(datos) : null) } catch { ok(null) } })
})

/** Un mail: sale (y queda anotado) o se rechaza, como haría Resend. */
function procesar(mail, via) {
  const destinos = [mail?.to].flat().filter(Boolean)
  if (!mail?.from || destinos.length === 0 || !mail?.subject) return { error: 'Faltan from, to o subject.' }
  if (destinos.some((d) => estado.config.rechazar.includes(d))) return { error: `Resend de mentira: rechazo ${destinos.join(', ')}.` }
  const id = `falso-${++estado.contador}`
  estado.registro.push({ id, via, from: mail.from, to: destinos, replyTo: [].concat(mail.reply_to ?? mail.replyTo ?? [])[0] ?? null, subject: mail.subject, html: mail.html ?? '', cuando: new Date().toISOString() })
  return { id }
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PUERTO}`)

  // ─── El tablero de las pruebas ──────────────────────────────────────────────
  if (url.pathname === '/__control/reset' && req.method === 'POST') { empezarDeCero(); return responder(res, 200, { ok: true }) }
  if (url.pathname === '/__control/config' && req.method === 'POST') {
    estado.config = { ...estado.config, ...(await leerCuerpo(req)) }
    return responder(res, 200, estado.config)
  }
  if (url.pathname === '/__control/registro' && req.method === 'GET') return responder(res, 200, estado.registro)

  // ─── Lo que usa la app ──────────────────────────────────────────────────────
  if (!/^Bearer \S+/.test(req.headers.authorization ?? '')) {
    return responder(res, 401, { statusCode: 401, name: 'missing_api_key', message: 'Missing API key in the authorization header' })
  }
  if (estado.config.caido) return responder(res, 500, { statusCode: 500, name: 'application_error', message: 'Resend de mentira: caído.' })

  if (url.pathname === '/emails' && req.method === 'POST') {
    const r = procesar(await leerCuerpo(req), 'uno')
    return r.error ? responder(res, 422, { statusCode: 422, name: 'validation_error', message: r.error }) : responder(res, 200, { id: r.id })
  }

  if (url.pathname === '/emails/batch' && req.method === 'POST') {
    const mails = await leerCuerpo(req)
    if (!Array.isArray(mails) || mails.length === 0 || mails.length > 100) {
      return responder(res, 422, { statusCode: 422, name: 'validation_error', message: 'Entre 1 y 100 mails.' })
    }
    const permisivo = req.headers['x-batch-validation'] === 'permissive'
    if (!permisivo) {
      // Estricto: si uno está mal, no sale ninguno.
      const malo = mails.findIndex((m) => [m?.to].flat().some((d) => estado.config.rechazar.includes(d)))
      if (malo >= 0) return responder(res, 422, { statusCode: 422, name: 'validation_error', message: `El mail ${malo} no es válido.` })
    }
    const data = []
    const errors = []
    mails.forEach((m, index) => {
      const r = procesar(m, permisivo ? 'tanda-permisiva' : 'tanda')
      if (r.error) errors.push({ index, message: r.error })
      else data.push({ id: r.id })
    })
    return responder(res, 200, permisivo ? { data, errors } : { data })
  }

  responder(res, 404, { statusCode: 404, name: 'not_found', message: `No existe ${req.method} ${url.pathname}` })
})

servidor.listen(PUERTO, '127.0.0.1', () => console.log(`Resend de mentira en http://127.0.0.1:${PUERTO}`))
