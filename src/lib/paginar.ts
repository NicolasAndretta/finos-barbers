/**
 * src/lib/paginar.ts
 *
 * La API de la base (PostgREST) devuelve como mucho 1000 filas por pedido
 * (`max_rows`, igual en Supabase en la nube que en supabase/config.toml). Un
 * pedido sin tope no avisa que se cortó: trae las primeras 1000 y listo. Con un
 * local chico no se nota; con uno que tiene 50 turnos por día, en tres semanas
 * las listas empezaban a perder filas sin decir nada (03/12/2026).
 *
 * Para lo que tiene que venir entero (exportar, la lista de clientes, las
 * cuentas de la caja), se pide de a tramos hasta que no quede nada. La consulta
 * tiene que tener un orden fijo (que termine en una columna única, como el id):
 * si no, un tramo y el siguiente pueden repetir o saltear filas.
 */

type Respuesta<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

/**
 * Por pedido. Tiene que ser igual o menor que `max_rows` de la API (1000 en
 * Supabase): un tramo que vuelve con menos filas quiere decir "no hay más".
 */
const POR_PEDIDO = 1000

/**
 * Todas las filas de una consulta, de a tramos. `pedir(desde, hasta)` arma la
 * consulta con `.range(desde, hasta)`. Corta en `tope` filas para que un error
 * no se convierta en un bucle sin fin.
 */
export async function todasLasFilas<T>(pedir: (desde: number, hasta: number) => Respuesta<T>, tope = 100_000): Promise<T[]> {
  const filas: T[] = []
  while (filas.length < tope) {
    const { data, error } = await pedir(filas.length, filas.length + POR_PEDIDO - 1)
    if (error) throw new Error(error.message)
    filas.push(...(data ?? []))
    if (!data || data.length < POR_PEDIDO) break
  }
  return filas.slice(0, tope)
}
