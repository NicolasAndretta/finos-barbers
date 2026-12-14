'use client'

/**
 * El formulario del paso 1 del alta: la cuenta. Si Supabase pide confirmar el
 * mail (en producción), en su lugar queda el aviso "revisá tu mail", con la
 * opción de mandarlo de nuevo o de corregir el mail.
 *
 * Se manda con onSubmit (no con action): así un error no vacía lo que ya se
 * escribió.
 */

import { startTransition, useActionState, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { crearCuentaParaAlta, reenviarConfirmacion, type EstadoCuentaAlta } from '@/app/actions/alta'
import { Spinner } from '@/components/ui/Spinner'

const CAMPO =
  'w-full rounded-xl bg-zinc-800 border border-zinc-700 px-4 py-3 text-base sm:text-sm text-white placeholder-zinc-500 ' +
  'focus:outline-none focus:border-white focus:ring-2 focus:ring-white/10 transition-colors'
const ETIQUETA = 'block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1.5'

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="p-4 rounded-lg bg-red-950/30 border border-red-800/50 text-red-300 text-sm leading-relaxed">
      {children}
    </div>
  )
}

export function CuentaForm({ plan, rubro }: { plan: string | null; rubro: string | null }) {
  // Cambiar la llave arma el formulario de cero (para corregir el mail).
  const [vuelta, setVuelta] = useState(0)
  return <Paso key={vuelta} plan={plan} rubro={rubro} otraVez={() => setVuelta((v) => v + 1)} />
}

