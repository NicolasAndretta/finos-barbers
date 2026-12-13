/**
 * /<local>/mi-turno/<token> — el link propio de un turno (Fase 7b).
 *
 * Sin cuenta: el token es la llave. Muestra el turno y, según cómo esté:
 *  - si falta la seña, cómo pagarla: Mercado Pago (un cobro nuevo), o el alias
 *    para transferir y el WhatsApp del local para el comprobante;
 *  - cancelarlo, si falta más que el plazo que regía al reservar;
 *  - si ya pasó el plazo, el WhatsApp del local;
 *  - si se canceló, qué pasa con la seña;
 *  - si el local marcó que vino, la reseña (hasta 14 días después);
 *  - desde el mail de recordatorio (0027): "¿Venís?" con "Sí, voy" (?voy=1),
 *    o la pregunta de cancelar ya abierta (?cancelar=1).
 *
 * No se indexa, y el navegador no le pasa esta dirección a ningún otro sitio
 * (referrer): el token no sale de acá.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLocal } from '@/lib/local'
import { whatsappLink } from '@/lib/local-datos'
import { formatPrecio } from '@/lib/format'
import { plazoEnPalabras } from '@/lib/turnos-datos'
import { modoDeCobro } from '@/lib/cobros'
import { linkDelTurno, turnoPorLink, type TurnoPorLink } from '@/lib/turnos-servidor'
import { CancelarTurno, ConfirmarQueVoy, PagarSena, ResenaDelTurno } from './Acciones'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Tu turno',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

type Props = {
  params: Promise<{ local: string; token: string }>
  /** Desde los botones del mail de recordatorio (0027): ?voy=1 o ?cancelar=1. */
  searchParams: Promise<{ voy?: string; cancelar?: string }>
}

