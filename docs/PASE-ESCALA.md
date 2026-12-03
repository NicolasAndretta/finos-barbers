# El pase de la escala: que Retoque aguante 100 locales

> Para Nico. Rama `escala/retoque`. Trae **todo** `pase/retoque-2` más lo de esta página: si el
> pase de Retoque 2 todavía no se hizo, se pueden hacer los dos juntos (§3).
>
> **Tiempo:** 15 minutos, más el chequeo en el celu.

## 1. El problema

La API de la base devuelve **como mucho 1000 filas por pedido** y **no avisa** cuando corta. Con un
local de prueba no se nota. Con uno real, sí:

| Pantalla | Qué pasaba | Cuándo |
|---|---|---|
| Panel → Turnos ("Todas las fechas", lo que abre de entrada) | Mostraba los 1000 turnos **más viejos**: los de hoy no aparecían | Un local con 50 turnos por día, a las **3 semanas** |
| Panel del barbero → Mi agenda | Igual, con los suyos: dejaba de ver los de hoy. Además mostraba los que ya pasaron como "próximos" | 10 turnos por día, a los **4 meses** |
| Caja → "Balance acumulado" y el gráfico de 6 meses | Sumaba solo los primeros 1000 movimientos: **el número daba mal** | 1000 movimientos (cada turno cobrado es uno) |
| Exportar turnos | El archivo traía los primeros 1000 | Igual |
| Clientes (panel del barbero y "Nueva reserva") | Faltaban clientes | 1000 turnos del barbero / 1000 clientes |
| Panel → Turnos → "Hoy" y "Esta semana" | Usaban la fecha del servidor (UTC): **después de las 21, "Hoy" era mañana** | Todos los días |

Y en la base, la tabla de turnos solo tenía índice por local. La regla que decide quién ve los datos
de cada cliente busca turnos **por persona**, en toda la tabla, una vez por cada cliente de la lista.
Con 100 locales y años de turnos, eso se pone lento en cada pantalla.

## 2. Qué trae

- **Panel → Turnos:** de entrada, **"Recientes y próximos"**: desde hace 2 semanas en adelante.
  Arriba de la lista dice desde qué fecha, con **"Ver un mes más atrás"**. Como mucho 500 turnos por
  vez; si hay más, lo avisa. "Hoy" y "Esta semana", en la hora del local.
- **Mi agenda (barbero):** de hoy en adelante, como dice la pantalla.
- **La caja:** las sumas las hace la base (función nueva `resumen_de_caja`). La pantalla trae solo
  los movimientos del mes que mirás.
- **Exportar y las listas de clientes:** se leen de a 1000 hasta traer todo.
- **Migración 0023:** cinco índices (turnos por local y fecha, por cliente, por profesional; caja
  por local y fecha; pedidos por persona) y la función de la caja.
- **Los desplegables en el iPhone:** en WebKit salían con fondo claro y letra blanca. Ahora usan el
  esquema oscuro (`globals.css`).
- **Prueba nueva:** `scripts/probar-escala.mjs` arma un local con 1504 turnos y 1300 movimientos y
  revisa cada pantalla. Ya corre en `npm run probar`.

## 3. Los pasos

**Antes:** copia de seguridad (`node scripts/respaldar-base.mjs --env .env.produccion.local`), en
un horario tranquilo.

### Si el pase de Retoque 2 YA está hecho

1. La migración (antes de publicar: el código nuevo la usa; el viejo no, así que no rompe nada):
   ```
   node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0023_escala.sql
   ```
2. Publicar: `escala/retoque` a `main` (Hostinger deploya solo).
3. Revisar que estén las variables en hPanel (Hostinger puede borrarlas en un redeploy).

### Si el pase de Retoque 2 NO está hecho (los dos juntos)

Seguí `docs/PASE-RETOQUE-2.md` con dos cambios:
1. En el paso de las migraciones, después de la `0021`, corré también la `0023`.
2. Publicá `escala/retoque` en vez de `pase/retoque-2`.
3. La `0022`, como siempre, **al final**, después de publicar.

## 4. Revisar (en el celu y en la compu)

- [ ] **Panel → Turnos** de Roble: abre en "Recientes y próximos" y arriba dice "Turnos desde el …".
      Tocá **"Ver un mes más atrás"**: la fecha retrocede un mes.
- [ ] Elegí **"Hoy"** (mejor si son más de las 21): salen los de hoy, no los de mañana.
- [ ] **Finanzas:** las cuatro tarjetas con números; cambiá de mes con las flechas y volvé.
- [ ] **Exportar turnos:** baja el archivo.
- [ ] Con la cuenta de un barbero: **Mi agenda** muestra solo de hoy en adelante.
- [ ] **En el iPhone:** los dos desplegables de arriba de Turnos se leen (fondo oscuro, letra clara).

## 5. Si algo sale mal

- **La caja dice error o queda vacía:** falta la `0023` (la función `resumen_de_caja`). Corréla.
- **Volver atrás:** publicar el `main` anterior. La `0023` puede quedar: solo agrega índices y una
  función que el código viejo no usa.