function Paso({ plan, rubro, otraVez }: { plan: string | null; rubro: string | null; otraVez: () => void }) {
  const [estado, crear, creando] = useActionState(crearCuentaParaAlta, {} as EstadoCuentaAlta)
  const [reenvio, reenviar, reenviando] = useActionState(reenviarConfirmacion, {} as EstadoCuentaAlta)
  const [valores, setValores] = useState({ nombre: '', apellido: '', email: '', password: '' })
  const [verClave, setVerClave] = useState(false)

  const cambiar = (campo: keyof typeof valores) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValores((v) => ({ ...v, [campo]: e.target.value }))

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const datos = new FormData(e.currentTarget)
    startTransition(() => crear(datos))
  }

  function mandarDeNuevo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const datos = new FormData(e.currentTarget)
    startTransition(() => reenviar(datos))
  }

  if (estado.enviadoA) {
    return (
      <div className="w-full rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 sm:p-8 shadow-2xl">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-white/10" aria-hidden="true">
          <svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l9 6 9-6M5 19h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2z" />
          </svg>
        </div>
        <h2 className="text-2xl font-extrabold text-white text-center">Revisá tu mail</h2>
        <p className="text-zinc-300 text-sm leading-relaxed mt-3 text-center">
          Te mandamos un mail a <span className="text-white font-semibold break-all">{estado.enviadoA}</span>. Tocá el link
          para confirmar tu cuenta y seguir con tu local.
        </p>
        <p className="text-zinc-500 text-xs leading-relaxed mt-3 text-center">
          Si no lo ves en unos minutos, mirá en spam o en promociones.
        </p>

        <form onSubmit={mandarDeNuevo} className="mt-6 flex flex-col gap-3">
          <input type="hidden" name="email" value={estado.enviadoA} />
          {reenvio.error && <Aviso>{reenvio.error}</Aviso>}
          {reenvio.enviadoA && !reenvio.error && (
            <p role="status" className="text-sm text-zinc-200 text-center">Listo: te lo mandamos de nuevo.</p>
          )}
          <button
            type="submit"
            disabled={reenviando}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-3 text-sm font-semibold text-white transition-colors disabled:opacity-50"
          >
            {reenviando && <Spinner className="h-4 w-4 text-white" />}
            No me llegó: mandámelo de nuevo
          </button>
          <button type="button" onClick={otraVez} className="text-sm font-semibold text-zinc-400 hover:text-white transition-colors py-1">
            Me equivoqué de mail
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="w-full rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 sm:p-8 shadow-2xl">
      <h2 className="text-2xl font-extrabold text-white">Creá tu cuenta</h2>
      <p className="mt-1.5 text-sm text-zinc-400">Con ella entrás a tu panel.</p>

      <form onSubmit={enviar} className="mt-6 flex flex-col gap-4">
        {plan && <input type="hidden" name="plan" value={plan} />}
        {rubro && <input type="hidden" name="rubro" value={rubro} />}
        {/* El campo trampa: no se ve ni se puede tocar con el teclado. Una persona lo deja vacío. */}
        <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
          <label htmlFor="alta-sitio">No completes este campo</label>
          <input id="alta-sitio" name="sitio" type="text" tabIndex={-1} autoComplete="off" />
        </div>

        {estado.error && (
          <Aviso>
            {estado.error}
            {estado.yaTieneCuenta && (
              <>
                {' '}
                <Link href="/login?next=/empezar/local" className="font-bold text-white underline underline-offset-2">
                  Entrá con tu cuenta
                </Link>{' '}
                y seguí con tu local.
              </>
            )}
          </Aviso>
        )}

        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-4">
          <div>
            <label htmlFor="alta-nombre" className={ETIQUETA}>Nombre</label>
            <input id="alta-nombre" name="nombre" type="text" required minLength={2} maxLength={60} autoComplete="given-name"
              value={valores.nombre} onChange={cambiar('nombre')} className={CAMPO} placeholder="Juan" />
          </div>
          <div>
            <label htmlFor="alta-apellido" className={ETIQUETA}>Apellido</label>
            <input id="alta-apellido" name="apellido" type="text" required minLength={2} maxLength={60} autoComplete="family-name"
              value={valores.apellido} onChange={cambiar('apellido')} className={CAMPO} placeholder="Pérez" />
          </div>
        </div>

        <div>
          <label htmlFor="alta-email" className={ETIQUETA}>Mail</label>
          <input id="alta-email" name="email" type="email" required maxLength={200} autoComplete="email" inputMode="email"
            value={valores.email} onChange={cambiar('email')} className={CAMPO} placeholder="juan@ejemplo.com" />
        </div>

        <div>
          <label htmlFor="alta-password" className={ETIQUETA}>Contraseña</label>
          <div className="relative">
            <input id="alta-password" name="password" type={verClave ? 'text' : 'password'} required minLength={8} maxLength={200}
              autoComplete="new-password" value={valores.password} onChange={cambiar('password')}
              className={`${CAMPO} pr-20`} placeholder="Al menos 8 caracteres" aria-describedby="alta-password-ayuda" />
            <button type="button" onClick={() => setVerClave((v) => !v)}
              className="absolute inset-y-0 right-0 px-4 text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
              aria-pressed={verClave} aria-label={verClave ? 'Ocultar la contraseña' : 'Mostrar la contraseña'}>
              {verClave ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
          <p id="alta-password-ayuda" className="mt-1.5 text-xs text-zinc-500">Al menos 8 caracteres.</p>
        </div>

        <button type="submit" disabled={creando}
          className="mt-1 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-3.5 text-base font-bold text-zinc-950 transition-colors disabled:opacity-60">
          {creando && <Spinner className="h-4 w-4 text-zinc-950" />}
          {creando ? 'Creando tu cuenta…' : 'Crear mi cuenta'}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-zinc-400">
        ¿Ya tenés cuenta?{' '}
        <Link href="/login?next=/empezar/local" className="font-bold text-white hover:text-zinc-300 transition-colors">
          Entrá
        </Link>
      </p>
      <p className="mt-5 pt-5 border-t border-zinc-800 text-center text-xs text-zinc-500 leading-relaxed">
        Al crear tu cuenta aceptás los{' '}
        <Link href="/terminos" className="text-zinc-300 hover:text-white underline underline-offset-2">términos y condiciones</Link>
        {' '}y la{' '}
        <Link href="/privacidad" className="text-zinc-300 hover:text-white underline underline-offset-2">política de privacidad</Link>.
      </p>
    </div>
  )
}
