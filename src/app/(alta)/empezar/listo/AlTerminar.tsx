'use client'

/**
 * Al final del alta (26/12/2026): borra el borrador que guardó /empezar en este
 * navegador (el local ya existe), y ofrece cerrar la sesión por si el alta se hizo
 * en el celu de otra persona (por ejemplo, alguien del equipo al lado del dueño):
 * así ese celu no queda entrando al panel del local.
 */

import { useEffect } from 'react'
import { logoutAction } from '@/app/actions/auth'
import { borrarBorradorDelNavegador } from '../campos'

export function AlTerminar({ slug }: { slug: string }) {
  useEffect(() => borrarBorradorDelNavegador(), [])

  return (
    <form action={logoutAction} className="mt-10 pt-6 border-t border-white/5 text-sm text-zinc-400 leading-relaxed">
      {/* Al salir, a la página del local: se ve como la ven sus clientes. */}
      <input type="hidden" name="local" value={slug} />
      ¿La creaste desde el celu de otra persona?{' '}
      <button type="submit" className="font-semibold text-white underline underline-offset-2 hover:text-zinc-300">
        Cerrá la sesión en este celu
      </button>
      . Después entrás a tu panel desde el tuyo, con tu mail y tu contraseña.
    </form>
  )
}