const ESTADO: Record<TurnoPorLink['estado'], { texto: string; cls: string }> = {
  confirmado: { texto: 'Confirmado', cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  pendiente: { texto: 'Falta la seña', cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  cancelado: { texto: 'Cancelado', cls: 'bg-red-500/10 text-red-400 border-red-500/20' },
}

/** Qué pasa con la seña, en palabras para el cliente. */
function textoDeLaSena(t: TurnoPorLink): string | null {
  if (!t.sena_monto || t.sena_monto <= 0) return null
  const monto = formatPrecio(t.sena_monto)
  switch (t.sena_estado) {
    case 'pendiente':
      return t.estado === 'cancelado' ? null : `Seña de ${monto}: todavía no la recibimos.`
    case 'pagada':
      return t.estado === 'cancelado'
        ? `La seña de ${monto} no se devuelve: el turno se canceló cuando ya había pasado el plazo.`
        : `Seña de ${monto}: pagada.`
    case 'a_devolver':
      return t.sena_por_mercadopago
        ? `La seña de ${monto} se está devolviendo por Mercado Pago, al mismo medio con el que pagaste. Puede tardar unos días.`
        : `La seña de ${monto} te la devuelve el local, porque la pagaste por transferencia o en efectivo. Escribile para coordinarlo.`
    case 'devuelta':
      return `La seña de ${monto} ya se devolvió.`
    default:
      return null
  }
}

export default async function MiTurnoPage({ params, searchParams }: Props) {
  const { local: slug, token } = await params
  const { voy, cancelar } = await searchParams
  const local = await getLocal(slug)
  if (!local) notFound()
  const turno = await turnoPorLink(token)

  if (!turno || turno.local_id !== local.id) {
    return (
      <div className="max-w-md mx-auto text-center flex flex-col gap-3 py-10">
        <h1 className="text-2xl font-bold text-white">No encontramos ese turno</h1>
        <p className="text-zinc-400 text-sm">Revisá que el link esté completo: lo tenés en el mail de la reserva.</p>
        {local.whatsapp && (
          <a href={whatsappLink(local)} target="_blank" rel="noopener noreferrer" className="text-sm text-zinc-300 hover:text-white underline underline-offset-4">
            Escribile al local por WhatsApp
          </a>
        )}
      </div>
    )
  }

  const [a, m, d] = turno.fecha.split('-')
  const fecha = `${d}/${m}/${a}`
  const estado = ESTADO[turno.estado]
  const sena = textoDeLaSena(turno)
  const activo = turno.estado !== 'cancelado'
  const mensajeAlLocal = `¡Hola! Tengo un turno el ${fecha} a las ${turno.hora} (${turno.servicio}) a nombre de ${turno.cliente}.`

  // La seña que falta: cómo pagarla, con el método que eligió al reservar.
  const faltaLaSena = turno.estado === 'pendiente' && turno.sena_estado === 'pendiente' && (turno.sena_monto ?? 0) > 0 && !turno.ya_paso
  const modo = faltaLaSena ? await modoDeCobro(local) : null
  const montoSena = formatPrecio(turno.sena_monto ?? 0)

  return (
    <div className="max-w-xl mx-auto flex flex-col gap-6">
      <div>
        <p className="text-sm text-zinc-500">Tu turno en</p>
        <h1 className="text-3xl font-extrabold text-white tracking-tight break-words">{local.nombre}</h1>
      </div>

      <section className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-white break-words">{turno.servicio}</h2>
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${estado.cls}`}>{estado.texto}</span>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <div><dt className="inline text-zinc-500">Día: </dt><dd className="inline text-zinc-200">{fecha}</dd></div>
          <div><dt className="inline text-zinc-500">Hora: </dt><dd className="inline text-zinc-200">{turno.hora}</dd></div>
          <div className="min-w-0"><dt className="inline text-zinc-500">Con: </dt><dd className="inline text-zinc-200 break-words">{turno.profesional}</dd></div>
          <div><dt className="inline text-zinc-500">Precio: </dt><dd className="inline text-zinc-200">{formatPrecio(turno.precio)}</dd></div>
          <div className="sm:col-span-2 min-w-0"><dt className="inline text-zinc-500">A nombre de: </dt><dd className="inline text-zinc-200 break-words">{turno.cliente}</dd></div>
        </dl>
        {sena && <p className="text-sm text-zinc-300 border-t border-zinc-800 pt-4">{sena}</p>}
        {turno.estado === 'cancelado' && turno.cancelado_por === 'local' && (
          <p className="text-sm text-zinc-400">Lo canceló el local.</p>
        )}
        {activo && !turno.ya_paso && turno.va && (
          <p className="text-sm font-semibold text-emerald-400 border-t border-zinc-800 pt-4">✓ Confirmaste que venís. ¡Te esperamos!</p>
        )}
      </section>

      {activo && !turno.ya_paso && !turno.va && voy !== undefined && (
        <ConfirmarQueVoy slug={local.slug} token={token} />
      )}

      {faltaLaSena && (
        <section aria-label="La seña" className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="text-base font-bold text-white">Falta la seña para confirmarlo</h2>
          {modo === 'muestra' ? (
            <>
              <p className="self-start rounded-full bg-amber-500/10 border border-amber-500/30 px-3 py-1 text-xs font-semibold text-amber-300">Es una muestra: no se cobra nada</p>
              <p className="text-sm text-zinc-400">
                En tu local, acá el cliente paga la seña de <span className="text-amber-400 font-bold">{montoSena}</span> con Mercado Pago y la plata te cae directo en tu cuenta.
              </p>
            </>
          ) : turno.metodo_pago === 'mercadopago' && modo === 'online' ? (
            <>
              <p className="text-sm text-zinc-400">La seña es de <span className="text-amber-400 font-bold">{montoSena}</span>. Cuando Mercado Pago la aprueba, el turno queda confirmado solo.</p>
              <PagarSena slug={local.slug} token={token} link={linkDelTurno(local.slug, token)} monto={montoSena} />
              {local.aliasPago && (
                <p className="text-xs text-zinc-500">
                  ¿Preferís transferir? Alias <span className="font-mono text-zinc-300 break-all">{local.aliasPago}</span>, y le mandás el comprobante al local.
                </p>
              )}
            </>
          ) : (
            <>
              {turno.metodo_pago === 'mercadopago' && (
                <p className="text-sm text-zinc-400">Este local no está cobrando con Mercado Pago ahora: la seña va por transferencia.</p>
              )}
              {local.aliasPago ? (
                <>
                  <p className="text-sm text-zinc-400">Transferí la seña de <span className="text-amber-400 font-bold">{montoSena}</span> al alias:</p>
                  <p className="self-start max-w-full break-all bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-2 text-white font-mono text-sm">{local.aliasPago}</p>
                  <p className="text-xs text-zinc-500">Mandale el comprobante al local por WhatsApp: cuando la recibe, el turno queda confirmado.</p>
                </>
              ) : (
                <p className="text-sm text-zinc-400">El local te pasa los datos para transferir la seña de <span className="text-amber-400 font-bold">{montoSena}</span>.</p>
              )}
              {local.whatsapp && (
                <a href={whatsappLink(local, `${mensajeAlLocal} Te mando el comprobante de la seña.`)} target="_blank" rel="noopener noreferrer"
                  className="self-start bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold px-5 py-2.5 rounded-lg">
                  Mandar el comprobante por WhatsApp
                </a>
              )}
            </>
          )}
        </section>
      )}

      {activo && !turno.ya_paso && (
        turno.en_plazo ? (
          <CancelarTurno
            slug={local.slug}
            token={token}
            plazo={plazoEnPalabras(turno.cancelacion_horas)}
            conSena={turno.sena_estado === 'pagada' && Boolean(turno.sena_monto)}
            whatsappDelLocal={local.whatsapp ? whatsappLink(local, mensajeAlLocal) : ''}
            abierto={cancelar !== undefined}
          />
        ) : (
          <div className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-3">
            <p className="text-sm text-zinc-300">
              Este turno se podía cancelar desde acá hasta {plazoEnPalabras(turno.cancelacion_horas)}. Si no podés venir,
              avisale al local.
            </p>
            {local.whatsapp && (
              <a href={whatsappLink(local, `${mensajeAlLocal} No voy a poder ir.`)} target="_blank" rel="noopener noreferrer"
                className="self-start bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold px-5 py-2.5 rounded-lg">
                Escribirle por WhatsApp
              </a>
            )}
          </div>
        )
      )}

      {turno.resenado ? (
        <p className="text-sm text-emerald-400">Ya dejaste tu reseña de este turno. ¡Gracias!</p>
      ) : turno.puede_resenar ? (
        <ResenaDelTurno slug={local.slug} token={token} />
      ) : activo && turno.ya_paso && !turno.vino && !turno.no_vino && local.plan.resenas ? (
        <p className="text-sm text-zinc-500">Cuando el local marque que viniste, vas a poder dejar tu reseña acá.</p>
      ) : null}

      {activo && !turno.ya_paso && (
        <p className="text-xs text-zinc-500">Guardá este link: es tuyo y sirve para ver y cancelar el turno, sin cuenta.</p>
      )}
    </div>
  )
}
