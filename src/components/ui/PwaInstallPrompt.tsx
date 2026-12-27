'use client'

/**
 * Ofrece instalar la app del local de la página (su nombre, sus iniciales).
 *
 * Cuándo sale (26/12/2026): en el recorrido como cliente, el cartel saltaba en la
 * primera visita, a los 2,5 segundos, y en el celu tapaba los botones de la
 * reserva. Ahora:
 *   - nunca en la primera visita: recién desde la segunda (otra vez que se abre
 *     la página, no otra pantalla de la misma visita), o después de reservar;
 *   - nunca en la reserva ni en las páginas del turno (reservar, checkout, la
 *     vuelta del pago y el link del turno), ni siquiera en la pantalla de "listo";
 *   - si toca "Ahora no", no vuelve a salir en 30 días.
 * Todo se guarda en el navegador, por local. Nada va a la base.
 */

import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useLocal } from '@/components/local/LocalProvider'
import { iniciales } from '@/lib/icono'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Las páginas del local donde el cartel no sale nunca: /<local>/reservar, /<local>/mi-turno/... */
const SIN_CARTEL = ['reservar', 'checkout', 'reserva-lista', 'mi-turno']
const DIAS_SIN_INSISTIR = 30

const claves = (slug: string) => ({
  visitas: `retoque-visitas:${slug}`,
  contada: `retoque-visita-contada:${slug}`,
  reservo: `retoque-reservo:${slug}`,
  descartado: `retoque-pwa-descartado:${slug}`,
})

/**
 * Lo llama la pantalla de "listo" de la reserva: desde ese momento el cartel se puede
 * ofrecer (fuera de la reserva), aunque sea la primera visita.
 */
export function anotarReservaHecha(slug: string) {
  try {
    localStorage.setItem(claves(slug).reservo, '1')
  } catch {
    // Sin almacenamiento (navegación privada en algunos celus): el cartel espera a otra visita.
  }
}

function enLaReserva(pathname: string, slug: string): boolean {
  const [primera, segunda] = pathname.split('/').filter(Boolean)
  return primera === slug && SIN_CARTEL.includes(segunda ?? '')
}

/** ¿Ya se lo puede ofrecer? Segunda visita o más, o ya reservó; y no dijo "Ahora no" hace poco. */
function sePuedeOfrecer(slug: string): boolean {
  try {
    const k = claves(slug)
    const descartado = Number(localStorage.getItem(k.descartado) || 0)
    if (descartado && Date.now() - descartado < DIAS_SIN_INSISTIR * 24 * 60 * 60 * 1000) return false
    if (localStorage.getItem(k.reservo) === '1') return true
    return (Number(localStorage.getItem(k.visitas)) || 0) >= 2
  } catch {
    return false
  }
}

export function PwaInstallPrompt() {
  const local = useLocal()
  const pathname = usePathname() ?? ''
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [listo, setListo] = useState(false)
  const [cerrado, setCerrado] = useState(false)

  // Una visita = una sesión del navegador: se cuenta una sola vez, al abrir la página.
  useEffect(() => {
    try {
      const k = claves(local.slug)
      if (!sessionStorage.getItem(k.contada)) {
        sessionStorage.setItem(k.contada, '1')
        localStorage.setItem(k.visitas, String((Number(localStorage.getItem(k.visitas)) || 0) + 1))
      }
    } catch {
      // Sin almacenamiento: no se cuenta, y el cartel no sale.
    }
  }, [local.slug])

  useEffect(() => {
    // Ya instalada como app: nada que ofrecer.
    if (window.matchMedia('(display-mode: standalone)').matches) return

    let reloj: ReturnType<typeof setTimeout> | undefined
    const handler = (e: Event) => {
      // El navegador lo ofrecería solo: se guarda para ofrecerlo cuando corresponde.
      e.preventDefault()
      setPrompt(e as BeforeInstallPromptEvent)
      // Que no aparezca al instante de cargar.
      reloj = setTimeout(() => setListo(true), 2500)
    }

    window.addEventListener('beforeinstallprompt', handler)
    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      if (reloj) clearTimeout(reloj)
    }
  }, [])

  // Registrar el service worker
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // El SW falla silenciosamente si no está en HTTPS (dev local)
      })
    }
  }, [])

  const handleInstall = async () => {
    if (!prompt) return
    await prompt.prompt()
    const { outcome } = await prompt.userChoice
    if (outcome === 'accepted') setCerrado(true)
    setPrompt(null)
  }

  const handleDismiss = () => {
    try {
      localStorage.setItem(claves(local.slug).descartado, String(Date.now()))
    } catch {
      // Sin almacenamiento: se cierra igual, hasta la próxima visita.
    }
    setCerrado(true)
  }

  // `prompt` solo existe en el navegador (llega con el evento): el servidor y el primer dibujo
  // dan siempre null, así que leer el almacenamiento acá no desacomoda la hidratación.
  if (!prompt || !listo || cerrado || enLaReserva(pathname, local.slug) || !sePuedeOfrecer(local.slug)) return null

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-80 z-50 animate-[slide-up_0.35s_cubic-bezier(0.16,1,0.3,1)]">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Franja superior con el color de marca */}
        <div className="h-1 bg-gradient-to-r from-amber-500 to-amber-400" />

        <div className="p-4">
          <div className="flex items-start gap-3">
            {/* Ícono */}
            <div className="w-12 h-12 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
              <span className="text-amber-400 font-black text-lg leading-none tracking-tighter">{iniciales(local.nombre)}</span>
            </div>

            {/* Texto */}
            <div className="flex-1 min-w-0">
              <p className="text-white font-semibold text-sm leading-tight">
                Instalar {local.nombre}
              </p>
              <p className="text-zinc-400 text-xs mt-0.5 leading-snug">
                Añadí la app a tu pantalla de inicio para acceder más rápido.
              </p>
            </div>

            {/* Cerrar */}
            <button
              onClick={handleDismiss}
              className="text-zinc-400 hover:text-white transition-colors p-0.5 shrink-0 cursor-pointer"
              aria-label="Cerrar"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Botones */}
          <div className="flex gap-2 mt-3">
            <button
              onClick={handleDismiss}
              className="flex-1 text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 text-xs font-medium px-3 py-2 rounded-lg transition-colors cursor-pointer"
            >
              Ahora no
            </button>
            <button
              onClick={handleInstall}
              className="flex-1 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs px-3 py-2 rounded-lg transition-colors cursor-pointer"
            >
              Instalar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
