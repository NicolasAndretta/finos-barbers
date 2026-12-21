/**
 * src/lib/rubros.ts
 *
 * Las palabras que cambian según el rubro del local. Una barbería tiene
 * "barberos"; un local de uñas, "manicuras". El resto del sistema (turnos,
 * seña, tienda) es igual para todos.
 *
 * El rubro lo guarda la base (`locales.rubro`, migración 0008). Si llega uno
 * desconocido, se usan las palabras de barbería, que es lo que había antes.
 */

export type Rubro = 'barberia' | 'unas' | 'pestanas' | 'peluqueria' | 'estetica'

export type Palabras = {
  /** Cómo se llama el tipo de negocio, para el logo y los títulos. */
  negocio: string
  /** Quien atiende, en singular y en plural (en minúscula). */
  profesional: string
  profesionales: string
  /** "la manicura", "una manicura": para no escribir "un manicura". */
  femenino: boolean
  /** Ejemplos para los formularios del panel, para que un local de uñas no vea "Corte clásico". */
  ejemploServicio: string
  ejemploEspecialidad: string
}

export const PALABRAS: Record<Rubro, Palabras> = {
  barberia:   { negocio: 'Barbería',   profesional: 'barbero',     profesionales: 'barberos',     femenino: false,
                ejemploServicio: 'Corte clásico',            ejemploEspecialidad: 'Cortes clásicos y barba' },
  unas:       { negocio: 'Uñas',       profesional: 'manicura',    profesionales: 'manicuras',    femenino: true,
                ejemploServicio: 'Esmaltado semipermanente', ejemploEspecialidad: 'Semipermanente y nail art' },
  pestanas:   { negocio: 'Pestañas',   profesional: 'profesional', profesionales: 'profesionales', femenino: false,
                ejemploServicio: 'Lifting de pestañas',      ejemploEspecialidad: 'Lifting y extensiones' },
  peluqueria: { negocio: 'Peluquería', profesional: 'peluquero',   profesionales: 'peluqueros',   femenino: false,
                ejemploServicio: 'Corte y brushing',         ejemploEspecialidad: 'Color y mechas' },
  estetica:   { negocio: 'Estética',   profesional: 'profesional', profesionales: 'profesionales', femenino: false,
                ejemploServicio: 'Limpieza facial',          ejemploEspecialidad: 'Limpieza facial y depilación' },
}

export function palabrasDe(rubro: string): Palabras {
  return PALABRAS[rubro as Rubro] ?? PALABRAS.barberia
}

/** "un barbero" · "una manicura" */
export function unProfesional(p: Palabras): string {
  return `${p.femenino ? 'una' : 'un'} ${p.profesional}`
}

/** "el barbero" · "la manicura" */
export function elProfesional(p: Palabras): string {
  return `${p.femenino ? 'la' : 'el'} ${p.profesional}`
}

/** "Nuevo barbero" · "Nueva manicura" */
export function nuevoProfesional(p: Palabras): string {
  return `${p.femenino ? 'Nueva' : 'Nuevo'} ${p.profesional}`
}

/** "barbero" → "Barbero" */
export function conMayuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}
