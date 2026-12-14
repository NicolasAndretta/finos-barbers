/**
 * src/lib/errores-auth.ts
 *
 * Los errores de Supabase Auth, en castellano (punto 6 del pase después del dominio).
 *
 * Hasta el 14/12 el login, el registro y "recuperar" mostraban el `error.message` de Supabase
 * tal cual: "Invalid login credentials", "User already registered"... Acá se traducen los que
 * aparecen de verdad. Se busca primero por el código (`error.code`, el que no cambia entre
 * versiones) y, si no viene, por el texto. Lo que no se reconoce no se muestra en inglés: sale
 * un mensaje general, y el original queda en el registro del servidor.
 */

type ErrorDeAuth = { code?: string | null; message?: string | null; status?: number | null }

/** Qué hace la persona en ese momento: cambia el mensaje general y alguna frase. */
export type MomentoDeAuth = 'entrar' | 'registrarse' | 'recuperar' | 'nueva-clave'

const GENERAL: Record<MomentoDeAuth, string> = {
  entrar: 'No pudimos iniciar tu sesión. Probá de nuevo en un momento.',
  registrarse: 'No pudimos crear tu cuenta. Probá de nuevo en un momento.',
  recuperar: 'No pudimos mandarte el mail. Probá de nuevo en un momento.',
  'nueva-clave': 'No pudimos guardar tu contraseña nueva. Probá de nuevo en un momento.',
}

export const MENSAJES_AUTH = {
  credenciales: 'El mail o la contraseña no coinciden. Revisalos y probá de nuevo.',
  sinConfirmar: 'Todavía no confirmaste tu mail. Buscá el mail que te mandamos y tocá el botón (mirá también en spam).',
  yaRegistrado: 'Ya hay una cuenta con ese mail. Iniciá sesión, o tocá "¿Olvidaste tu contraseña?".',
  demasiados: 'Demasiados intentos seguidos. Esperá unos minutos y probá de nuevo.',
  claveCorta: 'La contraseña tiene que tener al menos 6 caracteres.',
  claveDebil: 'Esa contraseña es muy fácil de adivinar: elegí otra más larga.',
  claveIgual: 'La contraseña nueva tiene que ser distinta de la anterior.',
  mailInvalido: 'Ese mail no parece válido. Revisalo.',
  registroCerrado: 'Por ahora no se pueden crear cuentas nuevas. Escribinos y te ayudamos.',
  linkVencido: 'El link venció o ya se usó. Pedí uno nuevo.',
} as const

/** Por código de Supabase Auth (los que llegan en `error.code`). */
const POR_CODIGO: Record<string, keyof typeof MENSAJES_AUTH> = {
  invalid_credentials: 'credenciales',
  email_not_confirmed: 'sinConfirmar',
  user_already_exists: 'yaRegistrado',
  email_exists: 'yaRegistrado',
  over_request_rate_limit: 'demasiados',
  over_email_send_rate_limit: 'demasiados',
  over_sms_send_rate_limit: 'demasiados',
  weak_password: 'claveDebil',
  same_password: 'claveIgual',
  email_address_invalid: 'mailInvalido',
  validation_failed: 'mailInvalido',
  signup_disabled: 'registroCerrado',
  email_provider_disabled: 'registroCerrado',
  otp_expired: 'linkVencido',
  flow_state_expired: 'linkVencido',
}

/** Por texto, para las versiones que no mandan el código. */
const POR_TEXTO: [RegExp, keyof typeof MENSAJES_AUTH][] = [
  [/invalid login credentials/i, 'credenciales'],
  [/email not confirmed/i, 'sinConfirmar'],
  [/already (been )?registered|already exists/i, 'yaRegistrado'],
  [/rate limit|too many requests|for security purposes, you can only request this/i, 'demasiados'],
  [/password should be at least/i, 'claveCorta'],
  [/password.*(weak|pwned|known to be)/i, 'claveDebil'],
  [/should be different from the old password/i, 'claveIgual'],
  [/unable to validate email address|invalid format|email address .* is invalid/i, 'mailInvalido'],
  [/signups? not allowed|signup is disabled/i, 'registroCerrado'],
  [/expired|invalid.*(token|link)/i, 'linkVencido'],
]

/**
 * El mensaje para mostrar. `momento` elige el general cuando el error no se reconoce. Un
 * error con status 429 es siempre "demasiados intentos", diga lo que diga.
 */
export function errorDeAuth(error: ErrorDeAuth | null | undefined, momento: MomentoDeAuth): string {
  if (!error) return GENERAL[momento]
  if (error.status === 429) return MENSAJES_AUTH.demasiados
  const porCodigo = error.code ? POR_CODIGO[error.code] : undefined
  if (porCodigo) return MENSAJES_AUTH[porCodigo]
  const texto = error.message ?? ''
  const porTexto = POR_TEXTO.find(([patron]) => patron.test(texto))
  if (porTexto) return MENSAJES_AUTH[porTexto[1]]
  console.error(`[auth] Error sin traducir (${momento}):`, error.code ?? '-', texto)
  return GENERAL[momento]
}
