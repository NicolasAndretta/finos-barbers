/**
 * src/app/[local]/layout.tsx
 *
 * La puerta de cada local: todo lo que vive en /<local>/... pasa por acá.
 *
 *  1. Busca el local de la dirección en la base (`getLocal`).
 *  2. Si no existe → página "no existe" (404).
 *  3. Si está suspendido o archivado → un aviso, salvo para quien lo
 *     administra o edita (dueño, equipo), que lo sigue viendo para arreglarlo.
 *  4. Si está bien → lo pone a disposición de los componentes del navegador
 *     (`LocalProvider`) y muestra la página.
 *  5. Si es una muestra (Fase 6): el cartel de "Muestra" en la web pública, y
 *     que Google no la indexe. Solo un local activo aparece en Google.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLocal, getPermisos } from '@/lib/local'
import { localVisible, whatsappLink, type LocalPublico } from '@/lib/local-datos'
import { LocalProvider } from '@/components/local/LocalProvider'
import { PwaInstallPrompt } from '@/components/ui/PwaInstallPrompt'
import { CartelMuestra } from '@/components/local/CartelMuestra'
import { PRODUCTO } from '@/lib/producto'
import { cssDelAcento } from '@/lib/acentos'
import { metadataDelLocal } from '@/lib/local-metadata'

type Props = { children: React.ReactNode; params: Promise<{ local: string }> }

export async function generateMetadata({ params }: { params: Promise<{ local: string }> }): Promise<Metadata> {
  const local = await getLocal((await params).local)
  if (!local) return { title: PRODUCTO.nombre }
  return {
    // Título, descripción, canonical y la tarjeta para compartir (con la imagen de
    // ./opengraph-image.tsx). Las páginas de adentro que se comparten arman la suya.
    ...metadataDelLocal(local),
    appleWebApp: { capable: true, title: local.nombre, statusBarStyle: 'black-translucent' },
    // La app instalable de ESTE local (app/[local]/manifest.webmanifest).
    manifest: `/${local.slug}/manifest.webmanifest`,
    // Las muestras (y lo suspendido o archivado) no van a Google.
    ...(local.estado === 'activo' ? {} : { robots: { index: false, follow: false } }),
  }
}

export default async function LocalLayout({ children, params }: Props) {
  const local = await getLocal((await params).local)
  if (!local) notFound()

  if (!localVisible(local)) {
    const permisos = await getPermisos(local.id)
    if (!permisos.editaCatalogo) return <LocalNoDisponible local={local} whatsapp={local.whatsapp ? whatsappLink(local) : ''} />
  }

  // Su color de acento (0017): redefine las 11 variables de la escala de
  // acentos. Va en un <style> dentro de este layout (no "hoisted"): al salir del
  // local, se va con él. El texto sale de la paleta curada, no de lo que se cargó.
  const acento = cssDelAcento(local.acento)

  return (
    <LocalProvider local={local}>
      {acento && <style dangerouslySetInnerHTML={{ __html: acento }} />}
      <CartelMuestra />
      {children}
      <PwaInstallPrompt />
    </LocalProvider>
  )
}

// Sin link "Volver al inicio": "/" es la página del producto, que no tiene nada que ver con este
// local. Si tiene WhatsApp, a su WhatsApp.
//
// Un local pausado (suspendido, 0028: no pagó a tiempo, o lo está revisando el equipo) se ve así:
// el mismo aviso en los dos casos, sin contar por qué. No se borró nada: apenas vuelve a activo,
// la página vuelve tal cual estaba.
function LocalNoDisponible({ local, whatsapp }: { local: LocalPublico; whatsapp: string }) {
  const archivado = local.estado === 'archivado'
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <h1 className="text-2xl sm:text-3xl font-bold text-white">{local.nombre}</h1>
      <p className="text-zinc-300 max-w-sm leading-relaxed">
        {archivado ? 'Esta página ya no está disponible.' : 'Por el momento no está tomando turnos desde acá.'}
      </p>
      {whatsapp && (
        <>
          {!archivado && <p className="text-zinc-400 text-sm max-w-sm leading-relaxed">Para pedir un turno o hacer una consulta, escribile por WhatsApp.</p>}
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center justify-center rounded-xl bg-white hover:bg-zinc-200 px-6 py-3 text-sm font-bold text-zinc-950 transition-colors"
          >
            Escribir por WhatsApp
          </a>
        </>
      )}
      {!archivado && local.direccion && (
        <p className="text-xs text-zinc-500 mt-2">{[local.direccion, local.ciudad].filter(Boolean).join(', ')}</p>
      )}
    </main>
  )
}
