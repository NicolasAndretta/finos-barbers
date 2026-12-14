'use server'

import { createClient } from '@/lib/supabase'
import { urlPublica } from '@/lib/sitio'
import { redirect } from 'next/navigation'
import type { AuthFormState } from '@/components/ui/AuthForm'
import { esVueltaSegura } from '@/lib/auth'
import { esSlug } from '@/lib/local-datos'
import { errorDeAuth, MENSAJES_AUTH } from '@/lib/errores-auth'

export async function registerAction(
  prevState: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const nombre = formData.get('nombre') as string
  const apellido = formData.get('apellido') as string
  const email = formData.get('email') as string
  const password = formData.get('password') as string
  // De qué local llegó y a dónde volver: se mantienen hasta después del login.
  const volverRaw = formData.get('next')
  const volver = esVueltaSegura(volverRaw) ? volverRaw : null
  const localRaw = formData.get('local')
  const local = typeof localRaw === 'string' && esSlug(localRaw) ? localRaw : null

  if (!nombre || !apellido || !email || !password) {
    return { error: 'Completá todos los campos.' }
  }

  let redirectPath: string | null = null

  // La dirección pública, la misma en todo el sitio (lib/sitio.ts).
  const appUrl = urlPublica() ?? 'http://localhost:3000'

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Tras confirmar el email, Supabase redirige a nuestra ruta de callback,
        // que verifica el token y muestra la pantalla de éxito (con el local
        // del que vino, para que el botón lo lleve de vuelta ahí).
        emailRedirectTo: `${appUrl}/auth/callback${local ? `?local=${local}` : ''}`,
        data: {
          nombre,
          apellido,
          role: 'client',
          // El local del que vino también va en la cuenta (punto 5 del pase): la plantilla de
          // Supabase arma el link con {{ .SiteURL }} y el "?local=" de arriba se pierde. Al
          // confirmar, /auth/callback lo lee de acá para que el botón vuelva a ese local.
          ...(local ? { local } : {}),
        },
      },
    })

    if (error) {
      return { error: errorDeAuth(error, 'registrarse') }
    }

    if (!data.user) {
      return { error: 'No se pudo crear la cuenta. Probá de nuevo.' }
    }

    // Con la confirmación por mail prendida, Supabase no avisa que el mail ya tiene cuenta:
    // devuelve una cuenta "de mentira", sin identidades, y no manda nada. Sin esto, la persona
    // se quedaba esperando un mail que nunca llega.
    if (data.user.identities && data.user.identities.length === 0) {
      return { error: MENSAJES_AUTH.yaRegistrado }
    }

    const consulta = new URLSearchParams({ confirmar: '1' })
    if (volver) consulta.set('next', volver)
    if (local) consulta.set('local', local)
    redirectPath = `/login?${consulta.toString()}`
  } catch (err: unknown) {
    if (err instanceof Error && 'digest' in err && typeof (err as { digest?: string }).digest === 'string' && (err as { digest: string }).digest.startsWith('NEXT_REDIRECT')) {
      throw err
    }
    console.error('[registro] Falló el alta de la cuenta:', err instanceof Error ? err.message : err)
    return { error: errorDeAuth(null, 'registrarse') }
  }

  if (redirectPath) {
    redirect(redirectPath)
  }

  return {}
}
