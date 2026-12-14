'use client'

import { useState } from 'react'

/** Copia el link de la página del local. Si el navegador no deja, lo dice. */
export function CopiarLink({ link }: { link: string }) {
  const [estado, setEstado] = useState<'listo' | 'copiado' | 'no'>('listo')

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link)
      setEstado('copiado')
    } catch {
      setEstado('no')
    }
    setTimeout(() => setEstado('listo'), 2500)
  }

  return (
    <button
      type="button"
      onClick={copiar}
      className="inline-flex items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 px-5 py-3 text-sm font-bold text-zinc-950 transition-colors"
    >
      <span aria-live="polite">
        {estado === 'copiado' ? '¡Copiado!' : estado === 'no' ? 'Copialo a mano' : 'Copiar el link'}
      </span>
    </button>
  )
}
