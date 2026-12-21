/**
 * src/lib/resend.ts
 *
 * Cliente de Resend y funciones de envío de correo: los de los turnos (al
 * cliente), el recordatorio 24 horas antes (0027, lo dispara el reloj de la
 * base: ver src/lib/recordatorios.ts) y los avisos al equipo: cuando entra un
 * pedido de baja o de arrepentimiento, cuando un local se da de alta solo (0028)
 * y el mail diario de cobros (0030, ver src/lib/mail-de-cobros.ts). Y al dueño,
 * cada turno que le reservan desde su página (20/12).
 *
 * Cada mail sale con el nombre del local del turno (Fase 6: hasta ahí decían
 * "Roble Barbería" para cualquier local), y solo si el local está ACTIVO: en
 * una muestra las reservas son de prueba y no se le escribe a nadie.
 *
 * Este módulo es exclusivamente de servidor (Node.js runtime).
 * NUNCA importarlo en Client Components ("use client") porque expone la API key.
 *
 * Convenciones de retorno:
 *  Las funciones retornan un discriminated union { ok: true, id } | { ok: false, error }
 *  para que el llamador pueda manejar errores sin excepciones no capturadas.
 */

import { Resend } from 'resend'
import type { LocalPublico } from '@/lib/local-datos'
import { conMayuscula } from '@/lib/rubros'
import { PRODUCTO } from '@/lib/producto'

// ─── Variables de entorno ────────────────────────────────────────────────────

const RESEND_API_KEY = process.env.RESEND_API_KEY

// Evitar inicializar con error a nivel de módulo para no romper el build estático
export const resend = new Resend(RESEND_API_KEY || 'dummy_key_for_build')

/**
 * Devuelve el motivo por el que no se puede enviar, o null si se puede.
 *
 * ⚠️ NO lanza. Estas funciones documentan que devuelven { ok, error }, y el
 * envío del mail ocurre SIEMPRE despues de haber tocado la base: si tirara,
 * se caeria una reserva ya confirmada por no poder avisar de ella.
 */
function motivoParaNoEnviar(datos: DatosTurno): string | null {
  if (datos.estadoLocal !== 'activo') return 'El local no está activo (es una muestra): no se mandan mails.'
  if (!process.env.RESEND_API_KEY) {
    return 'Falta la variable de entorno RESEND_API_KEY. Cargala en .env.local ' +
      'con el valor de https://resend.com/api-keys'
  }
  return null
}

// ─── Tipos ────────────────────────────────────────────────────────────────────

/**
 * La dirección del remitente; el nombre que se ve es el del local. Sale de la
 * variable EMAIL_FROM (turnos@retoque.com.ar), que se carga el día del dominio,
 * cuando está verificado en Resend (docs/DIA-DEL-DOMINIO.md). Si viene como
 * "Nombre <mail>", se queda con el mail.
 * ⚠️ Mientras no esté, se usa esta, de un dominio que no existe: Resend no
 * entrega nada (la reserva sigue andando, el mail no sale). Los recordatorios,
 * en cambio, ni se intentan sin EMAIL_FROM (ver motivoParaNoRecordar).
 */
const DIRECCION_POR_DEFECTO = 'turnos@roblebarberia.com.ar'

function direccionRemitente(): string {
  const valor = process.env.EMAIL_FROM?.trim()
  return valor ? valor.replace(/^.*<([^>]+)>.*$/, '$1').trim() : DIRECCION_POR_DEFECTO
}

/** Si el local no cargó su mail, la respuesta a un mail va a la casilla del producto. */
const RESPONDER_A = PRODUCTO.titular.mail.startsWith('[') ? undefined : PRODUCTO.titular.mail

