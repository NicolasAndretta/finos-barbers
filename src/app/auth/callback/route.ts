import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase'
import type { EmailOtpType } from '@supabase/supabase-js'
import { esSlug } from '@/lib/local-datos'
import { urlPublica } from '@/lib/sitio'

/**
 * Callback de Supabase Auth (confirmación de email, recuperación, etc.).
 *
 * Soporta los dos formatos de enlace que puede mandar Supabase:
 *  - PKCE / code flow:   /auth/callback?code=xxx
 *  - Token hash flow:    /auth/callback?token_hash=xxx&type=signup
 *
 * Si la verificación es exitosa, deja la sesión iniciada (cookies) y redirige
 * a una pantalla de éxito. Si falla (enlace vencido o inválido), redirige a la
 * misma pantalla en modo error.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  // Destino luego de verificar (ej. recuperación → /restablecer). Solo aceptamos
  // rutas internas para evitar open-redirects.
  const nextRaw = searchParams.get('next')
  const next = nextRaw && nextRaw.startsWith('/') ? nextRaw : null
  // De qué local se registró (lo agrega el registro): la pantalla de éxito lo
  // usa para que el botón lo lleve de vuelta a ese local.
  const localRaw = searchParams.get('local')
  const sufijoLocal = localRaw && esSlug(localRaw) ? `local=${localRaw}` : ''

  // Preferimos la URL pública configurada; el origin de la request puede venir
  // mal detrás del proxy de Hostinger.
  const base = urlPublica() ?? origin

  const supabase = await createClient()

  let ok = false
  let datosDeLaCuenta: Record<string, unknown> = {}

  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    ok = !error
    datosDeLaCuenta = data?.user?.user_metadata ?? {}
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    ok = !error
    datosDeLaCuenta = data?.user?.user_metadata ?? {}
  }

  if (ok) {
    if (!next && type !== 'recovery') {
      // La plantilla de Supabase arma el link con {{ .SiteURL }}: lo que iba en la dirección de
      // vuelta (el local, o que se está dando de alta un local) se pierde. Por eso también viaja
      // en la cuenta, y se lee de acá.
      // 1. Se estaba dando de alta un local (/empezar): sigue con los datos del local.
      if (datosDeLaCuenta.alta === true) return NextResponse.redirect(`${base}/empezar/local`)
      // 2. Se registró desde un local (punto 5 del pase): el botón vuelve a ese local.
      const localDeLaCuenta = typeof datosDeLaCuenta.local === 'string' && esSlug(datosDeLaCuenta.local) ? datosDeLaCuenta.local : null
      const sufijo = sufijoLocal || (localDeLaCuenta ? `local=${localDeLaCuenta}` : '')
      return NextResponse.redirect(`${base}/auth/confirmado${sufijo ? `?${sufijo}` : ''}`)
    }
    const dest = next || '/restablecer'
    return NextResponse.redirect(`${base}${dest}`)
  }

  // Falló: si venía de recuperación, mandamos a pedir un enlace nuevo.
  const errorDest = next === '/restablecer' ? '/recuperar?error=1' : `/auth/confirmado?error=1${sufijoLocal ? `&${sufijoLocal}` : ''}`
  return NextResponse.redirect(`${base}${errorDest}`)
}
