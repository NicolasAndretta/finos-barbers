/**
 * /terminos — los términos y condiciones de Retoque.
 *
 * ⚠️ BORRADOR del 04/11/2026, para revisar con un abogado o un contador antes
 * de vender (docs/PASE-RETOQUE.md). Se apoya en la Ley 24.240 de defensa del
 * consumidor (art. 10 ter: la baja por el mismo medio; art. 34: los 10 días
 * para arrepentirse), el Código Civil y Comercial (art. 1110) y la Disposición
 * 954/2025 de la Subsecretaría de Defensa del Consumidor (los botones de
 * arrepentimiento y de baja, que reemplazó a las resoluciones 424/2020 y
 * 316/2018).
 *
 * 14/12/2026: el alta sola (/empezar) y cómo paga el local, tal cual lo decidido
 * el 13/12 (30 días gratis sin tarjeta; transferencia o link de Mercado Pago;
 * aviso a los 25 días; pausa a los 35 sin borrar nada; el precio se actualiza
 * cada 6 meses como mucho, avisando con 30 días). Puntos 3, 4, 5 y 13.
 */

import type { Metadata } from 'next'
import { PRODUCTO } from '@/lib/producto'
import { A, DatosDelTitular, MailDeContacto, PaginaLegal, Seccion } from '@/components/producto/Legal'

export const metadata: Metadata = {
  title: 'Términos y condiciones',
  description: `Las condiciones para usar ${PRODUCTO.nombre}, la plataforma de turnos online para barberías, peluquerías y estética.`,
}

