/**
 * src/lib/producto-rubros.ts
 *
 * Lo que dice la página del producto para cada rubro (14/12/2026). La de "/"
 * habla de todos; cada rubro tiene la suya en /para/<rubro>, para que Google la
 * encuentre cuando alguien busca "turnos online para uñas" o "agenda para
 * barberías". El resto de la página (planes, preguntas, cómo arrancás) es el
 * mismo para todos: src/components/producto/PaginaDelProducto.tsx.
 *
 * Mismo criterio que la página de siempre: primero los problemas de todos los
 * días, después cómo se resuelven. Nada absoluto, nada comparativo, nada que el
 * sistema no haga hoy.
 */

import type { Rubro } from '@/lib/rubros'

export type Problema = { titulo: string; problema: string; solucion: string }

export type EnfoqueDelProducto = {
  /** La parte de la dirección: /para/<ruta>. Vacía en la general ("/"). */
  ruta: string
  /** El rubro del alta (/empezar?rubro=): vacío en la general. */
  rubro: Rubro | null
  /** Para el título de la pestaña y de Google. */
  titulo: string
  descripcion: string
  /** El encabezado principal (h1): dice qué es, con las palabras que se buscan. */
  h1: string
  /** El párrafo de arriba. */
  bajada: string
  /** "tu barbería", "tu estudio de uñas", "tu local". */
  tuLocal: string
  /** "barbero", "profesional". */
  profesional: string
  /** El título de los problemas: "entre corte y corte". */
  entreTurnos: string
  problemas: [Problema, Problema, Problema]
  /** Qué demo se muestra primero. */
  demo: 'roble' | 'malva'
  /** Cómo se lo nombra en la lista de rubros: "Barberías". */
  nombre: string
  /**
   * La página habla de "clientas" (uñas, pestañas y estética, 26/12/2026): el resto de la página
   * del producto (el titular, las preguntas, los planes) dice "que tus clientas reserven solas".
   */
  clientas: boolean
}

/** Las palabras de la página que cambian si habla de clientas (ver `clientas`). */
export type Clientela = {
  /** "clientes" · "clientas" */
  clientes: string
  /** "solos" · "solas" */
  solos: string
  /** "El cliente" · "La clienta" */
  elCliente: string
  /** "tu cliente" · "tu clienta" */
  tuCliente: string
  /** "los clientes" · "las clientas" */
  losClientes: string
  /** "varios" · "varias" */
  varios: string
  /** "cada uno" · "cada una" */
  cadaUno: string
}

export function clientelaDe(enfoque: EnfoqueDelProducto): Clientela {
  return enfoque.clientas
    ? { clientes: 'clientas', solos: 'solas', elCliente: 'La clienta', tuCliente: 'tu clienta', losClientes: 'las clientas', varios: 'varias', cadaUno: 'cada una' }
    : { clientes: 'clientes', solos: 'solos', elCliente: 'El cliente', tuCliente: 'tu cliente', losClientes: 'los clientes', varios: 'varios', cadaUno: 'cada uno' }
}

/** Las mismas palabras, a partir del rubro del local (el alta y la pantalla de listo). */
export function clientelaDelRubro(rubro: string | null | undefined): Clientela {
  return clientelaDe(RUBROS_DEL_PRODUCTO.find((e) => e.rubro === rubro) ?? GENERAL)
}

const LA_SENA: Problema = {
  titulo: 'El que no viene',
  problema: 'Reservó, no avisó y el hueco quedó vacío. Ese turno no lo recuperás.',
  solucion: 'Pedí una seña al reservar, para que el turno se tome en serio. Y anotá quién no vino, así lo tenés registrado.',
}

export const GENERAL: EnfoqueDelProducto = {
  ruta: '',
  rubro: null,
  titulo: 'Turnos online para barberías, peluquerías y estética',
  descripcion:
    'La página de tu local, con turnos online, seña y reseñas de clientes que fueron de verdad. Para barberías, peluquerías, ' +
    'uñas, pestañas y estética. Creala gratis y probala 30 días, sin tarjeta.',
  h1: 'Turnos online para tu local',
  bajada:
    'Retoque le da a tu local su propia página: tus clientes eligen el servicio, con quién y el horario, y dejan la seña. ' +
    'Vos te dedicás a atender.',
  tuLocal: 'tu local',
  profesional: 'profesional',
  entreTurnos: 'Lo que te come el tiempo entre turno y turno',
  problemas: [
    {
      titulo: 'El WhatsApp a cualquier hora',
      problema: 'Te escriben a las once de la noche para el sábado, y entre turno y turno contestás mensajes.',
      solucion: 'Reservan solos desde un link que ponés en tu Instagram y en tu WhatsApp. Ven los horarios libres, sin preguntarte.',
    },
    LA_SENA,
    {
      titulo: 'La agenda en un cuaderno',
      problema: 'Tachones, turnos que se pisan y solo vos sabés qué hay mañana.',
      solucion: 'La agenda en el celu, con el horario de cada profesional. El sistema no deja reservar dos turnos con la misma persona a la misma hora.',
    },
  ],
  demo: 'roble',
  nombre: 'Todos los rubros',
  clientas: false,
}

