/**
 * El aviso del cobro en el panel del local (14/12/2026): cuánto le queda de
 * prueba, cuándo vence, si está pausado y cómo pagar.
 *
 * Lo decidido el 13/12: aviso a los 25 días; si a los 35 no pagó, la página se
 * pausa sin borrar nada y vuelve apenas paga. Se paga por transferencia o con un
 * link de Mercado Pago: el botón abre el WhatsApp del producto con el mensaje
 * armado, y ahí se le pasan los datos.
 *
 * Dos lugares: el layout del panel muestra lo urgente (por vencer, vencido,
 * pausado), y el inicio del panel, la línea de la prueba gratis. Lo lee la base
 * (cobro_del_local, 0028) una vez por pedido. Si no responde, no se muestra nada.
 */

import { cache } from 'react'
import { createClient } from '@/lib/supabase'
import { cobroDe, fechaLarga, sumarDias, DIAS_DE_GRACIA, type Cobro } from '@/lib/cobro'
import { formatPrecio } from '@/lib/format'
import { PRODUCTO, whatsappProducto } from '@/lib/producto'
import type { LocalPublico } from '@/lib/local-datos'

type FilaCobro = {
  estado: string; origen: string; plan: string; plan_nombre: string; precio_ars: number
  gratis_hasta: string | null; pagado_hasta: string | null; pausa_motivo: string | null; hoy: string
}

const leerCobro = cache(async (localId: string): Promise<{ fila: FilaCobro; cobro: Cobro } | null> => {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('cobro_del_local', { p_local: localId })
    const fila = (data as FilaCobro[] | null)?.[0]
    if (error || !fila) return null
    const cobro = cobroDe({ estado: fila.estado, gratisHasta: fila.gratis_hasta, pagadoHasta: fila.pagado_hasta, pausaMotivo: fila.pausa_motivo, hoy: fila.hoy })
    return { fila, cobro }
  } catch {
    return null
  }
})

const URGENTES: Cobro['etapa'][] = ['avisar', 'vencido', 'pausar', 'pausado', 'en-revision']

export async function AvisoDeCobro({ local, que }: { local: LocalPublico; que: 'urgente' | 'prueba' }) {
  const datos = await leerCobro(local.id)
  if (!datos) return null
  const { fila, cobro } = datos

  if (que === 'prueba') {
    if (cobro.etapa !== 'prueba' || !cobro.vence || cobro.dias === null) return null
    return (
      <p className="text-sm text-zinc-400 -mt-4 leading-relaxed">
        <span className="text-zinc-200 font-semibold">Prueba gratis:</span>{' '}
        {cobro.dias === 1 ? 'te queda 1 día' : `te quedan ${cobro.dias} días`} (hasta el {fechaLarga(cobro.vence, fila.hoy)}).
        Después, el plan {fila.plan_nombre}{PRODUCTO.mostrarPrecios ? `: ${formatPrecio(fila.precio_ars)} por mes` : ''}.
      </p>
    )
  }

  if (!URGENTES.includes(cobro.etapa)) return null

  const plan = `el plan ${fila.plan_nombre}${PRODUCTO.mostrarPrecios ? ` (${formatPrecio(fila.precio_ars)} por mes)` : ''}`
  // "Tu prueba gratis termina" o "Tu plan vence", según si ya pagó alguna vez.
  const [sujeto, futuro, pasado] = cobro.pago ? ['Tu plan', 'vence', 'venció'] : ['Tu prueba gratis', 'termina', 'terminó']
  const comoPagar = 'Se paga por transferencia o con un link de Mercado Pago: escribinos y te pasamos los datos.'
  const mensaje = cobro.etapa === 'en-revision'
    ? `Hola! Mi página de ${PRODUCTO.nombre} (${local.nombre}, /${local.slug}) está pausada. ¿Qué tengo que hacer?`
    : `Hola! Quiero pagar el plan ${fila.plan_nombre} de ${local.nombre} (/${local.slug}).`
  const whatsapp = whatsappProducto(mensaje)

  let titulo: string
  let texto: string
  let tono: 'aviso' | 'peligro' = 'aviso'
  const vence = cobro.vence ? fechaLarga(cobro.vence, fila.hoy) : ''
  switch (cobro.etapa) {
    case 'avisar':
      titulo = cobro.dias === 0 ? `${sujeto} ${futuro} hoy` : `${sujeto} ${futuro} el ${vence}`
      texto = `Para seguir, pagá ${plan}. ${comoPagar}`
      break
    case 'vencido':
      titulo = `${sujeto} ${pasado} el ${vence}`
      texto = `Pagá ${plan} antes del ${fechaLarga(sumarDias(cobro.vence!, DIAS_DE_GRACIA), fila.hoy)} para que tu página no se pause. ${comoPagar}`
      break
    case 'pausar':
      titulo = `${sujeto} ${pasado} el ${vence}`
      texto = `Tu página se puede pausar en cualquier momento: pagá ${plan} para que siga tomando turnos. Si se pausa, no se borra nada y vuelve apenas pagás. ${comoPagar}`
      tono = 'peligro'
      break
    case 'pausado':
      titulo = 'Tu página está pausada'
      texto = `No registramos el pago de ${plan}. Tus clientes ven un aviso y no pueden reservar, pero no se borró nada: turnos, clientes y caja siguen acá. Apenas pagás, vuelve. ${comoPagar}`
      tono = 'peligro'
      break
    default:
      titulo = 'Tu página está pausada mientras la revisamos'
      texto = 'Tus clientes ven un aviso y no pueden reservar, pero no se borró nada. Escribinos y lo resolvemos.'
      tono = 'peligro'
  }

  const caja = tono === 'peligro' ? 'border-red-500/30 bg-red-500/5' : 'border-amber-500/30 bg-amber-500/5'
  return (
    <div role="status" className={`rounded-2xl border ${caja} p-5 flex flex-col md:flex-row md:items-center gap-4`}>
      <div className="flex-1">
        <p className="text-base font-bold text-white">{titulo}</p>
        <p className="text-sm text-zinc-300 leading-relaxed mt-1">{texto}</p>
      </div>
      {whatsapp && (
        <a
          href={whatsapp} target="_blank" rel="noopener noreferrer"
          className="shrink-0 inline-flex items-center justify-center rounded-xl bg-white hover:bg-zinc-200 px-5 py-3 text-sm font-bold text-zinc-950 transition-colors"
        >
          {cobro.etapa === 'en-revision' ? 'Escribinos' : 'Pagar por WhatsApp'}
        </a>
      )}
    </div>
  )
}