export default function Terminos() {
  const n = PRODUCTO.nombre
  return (
    <PaginaLegal
      titulo="Términos y condiciones"
      bajada={`Las reglas para usar ${n}, contadas en simple. Si algo no queda claro, escribinos antes de contratar.`}
    >
      <Seccion titulo="1. Quién presta el servicio">
        <p>{n} es un producto de {PRODUCTO.marca}. El servicio lo presta:</p>
        <DatosDelTitular />
      </Seccion>

      <Seccion titulo={`2. Qué es ${n}`}>
        <p>
          {n} es una plataforma para que barberías, peluquerías, estudios de uñas y de pestañas, centros de estética y
          otros locales que trabajan con turnos tengan su propia página, donde sus clientes reservan. Según el plan, trae también señas, reseñas, reportes, tienda y caja.
        </p>
        <p>Hay dos tipos de usuarios:</p>
        <ul>
          <li><strong>El local:</strong> quien contrata {n} para su negocio (el dueño y su equipo).</li>
          <li><strong>Los clientes del local:</strong> las personas que reservan un turno en la página de un local.</li>
        </ul>
        <p>
          {n} no presta los servicios del local (cortes, tratamientos, productos). El acuerdo por esos servicios es entre
          el local y su cliente.
        </p>
      </Seccion>

      <Seccion titulo="3. Los 30 días gratis">
        <p>Hay dos formas de empezar, y en las dos los primeros 30 días son gratis:</p>
        <ul>
          <li>
            <strong>Solo, desde <A href="/empezar">la página para empezar</A>:</strong> creás tu cuenta, cargás tu local y tu
            página queda andando en el momento. Los 30 días cuentan desde ahí.
          </li>
          <li>
            <strong>Con una muestra que te armamos nosotros,</strong> con el nombre de tu local, sin costo y sin obligación de
            contratar. La muestra dura 30 días: si no se activa, se archiva sola (deja de verse, y se puede volver a abrir).
            En una muestra las reservas y las compras son de prueba: no se cobran ni se avisan por mail. Cuando se activa,
            empiezan los 30 días gratis.
          </li>
          <li>Para los 30 días gratis no pedimos tarjeta ni ningún dato de pago.</li>
          <li>Si al terminar no seguís, no pagás nada: tu página se pausa como dice el punto 5.</li>
        </ul>
      </Seccion>

      <Seccion titulo="4. Planes y precios">
        <ul>
          <li>Los planes, lo que trae cada uno y su precio por mes están en <A href="/#planes">la página de {n}</A>.</li>
          <li>El plan se elige al empezar. Se puede cambiar cuando se quiera, y bajar de plan no borra nada: lo que el plan nuevo no trae queda guardado, sin verse.</li>
          <li>
            El precio se puede actualizar como mucho una vez cada 6 meses, y avisamos con al menos 30 días de anticipación.
            Si no estás de acuerdo, podés dar de baja el servicio antes de que rija el precio nuevo.
          </li>
        </ul>
      </Seccion>

      <Seccion titulo="5. Cómo se paga">
        <ul>
          <li>Terminados los 30 días gratis, el plan se paga por mes.</li>
          <li>
            Se paga por transferencia a la cuenta del titular (punto 1), o con un link de Mercado Pago, si querés usar
            tarjeta. Pagando el año, en una sola transferencia, pagás 10 meses y usás 12.
          </li>
          <li>
            Te avisamos unos días antes de que venza: a los 25 días de la prueba gratis, y 5 días antes de que venza cada
            período pagado.
          </li>
          <li>
            Si a los 5 días de vencido no está pago (a los 35 días, si venía de la prueba gratis), la página del local se
            pausa: el público ve un aviso y no puede reservar. <strong>No se borra nada:</strong> los turnos, los clientes, la
            caja y la configuración quedan como estaban, y el local sigue entrando a su panel.
          </li>
          <li>Apenas registramos el pago, la página vuelve a andar. Los días que estuvo pausada no se cobran.</li>
          <li>
            Cada pago cubre desde el día siguiente al vencimiento anterior o, si la página estaba pausada, desde el día en
            que se paga.
          </li>
        </ul>
      </Seccion>

      <Seccion titulo="6. Lo que le toca al local">
        <ul>
          <li>Que lo que carga sea cierto: servicios, precios, horarios, dirección y datos de cobro.</li>
          <li>Tener derecho a usar el logo, las fotos y los textos que sube.</li>
          <li>
            Su relación con sus clientes: la atención y las dudas o reclamos sobre un turno se resuelven con el local.
            El local elige con cuánta anticipación se puede cancelar un turno (entre 2 y 48 horas) y lo ve el cliente
            antes de reservar.
          </li>
          <li>Cuidar las claves de su cuenta y las de su equipo.</li>
          <li>Tratar los datos de sus clientes según la <A href="/privacidad">política de privacidad</A> y la Ley 25.326.</li>
        </ul>
      </Seccion>

      <Seccion titulo="7. Señas y cobros">
        <ul>
          <li>
            <strong>Con Mercado Pago</strong> (según el plan): el cliente paga en Mercado Pago y la plata va directo a la
            cuenta del local. {n} no recibe ni guarda ese dinero, y no ve los datos de la tarjeta. Rigen las condiciones y
            las comisiones de Mercado Pago.
          </li>
          <li><strong>Por transferencia:</strong> el pago es directo entre el cliente y el local, que lo marca como recibido.</li>
          <li>{n} no cobra comisión por turno.</li>
          <li>
            <strong>Si el turno se cancela a tiempo</strong> (el cliente dentro del plazo del local, o el local), la seña se
            devuelve: la pagada con Mercado Pago, por Mercado Pago, de la cuenta del local; la pagada por transferencia o
            en efectivo, la devuelve el local. Si el cliente pide cancelar cuando ya pasó el plazo, lo decide el local.
          </li>
          <li>Las devoluciones de una compra de la tienda las decide y las hace el local.</li>
        </ul>
      </Seccion>

      <Seccion titulo="8. Para quien reserva un turno">
        <ul>
          <li>Para reservar no hace falta una cuenta: alcanza con tu nombre, tu WhatsApp y tu mail. Si tenés cuenta, la podés usar.</li>
          <li>Al reservar, el local recibe tus datos para atenderte y gestionar tu turno.</li>
          <li>
            Cada turno tiene un link propio, que te mostramos al reservar y te mandamos por mail. Con él podés verlo y
            cancelarlo hasta el plazo que eligió el local; si dejaste una seña y cancelás a tiempo, se te devuelve. Después
            de ese plazo, avisale al local.
          </li>
          <li>
            Podés dejar una reseña de un turno al que fuiste, cuando el local marca que fuiste y hasta 14 días después.
            Tiene que ser verdadera y respetuosa: el local puede ocultarla, y nosotros podemos sacar una reseña que sea
            ofensiva o ilegal.
          </li>
        </ul>
      </Seccion>

      <Seccion titulo="9. Funcionamiento y responsabilidad">
        <ul>
          <li>
            Trabajamos para que {n} ande siempre, pero puede haber cortes por mantenimiento o por fallas de los servicios
            de los que depende (internet, alojamiento, Mercado Pago, mail). Cuando un corte sea programado, avisamos antes.
          </li>
          <li>No somos parte de lo que se acuerde entre el local y sus clientes.</li>
          <li>Nada de esto limita los derechos que te da la Ley 24.240 de defensa del consumidor, si te corresponden.</li>
        </ul>
      </Seccion>

      <Seccion titulo="10. Tus datos">
        <ul>
          <li>Cómo tratamos los datos personales está en la <A href="/privacidad">política de privacidad</A>.</li>
          <li>Los turnos y los clientes son del local: los descarga cuando quiera desde su panel.</li>
        </ul>
      </Seccion>

      <Seccion titulo="11. Arrepentimiento">
        <p>
          Si contrataste a distancia (por internet, por teléfono o fuera de un local comercial), tenés 10 días corridos
          desde que contrataste para arrepentirte, sin costo y sin dar explicaciones (Ley 24.240, art. 34, y Código Civil y
          Comercial, art. 1110). Lo pedís desde el <A href="/arrepentimiento">botón de arrepentimiento</A>, sin registrarte.
          Te confirmamos la solicitud con un código dentro de las 24 horas.
        </p>
      </Seccion>

      <Seccion titulo="12. Baja">
        <ul>
          <li>
            Podés dar de baja el servicio cuando quieras, por el mismo medio por el que lo contrataste (Ley 24.240, art.
            10 ter), desde el <A href="/baja">botón de baja</A> o escribiéndonos. Te confirmamos la baja con un código
            dentro de las 24 horas.
          </li>
          <li>Desde la baja no se cobran nuevos períodos.</li>
          <li>
            La página del local se pausa: deja de tomar turnos. Antes de irte, descargá tus turnos y tus clientes desde el
            panel. Pasados 90 días de la baja podemos borrar los datos del local, salvo lo que la ley nos
            obligue a guardar.
          </li>
        </ul>
      </Seccion>

      <Seccion titulo="13. Cuándo podemos pausar un local">
        <ul>
          <li>Si no se paga el plan, como dice el punto 5.</li>
          <li>
            Si se usa {n} para algo ilegal o engañoso (por ejemplo, la página de un local que no existe o que usa el nombre
            de otro), o si se pone en riesgo a otros usuarios: lo podemos pausar mientras lo revisamos. Salvo urgencia,
            avisamos antes y damos un plazo para resolverlo.
          </li>
          <li>Pausar no borra nada: cuando se resuelve, la página vuelve como estaba.</li>
        </ul>
      </Seccion>

      <Seccion titulo="14. La marca y el sistema">
        <p>
          El sistema y la marca {n} son del titular. El local conserva su marca, su logo, sus fotos y sus textos, y nos
          permite mostrarlos en su página mientras use el servicio.
        </p>
      </Seccion>

      <Seccion titulo="15. Cambios en estos términos">
        <p>
          Si cambiamos algo importante, avisamos a los locales por mail o desde su panel con al menos 30 días de
          anticipación. La fecha de la última versión está arriba de todo.
        </p>
      </Seccion>

      <Seccion titulo="16. Ley aplicable y reclamos">
        <p>
          Rigen las leyes de la República Argentina. Si sos consumidor, podés reclamar ante la autoridad de defensa del
          consumidor y ante los tribunales de tu domicilio.
        </p>
      </Seccion>

      <Seccion titulo="17. Contacto">
        <p>
          Por cualquier consulta o reclamo: <MailDeContacto />.
        </p>
      </Seccion>
    </PaginaLegal>
  )
}
