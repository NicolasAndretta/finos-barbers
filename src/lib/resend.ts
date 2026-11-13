/**
 * src/lib/resend.ts
 *
 * Cliente de Resend y funciones de envío de correo: los de los turnos (al
 * cliente) y el aviso al equipo cuando entra un pedido de baja o de
 * arrepentimiento.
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
 * variable EMAIL_FROM (por ejemplo turnos@retoque.com.ar), que se carga el día
 * del dominio, cuando está verificado en Resend (docs/DIA-DEL-DOMINIO.md).
 * ⚠️ El valor de respaldo es de un dominio que no existe: sin EMAIL_FROM,
 * Resend rechaza los envíos (la reserva sigue andando, el mail no sale).
 */
const DIRECCION_REMITENTE = (process.env.EMAIL_FROM || 'turnos@roblebarberia.com.ar').replace(/^.*<([^>]+)>.*$/, '$1').trim()

/** Si el local no cargó su mail, la respuesta a un mail va a la casilla del producto. */
const RESPONDER_A = PRODUCTO.titular.mail.startsWith('[') ? undefined : PRODUCTO.titular.mail

/** "El Tano" <turnos@...>, sin los caracteres que romperían el encabezado del mail. */
function remitente(negocio: string): string {
  const nombre = negocio.replace(/["<>\r\n]/g, '').trim() || PRODUCTO.nombre
  return `${nombre} <${DIRECCION_REMITENTE}>`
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
