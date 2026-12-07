# El pase de los recordatorios por WhatsApp

> Para Nico. Rama `retoque/recordatorios`. Sale de `retoque/arreglos-del-pase`: trae **también**
> los arreglos de la revisión del 06/12 ([`PASE-ARREGLOS-DEL-PASE.md`](./PASE-ARREGLOS-DEL-PASE.md)).
> Si ese pase todavía no se hizo, con este alcanza: publica las dos cosas juntas.
>
> **Tiempo:** 10 minutos, más el chequeo en el celu.

## 1. Para qué

Lo que más baja los turnos perdidos es recordarlos el día antes, y es lo primero que un dueño espera
de un sistema de turnos (decisión 8 del roadmap). El recordatorio automático por mail necesita el
dominio (sin dominio, el mail no le llega a nadie). Esto anda **hoy**, sin costo: es lo que el dueño
ya hace a mano desde su celu, pero con la lista armada y el mensaje escrito.

## 2. Qué trae

- **Panel → Inicio: "Recordatorios · turnos de mañana"**. La lista de los turnos del próximo día
  con turnos (un sábado, los del lunes; hasta 7 días), sin los cancelados.
- Cada cliente con su botón **"Recordar por WhatsApp"**: se abre el WhatsApp del local con el
  mensaje escrito y el número del cliente (con el 549). Lo manda el local; no sale nada solo.
  > ¡Hola Martín! Te recuerdo tu turno en Roble mañana a las 10:00 (Corte clásico con Beto).
  > Si no podés venir, avisame por acá. ¡Te esperamos!

  Si falta la seña, el mensaje lo dice. Nunca lleva el link del turno (es la llave del cliente).
- Queda anotado quién ya fue recordado ("✓ Recordado", "3 de 8 recordados"), y lo ve cualquiera del
  local desde cualquier celu. "Deshacer" por si se tocó sin querer. "Mandar de nuevo" si WhatsApp no
  se abrió.
- La ven el dueño y el equipo que opera el local (los mismos que ven los datos de los clientes).
- **Migración 0025:** la columna `recordado_at` del turno y la función `marcar_recordado`, que
  revisa el permiso.
- **De paso:** en el inicio del panel, un mail largo ya no se sale de la pantalla en un celu chico.
- **Prueba nueva:** `scripts/probar-recordatorios.mjs`. Ya corre en `npm run probar`.

## 3. Los pasos

**Antes:** copia de seguridad.
```
cd C:\Users\Usuario\Desktop\ANDRETTA-UNIVERSO\desarrollo-web\finos-barbers
node scripts/respaldar-base.mjs --env .env.produccion.local
```

1. La migración (antes de publicar; el código de antes no la usa, así que no rompe nada). En el
   SQL Editor de Supabase (proyecto de producción) pegando `supabase/migrations/0025_recordatorios.sql`,
   o desde la terminal:
   ```
   node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0025_recordatorios.sql
   ```
   Comprobarla (tiene que dar `true`):
   ```sql
   select to_regprocedure('public.marcar_recordado(uuid, boolean)') is not null as "0025";
   ```
2. Publicar: `git push origin retoque/recordatorios:main` (Hostinger deploya solo).

## 4. Revisar (en el celu)

- [ ] **Panel → Turnos → Nueva Reserva → Sin cuenta:** cargá un turno para **mañana** con tu nombre
      y **tu** WhatsApp.
- [ ] **Panel → Inicio:** aparece "Recordatorios · turnos de mañana" con ese turno. Tocá **"Recordar
      por WhatsApp"**: se abre **tu** chat con el mensaje escrito.
- [ ] Volvé al panel: dice "✓ Recordado". Recargá: sigue. Tocá "Deshacer" y vuelve el botón.
- [ ] Cancelá el turno de prueba (desde la lista de Turnos): ya no aparece en Inicio.
- [ ] Más todo lo de la lista de [`PASE-ARREGLOS-DEL-PASE.md`](./PASE-ARREGLOS-DEL-PASE.md) §4, si ese
      pase no se hizo antes.

## 5. Si algo sale mal

- **El inicio no muestra los recordatorios y no da error:** falta la `0025` (la lista se arma igual,
  pero el inicio la esconde si la base no contesta). Corréla.
- **Volver atrás:** publicar el `main` anterior. La `0025` puede quedar: solo agrega una columna y una
  función que el código viejo no usa.
