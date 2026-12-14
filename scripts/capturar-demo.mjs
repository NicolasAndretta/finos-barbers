/**
 * scripts/capturar-demo.mjs
 *
 * Saca la foto de celu de una demo para la página del producto
 * (public/producto/<slug>-celu.webp): la pantalla de arriba de /<slug>, a 390 × 844
 * con pantalla doble (780 × 1688), como la de Roble.
 *
 *   node scripts/capturar-demo.mjs malva
 *
 * La app tiene que estar levantada contra desarrollo, con la demo cargada
 * (supabase/demos/<slug>.sql). APP_URL cambia la dirección (por defecto,
 * http://127.0.0.1:3000).
 */
import { createRequire } from 'module'
import { resolve } from 'path'

const PROYECTO = resolve(import.meta.dirname, '..')
const APP = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '')
const slug = process.argv[2]
if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
  console.error('Uso: node scripts/capturar-demo.mjs <slug>   (por ejemplo: malva)')
  process.exit(1)
}

function cargar(paquete) {
  for (const lugar of [PROYECTO, resolve(PROYECTO, '../codigo-rojo-web')]) {
    try { return createRequire(resolve(lugar, 'package.json'))(paquete) } catch { /* el siguiente */ }
  }
  console.error(`✗ No encuentro ${paquete}.`)
  process.exit(1)
}
const { chromium } = cargar('playwright')
const sharp = cargar('sharp')

const navegador = await chromium.launch({ headless: true })
try {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const p = await ctx.newPage()
  const r = await p.goto(`${APP}/${slug}`, { waitUntil: 'networkidle' })
  if (!r?.ok()) throw new Error(`/${slug} respondió ${r?.status()}`)
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(800) // que terminen las animaciones de entrada
  const png = await p.screenshot({ type: 'png' })
  const destino = resolve(PROYECTO, 'public/producto', `${slug}-celu.webp`)
  const info = await sharp(png).webp({ quality: 80 }).toFile(destino)
  console.log(`✓ ${destino} (${info.width} × ${info.height}, ${Math.round(info.size / 1024)} KB)`)
} finally {
  await navegador.close()
}