export const RUBROS_DEL_PRODUCTO: EnfoqueDelProducto[] = [
  {
    ruta: 'barberias',
    rubro: 'barberia',
    titulo: 'Turnos online para barberías',
    descripcion:
      'La página de tu barbería, con turnos online, seña y reseñas de clientes que fueron de verdad. ' +
      'Creala gratis y probala 30 días, sin tarjeta.',
    h1: 'Turnos online para barberías',
    bajada:
      'Retoque le da a tu barbería su propia página: tus clientes eligen el servicio, el barbero y el horario, y dejan la seña. ' +
      'Vos te dedicás a cortar.',
    tuLocal: 'tu barbería',
    profesional: 'barbero',
    entreTurnos: 'Lo que te come el tiempo entre corte y corte',
    problemas: [
      {
        titulo: 'El WhatsApp a cualquier hora',
        problema: 'Te escriben a las once de la noche para el sábado, y entre corte y corte contestás mensajes.',
        solucion: 'Reservan solos desde un link que ponés en tu Instagram y en tu WhatsApp. Ven los horarios libres, sin preguntarte.',
      },
      LA_SENA,
      {
        titulo: 'La agenda en un cuaderno',
        problema: 'Tachones, turnos que se pisan y solo vos sabés qué hay mañana.',
        solucion: 'La agenda en el celu, con el horario de cada barbero. El sistema no deja reservar dos turnos con el mismo barbero a la misma hora.',
      },
    ],
    demo: 'roble',
    nombre: 'Barberías',
    clientas: false,
  },
  {
    ruta: 'peluquerias',
    rubro: 'peluqueria',
    titulo: 'Turnos online para peluquerías',
    descripcion:
      'La página de tu peluquería, con turnos online, seña y reseñas de clientes que fueron de verdad. ' +
      'Creala gratis y probala 30 días, sin tarjeta.',
    h1: 'Turnos online para peluquerías',
    bajada:
      'Retoque le da a tu peluquería su propia página: tus clientes eligen el servicio, quién los atiende y el horario, y ' +
      'dejan la seña. Vos te dedicás a atender.',
    tuLocal: 'tu peluquería',
    profesional: 'peluquero',
    entreTurnos: 'Lo que te come el tiempo entre cliente y cliente',
    problemas: [
      {
        titulo: 'El WhatsApp con las manos ocupadas',
        problema: 'Estás con un color y el celu no para: "¿tenés lugar el viernes a la tarde?".',
        solucion: 'Reservan solos desde un link que ponés en tu Instagram y en tu WhatsApp. Ven los horarios libres, sin preguntarte.',
      },
      {
        titulo: 'El turno largo que no viene',
        problema: 'Un color es una hora y media de agenda. Si no viene, se pierde la tarde.',
        solucion: 'Pedí una seña al reservar, para que el turno se tome en serio. Y anotá quién no vino, así lo tenés registrado.',
      },
      {
        titulo: 'Cada servicio, su tiempo',
        problema: 'Corte, brushing y color duran distinto, y en el cuaderno los turnos se pisan.',
        solucion: 'Cada servicio con lo que dura, y cada peluquero con sus días y sus horas: la agenda ofrece solo los horarios libres.',
      },
    ],
    demo: 'roble',
    nombre: 'Peluquerías',
    clientas: false,
  },
  {
    ruta: 'unas',
    rubro: 'unas',
    titulo: 'Turnos online para uñas y manicuría',
    descripcion:
      'La página de tu estudio de uñas, con turnos online, seña y reseñas de clientas que fueron de verdad. ' +
      'Creala gratis y probala 30 días, sin tarjeta.',
    h1: 'Turnos online para uñas',
    bajada:
      'Retoque le da a tu estudio de uñas su propia página: tus clientas eligen el servicio, con quién y el horario, y dejan ' +
      'la seña. Vos te dedicás a las uñas.',
    tuLocal: 'tu estudio de uñas',
    profesional: 'manicura',
    entreTurnos: 'Lo que te come el tiempo entre clienta y clienta',
    problemas: [
      {
        titulo: 'El WhatsApp con las manos ocupadas',
        problema: 'Estás con un esmaltado y el celu no para: "¿tenés lugar el viernes?".',
        solucion: 'Reservan solas desde un link en tu Instagram y en tu WhatsApp. Ven los horarios libres, sin preguntarte.',
      },
      {
        titulo: 'La que no viene',
        problema: 'Un kapping es más de una hora de agenda. Si no viene, ese hueco no lo llenás.',
        solucion: 'Pedí una seña al reservar, para que el turno se tome en serio. Y anotá quién no vino, así lo tenés registrado.',
      },
      {
        titulo: 'Cada servicio, su tiempo',
        problema: 'Semipermanente, kapping, retiro: cada uno dura distinto, y en la libreta se pisan.',
        solucion: 'Cada servicio con lo que dura: la agenda ofrece solo los horarios donde entra.',
      },
    ],
    demo: 'malva',
    nombre: 'Uñas',
    clientas: true,
  },
  {
    ruta: 'pestanas-y-cejas',
    rubro: 'pestanas',
    titulo: 'Turnos online para pestañas y cejas',
    descripcion:
      'La página de tu estudio de pestañas y cejas, con turnos online, seña y reseñas de clientas que fueron de verdad. ' +
      'Creala gratis y probala 30 días, sin tarjeta.',
    h1: 'Turnos online para pestañas y cejas',
    bajada:
      'Retoque le da a tu estudio su propia página: tus clientas eligen el servicio, con quién y el horario, y dejan la seña. ' +
      'Vos te dedicás a las pestañas.',
    tuLocal: 'tu estudio',
    profesional: 'profesional',
    entreTurnos: 'Lo que te come el tiempo entre clienta y clienta',
    problemas: [
      {
        titulo: 'El WhatsApp en medio de una colocación',
        problema: 'Dos horas de pelo a pelo, el celu sonando y sin poder contestar.',
        solucion: 'Reservan solas desde un link en tu Instagram y en tu WhatsApp, a cualquier hora. Vos mirás la agenda cuando terminás.',
      },
      {
        titulo: 'La que no viene',
        problema: 'Una colocación completa son dos horas reservadas. Si no viene, se pierde la mañana.',
        solucion: 'Pedí una seña al reservar, para que el turno se tome en serio. Y anotá quién no vino, así lo tenés registrado.',
      },
      {
        titulo: 'La agenda en una libreta',
        problema: 'Entre lifting, perfilado y extensiones, la libreta se llena de flechas.',
        solucion: 'Cada servicio con lo que dura, y la agenda en el celu: ves qué hay hoy y mañana de un vistazo.',
      },
    ],
    demo: 'malva',
    nombre: 'Pestañas y cejas',
    clientas: true,
  },
  {
    ruta: 'estetica',
    rubro: 'estetica',
    titulo: 'Turnos online para centros de estética',
    descripcion:
      'La página de tu centro de estética, con turnos online, seña y reseñas de clientas que fueron de verdad. ' +
      'Creala gratis y probala 30 días, sin tarjeta.',
    h1: 'Turnos online para estética',
    bajada:
      'Retoque le da a tu centro de estética su propia página: tus clientas eligen el tratamiento, con quién y el horario, y ' +
      'dejan la seña. Vos te dedicás a atender.',
    tuLocal: 'tu centro de estética',
    profesional: 'profesional',
    entreTurnos: 'Lo que te come el tiempo entre turno y turno',
    problemas: [
      {
        titulo: 'El WhatsApp a toda hora',
        problema: 'Consultas de precio, de horarios y de disponibilidad: todo por mensaje, mientras atendés.',
        solucion: 'Tu página muestra cada tratamiento con su precio y lo que dura, y reservan solas en los horarios libres.',
      },
      {
        titulo: 'La que no viene',
        problema: 'Una limpieza facial es una hora de cabina. Si no viene, esa hora no vuelve.',
        solucion: 'Pedí una seña al reservar, para que el turno se tome en serio. Y anotá quién no vino, así lo tenés registrado.',
      },
      {
        titulo: 'Varias profesionales, una sola libreta',
        problema: 'Cada una con sus días, y los turnos se pisan.',
        solucion: 'Cada profesional con sus horarios: el sistema no deja reservar dos turnos con la misma persona a la misma hora.',
      },
    ],
    demo: 'malva',
    nombre: 'Estética',
    clientas: true,
  },
]

export function enfoqueDe(ruta: string): EnfoqueDelProducto | null {
  return RUBROS_DEL_PRODUCTO.find((r) => r.ruta === ruta) ?? null
}

/** Las dos demos del producto, para mostrarlas. */
export const DEMOS = {
  roble: {
    slug: 'roble',
    nombre: 'Roble',
    que: 'una barbería de muestra',
    detalle: 'Cortes y barba, con tres barberos.',
    imagen: '/producto/roble-celu.webp',
    alt: 'La página de Roble, la barbería de muestra, en un celular',
  },
  malva: {
    slug: 'malva',
    nombre: 'Malva',
    que: 'un estudio de estética de muestra',
    detalle: 'Uñas, pestañas y faciales, con tres profesionales.',
    imagen: '/producto/malva-celu.webp',
    alt: 'La página de Malva, el estudio de estética de muestra, en un celular',
  },
} as const
