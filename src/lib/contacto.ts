/**
 * src/lib/contacto.ts
 *
 * Cómo se guardan los datos de contacto de un local, vengan de donde vengan
 * (el alta de una muestra o "Datos del local" en su panel): la base guarda el
 * WhatsApp en formato internacional, solo con números, y el Instagram solo con
 * el usuario, y la web arma los links (lib/local-datos.ts).
 */

/**
 * El número como lo pide WhatsApp: internacional, solo números. La gente lo
 * escribe "con código de área" (11 2345-6789), y wa.me/1123456789 abre un chat
 * con un número de otro país. Los locales y sus clientes son de Argentina:
 *   1123456789 (10)     → 5491123456789   (le falta el 54 y el 9 de los celulares)
 *   541123456789 (12)   → 5491123456789   (le falta el 9)
 *   01123456789 (0 + 10) → 5491123456789  (el 0 de las llamadas de larga distancia)
 * Lo demás queda como está.
 */
export function whatsappInternacional(telefono: string): string {
  let n = (telefono ?? '').replace(/\D/g, '').replace(/^00/, '')
  if (n.length === 11 && n.startsWith('0')) n = n.slice(1)
  if (n.length === 10) return `549${n}`
  if (n.length === 12 && n.startsWith('54') && !n.startsWith('549')) return `549${n.slice(2)}`
  return n
}

/** "+54 9 11 2345-6789" o "11 2345 6789" → "5491123456789" */
export function normalizarWhatsapp(valor: string): string {
  return whatsappInternacional(valor)
}

/** null si está bien (o vacío); si no, qué decirle a quien lo cargó. */
export function errorDeWhatsapp(numeros: string): string | null {
  if (!numeros || (numeros.length >= 11 && numeros.length <= 15)) return null
  return 'Revisá el WhatsApp: va con el código de área (ej.: 11 2345 6789).'
}

/** "https://instagram.com/eltano/" o "@eltano" → "eltano". Sirve igual para TikTok. */
export function normalizarUsuario(valor: string): string {
  return valor.trim()
    .replace(/^https?:\/\/(www\.)?(instagram\.com|tiktok\.com)\//i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '')
}

export function errorDeUsuario(usuario: string, red: string): string | null {
  if (!usuario || /^[A-Za-z0-9._]{1,30}$/.test(usuario)) return null
  return `El usuario de ${red} no parece válido.`
}