/** "El Tano" <turnos@...>, sin los caracteres que romperían el encabezado del mail. */
function remitente(negocio: string): string {
  const nombre = negocio.replace(/["<>\r\n]/g, '').trim() || PRODUCTO.nombre
  return `${nombre} <${direccionRemitente()}>`
}

export interface DatosTurno {
  /** El nombre del local (va como remitente y en el encabezado). */
  negocio: string
  /** El estado del local: solo uno activo manda mails. */
  estadoLocal: string
  /** Cómo se llama quien atiende en este rubro ("Barbero", "Manicura"...). */
  profesional: string
  /** A dónde va la respuesta si el cliente contesta el mail: el mail del local. */
  responderA?: string
  /** Nombre completo del cliente */
  nombreCliente: string
  /** Email del cliente */
  emailCliente: string
  /** Nombre completo del barbero */
  nombreBarbero: string
  /** Nombre del servicio reservado */
  servicio: string
  /** Fecha del turno en formato legible, ej: "viernes 7 de junio de 2026" */
  fecha: string
  /** Hora del turno en formato legible, ej: "10:30" */
  hora: string
  /**
   * El link propio del turno, para verlo y cancelarlo sin cuenta. Solo existe
   * en el momento de reservar (en la base queda su huella, no el link): los
   * mails de después no lo pueden repetir.
   */
  link?: string
  /** Hasta cuántas horas antes del turno se puede cancelar (lo elige el local). */
  cancelacionHoras?: number
  /** Falta la seña: el turno está reservado, pero se confirma cuando se paga. */
  senaPendiente?: { monto: string; porTransferencia: boolean; alias?: string }
  /**
   * En una cancelación, qué pasa con la seña que estaba pagada:
   *   mercadopago → se devuelve por Mercado Pago;
   *   local       → la devuelve el local (se pagó por transferencia o efectivo);
   *   no          → no se devuelve (cancelado fuera de plazo).
   */
  devolucion?: 'mercadopago' | 'local' | 'no'
}

/** Lo que un mail necesita saber del local del turno. */
export function datosDelLocal(local: LocalPublico): Pick<DatosTurno, 'negocio' | 'estadoLocal' | 'profesional' | 'responderA'> {
  return { negocio: local.nombre, estadoLocal: local.estado, profesional: conMayuscula(local.palabras.profesional), responderA: local.email || undefined }
}

/** Resultado exitoso de un envío */
export interface EnvioExitoso {
  ok: true
  id: string
}

/** Resultado fallido de un envío */
export interface EnvioFallido {
  ok: false
  error: string
}

export type ResultadoEnvio = EnvioExitoso | EnvioFallido

// ─── Funciones de envío ───────────────────────────────────────────────────────

/**
 * Envía un correo de confirmación de turno al cliente.
 *
 * Llamar desde un Route Handler o Server Action después de insertar el turno
 * en la base de datos.
 *
 * @param datos - Datos del turno a confirmar
 * @returns ResultadoEnvio — union discriminada para manejo seguro de errores
 *
 * @example
 * const resultado = await sendConfirmacionTurno({
 *   nombreCliente: 'Juan Pérez',
 *   emailCliente: 'juan@example.com',
 *   nombreBarbero: 'Carlos López',
 *   servicio: 'Corte clásico',
 *   fecha: 'viernes 7 de junio de 2026',
 *   hora: '10:30',
 * })
 * if (!resultado.ok) console.error(resultado.error)
 */
export async function sendConfirmacionTurno(datos: DatosTurno): Promise<ResultadoEnvio> {
  const motivo = motivoParaNoEnviar(datos)
  if (motivo) return { ok: false, error: motivo }

  if (!datos.emailCliente) return { ok: false, error: 'El turno no tiene un mail al que avisar.' }

  // Si Resend no contesta (se cayó la red), tampoco tira: el turno ya está guardado.
  try {
    const { data, error } = await resend.emails.send({
      from: remitente(datos.negocio),
      to: datos.emailCliente,
      ...((datos.responderA || RESPONDER_A) && { replyTo: datos.responderA || RESPONDER_A }),
      subject: datos.senaPendiente
        ? `Turno reservado, falta la seña — ${datos.fecha} a las ${datos.hora}`
        : `✅ Turno confirmado — ${datos.fecha} a las ${datos.hora}`,
      html: buildConfirmacionHtml(datos),
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true, id: data!.id }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudo mandar el mail.' }
  }
}

/**
 * Envía un correo de cancelación de turno al cliente.
 *
 * @param datos - Datos del turno cancelado
 * @returns ResultadoEnvio — union discriminada para manejo seguro de errores
 */
export async function sendCancelacionTurno(datos: DatosTurno): Promise<ResultadoEnvio> {
  const motivo = motivoParaNoEnviar(datos)
  if (motivo) return { ok: false, error: motivo }

  if (!datos.emailCliente) return { ok: false, error: 'El turno no tiene un mail al que avisar.' }

  try {
    const { data, error } = await resend.emails.send({
      from: remitente(datos.negocio),
      to: datos.emailCliente,
      ...((datos.responderA || RESPONDER_A) && { replyTo: datos.responderA || RESPONDER_A }),
      subject: `❌ Turno cancelado — ${datos.fecha} a las ${datos.hora}`,
      html: buildCancelacionHtml(datos),
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true, id: data!.id }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudo mandar el mail.' }
  }
}

// ─── El recordatorio, 24 horas antes (0027) ──────────────────────────────────

/** Lo que lleva el mail de recordatorio de un turno. */
export interface DatosRecordatorio {
  /** El turno: sirve para saber cuáles salieron. */
  id: string
  /** El nombre del local (va como remitente y en el encabezado). */
  negocio: string
  /** Cómo se llama quien atiende en este rubro ("Barbero", "Manicura"...). */
  profesional: string
  nombreCliente: string
  emailCliente: string
  nombreBarbero: string
  servicio: string
  /** "hoy" o "mañana". */
  cuando: string
  /** "sábado 13/12/2026" */
  fecha: string
  /** "10:30" */
  hora: string
  /** El link del turno, con "Voy" ya elegido. */
  linkVoy: string
  /** El link del turno, con "No puedo ir" ya elegido. */
  linkNoPuedo: string
  /** Si todavía se puede cancelar desde el link. */
  enPlazo: boolean
  /** Hasta cuándo se puede cancelar desde el link ("2 horas antes"). */
  plazo: string
  /** El monto ya escrito ("$4.000"), si todavía falta la seña. */
  senaPendiente?: string
  /** El mail del local: si el cliente contesta, le llega a él. */
  responderA?: string
}

/**
 * Por qué no se pueden mandar los recordatorios, o null si se puede. A
 * diferencia de los otros mails, sin EMAIL_FROM ni se intentan: hasta que
 * el dominio esté verificado en Resend no llegaría ninguno, y cada intento
 * gasta uno de los tres que tiene cada turno.
 */
export function motivoParaNoRecordar(): string | null {
  if (!process.env.RESEND_API_KEY) return 'Falta RESEND_API_KEY.'
  if (!process.env.EMAIL_FROM?.trim()) return 'Falta EMAIL_FROM (el mail de un dominio verificado en Resend).'
  return null
}

export type ResultadoRecordatorios = { salieron: string[]; fallaron: { id: string; error: string }[] }

/**
 * Manda los recordatorios en un solo pedido a Resend (hasta 100, el tope de
 * Resend y el de tomar_recordatorios). Si Resend rechaza uno (un mail mal
 * escrito), los demás salen igual: "permissive". Devuelve qué turnos salieron
 * y cuáles no. No tira.
 */
export async function sendRecordatorios(lista: DatosRecordatorio[]): Promise<ResultadoRecordatorios> {
  if (lista.length === 0) return { salieron: [], fallaron: [] }
  const todosMal = (error: string): ResultadoRecordatorios => ({ salieron: [], fallaron: lista.map((d) => ({ id: d.id, error })) })
  const motivo = motivoParaNoRecordar()
  if (motivo) return todosMal(motivo)

  try {
    const { data, error } = await resend.batch.send(lista.map((d) => ({
      from: remitente(d.negocio),
      to: d.emailCliente,
      subject: `Recordatorio: ${d.cuando} a las ${d.hora} tenés turno`,
      html: buildRecordatorioHtml(d),
      ...((d.responderA || RESPONDER_A) && { replyTo: d.responderA || RESPONDER_A }),
    })), { batchValidation: 'permissive' })
    if (error) return todosMal(error.message)
    const errores = new Map((data?.errors ?? []).map((e) => [e.index, e.message]))
    return {
      salieron: lista.filter((_, i) => !errores.has(i)).map((d) => d.id),
      fallaron: lista.flatMap((d, i) => (errores.has(i) ? [{ id: d.id, error: errores.get(i) ?? 'Resend no lo aceptó.' }] : [])),
    }
  } catch (err) {
    return todosMal(err instanceof Error ? err.message : 'No se pudieron mandar los recordatorios.')
  }
}

// ─── El aviso al equipo: entró un pedido de baja o de arrepentimiento ─────────

export interface DatosSolicitud {
  tipo: 'baja' | 'arrepentimiento'
  codigo: string
  nombre: string
  mail: string
  local: string
  detalle: string
}

/**
 * Le avisa al equipo (la casilla de AVISOS_MAIL) que entró un pedido. Es una
 * ayuda: el pedido ya está guardado y se ve en /plataforma/solicitudes, así que
 * si falta la casilla, la clave de Resend, o el envío falla, no pasa nada más
 * que quedar anotado en el registro del servidor.
 */
export async function sendAvisoSolicitud(datos: DatosSolicitud): Promise<ResultadoEnvio> {
  const destino = process.env.AVISOS_MAIL
  if (!destino) return { ok: false, error: 'Falta AVISOS_MAIL: el pedido quedó guardado, pero no se avisó por mail.' }
  if (!process.env.RESEND_API_KEY) return { ok: false, error: 'Falta RESEND_API_KEY: el pedido quedó guardado, pero no se avisó por mail.' }

  const que = datos.tipo === 'baja' ? 'Pedido de baja' : 'Pedido de arrepentimiento'
  const fila = (etiqueta: string, valor: string) =>
    `<p style="margin:0 0 8px;font-size:15px;color:#18181b;"><strong>${escapeHtml(etiqueta)}:</strong> ${escapeHtml(valor)}</p>`
  try {
    const { data, error } = await resend.emails.send({
      from: remitente(PRODUCTO.nombre),
      to: destino,
      // Responder este mail le escribe a quien hizo el pedido.
      replyTo: datos.mail,
      subject: `${que} ${datos.codigo}: responder dentro de las 24 horas`,
      html: `<div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;padding:24px;">
        <h2 style="margin:0 0 16px;font-size:18px;color:#18181b;">${que}</h2>
        ${fila('Código', datos.codigo)}
        ${fila('Nombre', datos.nombre)}
        ${fila('Mail', datos.mail)}
        ${fila('Local', datos.local)}
        ${datos.detalle ? fila('Detalle', datos.detalle) : ''}
        <p style="margin:16px 0 0;font-size:13px;color:#71717a;">Hay que responderle dentro de las 24 horas. Cuando lo hagas, marcalo en la plataforma, en Pedidos.</p>
      </div>`,
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true, id: data!.id }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudo mandar el aviso.' }
  }
}

// ─── El aviso al equipo: un local se dio de alta solo (0028) ──────────────────

export interface DatosAlta {
  local: string
  slug: string
  rubro: string
  plan: string
  dueno: string
  mail: string
  whatsapp: string
  direccion: string
  /** AAAA-MM-DD */
  gratisHasta: string
  /** La dirección pública del sitio, para los links (vacía: van sin link). */
  url: string
}

/**
 * Le avisa al equipo (AVISOS_MAIL) que un local se dio de alta solo, con lo que
 * hace falta para mirarlo y, si es trucho, pausarlo desde la plataforma. Es una
 * ayuda, como el aviso de los pedidos: el local ya está creado y se ve en
 * /plataforma con la marca "Se dio de alta solo".
 */
export async function sendAvisoAlta(datos: DatosAlta): Promise<ResultadoEnvio> {
  const destino = process.env.AVISOS_MAIL
  if (!destino) return { ok: false, error: 'Falta AVISOS_MAIL: el local quedó creado, pero no se avisó por mail.' }
  if (!process.env.RESEND_API_KEY) return { ok: false, error: 'Falta RESEND_API_KEY: el local quedó creado, pero no se avisó por mail.' }

  const fila = (etiqueta: string, valor: string) =>
    `<p style="margin:0 0 8px;font-size:15px;color:#18181b;"><strong>${escapeHtml(etiqueta)}:</strong> ${escapeHtml(valor)}</p>`
  const link = (ruta: string, textoLink: string) => datos.url
    ? `<a href="${escapeHtml(datos.url + ruta)}" style="color:#18181b;font-weight:700;">${escapeHtml(textoLink)}</a>`
    : escapeHtml(textoLink)
  const [anio, mes, dia] = datos.gratisHasta.split('-')
  const gratis = dia ? `${dia}/${mes}/${anio}` : datos.gratisHasta
  try {
    const { data, error } = await resend.emails.send({
      from: remitente(PRODUCTO.nombre),
      to: destino,
      // Responder este mail le escribe al dueño del local nuevo.
      replyTo: datos.mail,
      subject: `Local nuevo: ${datos.local} (${datos.rubro}) se dio de alta solo`,
      html: `<div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;padding:24px;">
        <h2 style="margin:0 0 16px;font-size:18px;color:#18181b;">Se dio de alta un local</h2>
        ${fila('Local', datos.local)}
        ${fila('Dirección web', `/${datos.slug}`)}
        ${fila('Rubro', datos.rubro)}
        ${fila('Plan', datos.plan)}
        ${fila('Dueño', datos.dueno)}
        ${fila('Mail', datos.mail)}
        ${fila('WhatsApp', datos.whatsapp)}
        ${fila('Dirección', datos.direccion)}
        ${fila('Gratis hasta', gratis)}
        <p style="margin:16px 0 0;font-size:15px;color:#18181b;">${link(`/${datos.slug}`, 'Ver su página')} · ${link(`/plataforma/${datos.slug}`, 'Abrirlo en la plataforma')}</p>
        <p style="margin:16px 0 0;font-size:13px;color:#71717a;">Ya está andando y tomando turnos. Si parece trucho, pausalo desde la plataforma ("Pausar para revisarlo"): no se borra nada y el público ve un aviso.</p>
      </div>`,
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true, id: data!.id }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudo mandar el aviso.' }
  }
}

// ─── El aviso al dueño: le reservaron un turno (20/12) ───────────────────────

export interface DatosAvisoReserva {
  /** El nombre del local. */
  negocio: string
  /** Solo un local activo avisa: en una muestra los turnos son de prueba. */
  estadoLocal: string
  /** Cómo se llama quien atiende en este rubro ("Barbero", "Manicura"...). */
  profesional: string
  /** A quién avisar: las cuentas con las que el dueño entra al panel (o el mail del local). */
  destinos: string[]
  nombreCliente: string
  emailCliente: string
  /** El WhatsApp del cliente, internacional y solo con números. */
  whatsappCliente: string
  nombreBarbero: string
  servicio: string
  /** "20/12/2026" */
  fecha: string
  /** "10:30" */
  hora: string
  /** Falta la seña: cuánto, y si la paga por transferencia o por Mercado Pago. */
  senaPendiente?: { monto: string; porTransferencia: boolean }
  /** Los turnos en su panel (vacío: el mail va sin botón). */
  linkPanel?: string
}

/**
 * Le avisa al dueño que le reservaron un turno desde su página. Lo manda el
 * producto, no su local, y si lo contesta le escribe al cliente. Los turnos que
 * carga el local en su panel no avisan. Es una ayuda: el turno ya está guardado
 * y se ve en el panel. No tira.
 */
export async function sendAvisoReserva(d: DatosAvisoReserva): Promise<ResultadoEnvio> {
  if (d.estadoLocal !== 'activo') return { ok: false, error: 'El local no está activo (es una muestra): no se avisa.' }
  if (!process.env.RESEND_API_KEY) return { ok: false, error: 'Falta RESEND_API_KEY.' }
  const destinos = [...new Set(d.destinos.map((m) => m.trim().toLowerCase()).filter((m) => m.includes('@')))]
  if (destinos.length === 0) return { ok: false, error: 'El local no tiene un mail al que avisar.' }

  try {
    const { data, error } = await resend.emails.send({
      from: remitente(PRODUCTO.nombre),
      to: destinos,
      ...(d.emailCliente && { replyTo: d.emailCliente }),
      subject: `Turno nuevo: ${d.nombreCliente}, el ${d.fecha} a las ${d.hora}${d.senaPendiente ? ' (falta la seña)' : ''}`,
      html: buildAvisoReservaHtml(d),
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true, id: data!.id }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudo mandar el aviso.' }
  }
}

export function buildAvisoReservaHtml(d: DatosAvisoReserva): string {
  const sena = d.senaPendiente
    ? `
              <p style="margin:20px 0 0;padding:14px 16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;color:#78350f;font-size:14px;line-height:1.6;">
                <strong>Falta la seña de ${escapeHtml(d.senaPendiente.monto)}.</strong> ${d.senaPendiente.porTransferencia
                  ? 'La paga por transferencia: cuando te llegue, tocá «Confirmar seña» en tus turnos.'
                  : 'Eligió pagarla por Mercado Pago: cuando la pague, el turno se confirma solo.'}
              </p>`
    : ''
  const whatsapp = d.whatsappCliente
    ? `
              <p style="margin:16px 0 0;font-size:15px;"><a href="https://wa.me/${escapeHtml(d.whatsappCliente)}" style="color:#18181b;font-weight:700;">Escribirle por WhatsApp</a></p>`
    : ''
  const boton = d.linkPanel
    ? `
              <a href="${escapeHtml(d.linkPanel)}" style="display:block;max-width:280px;margin:24px auto 0;text-align:center;background:#18181b;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 16px;border-radius:8px;">Ver mis turnos</a>`
    : ''
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Turno nuevo</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:12px;">
          <tr>
            <td style="padding:24px 20px;">
              <p style="margin:0;font-size:13px;color:#71717a;">${escapeHtml(PRODUCTO.nombre)} · ${escapeHtml(d.negocio)}</p>
              <h1 style="margin:4px 0 20px;font-size:20px;color:#18181b;">Te reservaron un turno</h1>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9f9f9;border-radius:8px;border:1px solid #e4e4e7;">
                <tr><td style="padding:20px 20px 4px;">
                  ${buildDetalleRow('Fecha', d.fecha)}
                  ${buildDetalleRow('Hora', d.hora)}
                  ${buildDetalleRow('Servicio', d.servicio)}
                  ${d.nombreBarbero ? buildDetalleRow(d.profesional, d.nombreBarbero) : ''}
                  ${buildDetalleRow('Cliente', d.nombreCliente)}
                </td></tr>
              </table>${whatsapp}${sena}${boton}
            </td>
          </tr>
        </table>
        <p style="margin:12px 0 0;font-size:12px;color:#a1a1aa;line-height:1.5;">Te llega uno por cada turno que te reservan desde tu página. Si contestás este mail, le escribís al cliente.</p>
      </td>
    </tr>
  </table>
</body>
</html>`
}

// ─── El mail diario de cobros, para el equipo (0030) ─────────────────────────

export interface LocalDelMailDeCobros {
  nombre: string
  /** "Prueba gratis · venció el 14 de diciembre · se pausa el 19 de diciembre · plan Básico" */
  detalle: string
  /** El link a su ficha en la plataforma. */
  link: string
}

export interface DatosMailDeCobros {
  /** "miércoles 16 de diciembre" */
  hoy: string
  /** Los apartados con algo, en orden (lo más urgente arriba). */
  apartados: { titulo: string; ayuda: string; tono: 'peligro' | 'aviso'; locales: LocalDelMailDeCobros[] }[]
  /** El asunto ya armado: "Cobros de hoy: 1 para pausar · 2 para avisar". */
  asunto: string
  /** El link a la lista de la plataforma. */
  plataforma: string
}

/**
 * Por qué no se puede mandar el mail de cobros, o null si se puede. Como los recordatorios,
 * sin EMAIL_FROM ni se intenta: no llegaría.
 */
export function motivoParaNoMandarCobros(): string | null {
  if (!process.env.AVISOS_MAIL?.trim()) return 'Falta AVISOS_MAIL (la casilla del equipo).'
  return motivoParaNoRecordar()
}

/** Le manda al equipo (AVISOS_MAIL) el mail de cobros del día. No tira. */
export async function sendMailDeCobros(datos: DatosMailDeCobros): Promise<ResultadoEnvio> {
  const motivo = motivoParaNoMandarCobros()
  if (motivo) return { ok: false, error: motivo }
  try {
    const { data, error } = await resend.emails.send({
      from: remitente(PRODUCTO.nombre),
      to: process.env.AVISOS_MAIL!.trim(),
      subject: datos.asunto,
      html: buildMailDeCobrosHtml(datos),
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true, id: data!.id }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudo mandar el mail de cobros.' }
  }
}

function buildMailDeCobrosHtml(d: DatosMailDeCobros): string {
  const colores = { peligro: '#b91c1c', aviso: '#b45309' }
  const apartados = d.apartados.map((a) => `
              <h2 style="margin:24px 0 4px;font-size:16px;color:${colores[a.tono]};">${escapeHtml(a.titulo)} (${a.locales.length})</h2>
              <p style="margin:0 0 8px;font-size:13px;color:#71717a;line-height:1.5;">${escapeHtml(a.ayuda)}</p>
              ${a.locales.map((l) => `
              <div style="border:1px solid #e4e4e7;border-radius:8px;padding:12px 14px;margin:0 0 8px;">
                <a href="${escapeHtml(l.link)}" style="font-size:15px;font-weight:700;color:#18181b;text-decoration:underline;">${escapeHtml(l.nombre)}</a>
                <p style="margin:4px 0 0;font-size:13px;color:#3f3f46;line-height:1.5;">${escapeHtml(l.detalle)}</p>
              </div>`).join('')}`).join('')
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(d.asunto)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:12px;">
          <tr>
            <td style="padding:24px 20px;">
              <p style="margin:0;font-size:13px;color:#71717a;">${escapeHtml(PRODUCTO.nombre)} · ${escapeHtml(d.hoy)}</p>
              <h1 style="margin:4px 0 0;font-size:20px;color:#18181b;">Los cobros de hoy</h1>
              ${apartados}
              <p style="margin:24px 0 0;font-size:13px;color:#71717a;line-height:1.5;">
                En la ficha de cada uno está el mensaje para mandarle, el botón para anotar el pago y el de pausar.
                <a href="${escapeHtml(d.plataforma)}" style="color:#18181b;">Ver todos los locales</a>.
              </p>
            </td>
          </tr>
        </table>
        <p style="margin:12px 0 0;font-size:12px;color:#a1a1aa;">Sale todos los días a la mañana, solo si hay algo para hacer.</p>
      </td>
    </tr>
  </table>
</body>
</html>`
}

// ─── Helpers de plantillas HTML ───────────────────────────────────────────────
// Se usan strings HTML en lugar de React para evitar dependencias del runtime de
// React en el servidor de correos y mantener el módulo portable.

function buildConfirmacionHtml(datos: DatosTurno): string {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Turno confirmado</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);">

          <!-- Cabecera -->
          <tr>
            <td style="background:#18181b;padding:32px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">
                ${escapeHtml(datos.negocio)}
              </h1>
            </td>
          </tr>

          <!-- Cuerpo -->
          <tr>
            <td style="padding:40px;">
              <h2 style="margin:0 0 8px;font-size:20px;color:#18181b;">
                ${datos.senaPendiente ? 'Tu turno está reservado' : '¡Tu turno está confirmado!'}
              </h2>
              <p style="margin:0 0 32px;color:#71717a;font-size:15px;line-height:1.6;">
                Hola <strong>${escapeHtml(datos.nombreCliente)}</strong>, ${datos.senaPendiente
                  ? 'falta un paso: queda confirmado cuando entra la seña.'
                  : 'te esperamos con todo preparado.'}
              </p>

              <!-- Tarjeta de detalles -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9f9f9;border-radius:8px;border:1px solid #e4e4e7;">
                <tr><td style="padding:24px;">
                  ${buildDetalleRow('📅 Fecha', datos.fecha)}
                  ${buildDetalleRow('🕐 Hora', datos.hora)}
                  ${buildDetalleRow(`✂️ ${datos.profesional}`, datos.nombreBarbero)}
                  ${buildDetalleRow('💈 Servicio', datos.servicio)}
                </td></tr>
              </table>

              ${buildSenaPendiente(datos)}
              ${buildLinkDelTurno(datos)}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f4f4f5;padding:20px 40px;text-align:center;border-top:1px solid #e4e4e7;">
              <p style="margin:0;color:#a1a1aa;font-size:12px;">
                © ${new Date().getFullYear()} ${escapeHtml(datos.negocio)} · Este correo fue generado automáticamente.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`
}

function buildCancelacionHtml(datos: DatosTurno): string {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Turno cancelado</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);">

          <!-- Cabecera -->
          <tr>
            <td style="background:#18181b;padding:32px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">
                ${escapeHtml(datos.negocio)}
              </h1>
            </td>
          </tr>

          <!-- Cuerpo -->
          <tr>
            <td style="padding:40px;">
              <h2 style="margin:0 0 8px;font-size:20px;color:#18181b;">
                Tu turno fue cancelado
              </h2>
              <p style="margin:0 0 32px;color:#71717a;font-size:15px;line-height:1.6;">
                Hola <strong>${escapeHtml(datos.nombreCliente)}</strong>, te informamos que el siguiente turno fue cancelado.
              </p>

              <!-- Tarjeta de detalles -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#fff5f5;border-radius:8px;border:1px solid #fecaca;">
                <tr><td style="padding:24px;">
                  ${buildDetalleRow('📅 Fecha', datos.fecha)}
                  ${buildDetalleRow('🕐 Hora', datos.hora)}
                  ${buildDetalleRow(`✂️ ${datos.profesional}`, datos.nombreBarbero)}
                  ${buildDetalleRow('💈 Servicio', datos.servicio)}
                </td></tr>
              </table>

              ${buildDevolucion(datos)}
              <p style="margin:32px 0 0;color:#71717a;font-size:13px;line-height:1.6;">
                Podés reservar un nuevo turno cuando quieras desde nuestra página.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f4f4f5;padding:20px 40px;text-align:center;border-top:1px solid #e4e4e7;">
              <p style="margin:0;color:#a1a1aa;font-size:12px;">
                © ${new Date().getFullYear()} ${escapeHtml(datos.negocio)} · Este correo fue generado automáticamente.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`
}

function buildRecordatorioHtml(d: DatosRecordatorio): string {
  const nombre = d.nombreCliente.trim().split(/\s+/)[0] || ''
  const sena = d.senaPendiente
    ? `
              <p style="margin:24px 0 0;padding:16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;color:#78350f;font-size:14px;line-height:1.6;">
                <strong>Todavía falta la seña de ${escapeHtml(d.senaPendiente)}.</strong> Sin la seña, el turno no queda confirmado. En el link de tu turno ves cómo pagarla.
              </p>`
    : ''
  const siNoPuede = d.enPlazo
    ? `Si no podés venir, tocá «No puedo ir» y cancelalo: el horario queda libre para otra persona. Se puede cancelar hasta ${escapeHtml(d.plazo)}.`
    : 'Si no podés venir, avisale al local: ya pasó el plazo para cancelarlo desde el link. Tocá «No puedo ir» y te dejamos su WhatsApp.'
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Recordatorio de tu turno</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);">

          <!-- Cabecera -->
          <tr>
            <td style="background:#18181b;padding:32px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">
                ${escapeHtml(d.negocio)}
              </h1>
            </td>
          </tr>

          <!-- Cuerpo -->
          <tr>
            <td style="padding:40px 32px;">
              <h2 style="margin:0 0 8px;font-size:20px;color:#18181b;">
                Te esperamos ${escapeHtml(d.cuando)}
              </h2>
              <p style="margin:0 0 32px;color:#71717a;font-size:15px;line-height:1.6;">
                Hola${nombre ? ` <strong>${escapeHtml(nombre)}</strong>` : ''}, te recordamos tu turno. ¿Venís?
              </p>

              <!-- Tarjeta de detalles -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9f9f9;border-radius:8px;border:1px solid #e4e4e7;">
                <tr><td style="padding:24px;">
                  ${buildDetalleRow('📅 Fecha', d.fecha)}
                  ${buildDetalleRow('🕐 Hora', d.hora)}
                  ${d.nombreBarbero ? buildDetalleRow(`✂️ ${d.profesional}`, d.nombreBarbero) : ''}
                  ${buildDetalleRow('💈 Servicio', d.servicio)}
                </td></tr>
              </table>
              ${sena}

              <!-- Los dos botones, uno abajo del otro: lado a lado no entran en un celu de 320 -->
              <table width="100%" cellpadding="0" cellspacing="0" style="max-width:320px;margin:32px auto 0;">
                <tr>
                  <td style="padding:0 0 12px;">
                    <a href="${escapeHtml(d.linkVoy)}" style="display:block;text-align:center;white-space:nowrap;background:#18181b;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 16px;border-radius:8px;border:1px solid #18181b;">Sí, voy</a>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 0 12px;">
                    <a href="${escapeHtml(d.linkNoPuedo)}" style="display:block;text-align:center;white-space:nowrap;background:#ffffff;color:#18181b;text-decoration:none;font-size:15px;font-weight:700;padding:14px 16px;border-radius:8px;border:1px solid #d4d4d8;">No puedo ir</a>
                  </td>
                </tr>
              </table>
              <p style="margin:12px 0 0;color:#71717a;font-size:13px;line-height:1.6;">
                ${siNoPuede}
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f4f4f5;padding:20px 40px;text-align:center;border-top:1px solid #e4e4e7;">
              <p style="margin:0;color:#a1a1aa;font-size:12px;">
                © ${new Date().getFullYear()} ${escapeHtml(d.negocio)} · Te llega porque reservaste un turno.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`
}

/** Cuánta seña falta y cómo se paga (solo si el turno quedó esperando la seña). */
function buildSenaPendiente(datos: DatosTurno): string {
  const s = datos.senaPendiente
  if (!s) return ''
  const como = s.porTransferencia
    ? (s.alias
      ? `Transferila al alias <strong>${escapeHtml(s.alias)}</strong> y mandale el comprobante al local.`
      : 'El local te pasa los datos para transferirla.')
    : 'Si no la pagaste al reservar, escribile al local para coordinarla.'
  return `
              <p style="margin:24px 0 0;padding:16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;color:#78350f;font-size:14px;line-height:1.6;">
                <strong>Seña: ${escapeHtml(s.monto)}.</strong> ${como}
              </p>`
}

/** El botón para ver o cancelar el turno, y hasta cuándo se puede cancelar. */
function buildLinkDelTurno(datos: DatosTurno): string {
  const plazo = `hasta ${datos.cancelacionHoras ?? 2} horas antes del turno`
  if (!datos.link) {
    return `
              <p style="margin:32px 0 0;color:#71717a;font-size:13px;line-height:1.6;">
                Si necesitás cancelarlo, podés hacerlo ${plazo}.
              </p>`
  }
  return `
              <p style="margin:32px 0 0;text-align:center;">
                <a href="${escapeHtml(datos.link)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 28px;border-radius:8px;">
                  Ver o cancelar mi turno
                </a>
              </p>
              <p style="margin:16px 0 0;color:#71717a;font-size:13px;line-height:1.6;">
                Guardá este mail: ese link es tuyo y no hace falta una cuenta. Podés cancelar desde ahí ${plazo}.
                Si lo cancelás a tiempo y ya habías pagado la seña, se te devuelve.
              </p>`
}

/** En una cancelación: qué pasa con la seña que estaba pagada. */
function buildDevolucion(datos: DatosTurno): string {
  const texto = datos.devolucion === 'mercadopago'
    ? 'La seña que pagaste se devuelve por Mercado Pago, al mismo medio con el que pagaste. Puede tardar unos días en verse.'
    : datos.devolucion === 'local'
      ? 'La seña la pagaste por transferencia o en efectivo: te la devuelve el local. Escribile para coordinarlo.'
      : datos.devolucion === 'no'
        ? 'El turno se canceló cuando ya había pasado el plazo para cancelar, así que la seña no se devuelve.'
        : ''
  if (!texto) return ''
  return `
              <p style="margin:24px 0 0;padding:16px;background:#f4f4f5;border:1px solid #e4e4e7;border-radius:8px;color:#3f3f46;font-size:14px;line-height:1.6;">
                ${texto}
              </p>`
}

/** Fila de detalle para la tarjeta del email */
function buildDetalleRow(label: string, value: string): string {
  return `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
      <tr>
        <td style="font-size:12px;color:#a1a1aa;font-weight:600;text-transform:uppercase;letter-spacing:.5px;padding-bottom:2px;">
          ${escapeHtml(label)}
        </td>
      </tr>
      <tr>
        <td style="font-size:15px;color:#18181b;font-weight:500;">
          ${escapeHtml(value)}
        </td>
      </tr>
    </table>
  `
}

/** Escapa caracteres HTML para evitar inyección en el cuerpo del mail */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
