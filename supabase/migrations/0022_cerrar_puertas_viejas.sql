-- 0022_cerrar_puertas_viejas.sql
-- ⚠️ SE CORRE DESPUÉS DE PUBLICAR EL CÓDIGO NUEVO (el de las 0020 y 0021).
--
-- Hasta acá, un cliente con cuenta reservaba y cancelaba escribiendo directo en
-- la tabla de turnos, con dos reglas de la 0007. Desde la 0020 y la 0021 eso
-- pasa por funciones, que son las que controlan lo que esas reglas no podían:
-- el tope de turnos por persona, que dos turnos no se pisen a medias, el plazo
-- para cancelar y qué pasa con la seña.
--
-- Mientras las dos reglas viejas sigan, alguien con una cuenta puede saltearse
-- esos controles llamando a la base a mano. Esta migración las borra.
--
-- Por qué va aparte: el código de antes las necesita. Si se borraran antes de
-- publicar el código nuevo, en ese rato nadie podría reservar ni cancelar.
-- El orden es: 0019, 0020 y 0021 → publicar → esta.
--
-- Lo que sigue igual: el cliente con cuenta ve sus turnos ("el cliente ve los
-- suyos"), y el local opera los de su local.
--
-- No borra datos. Es idempotente. No toca nada de la web de 369.

do $antes$
begin
  -- Si las funciones nuevas no están, borrar las reglas dejaría a todos sin
  -- poder reservar ni cancelar: mejor frenar acá.
  if to_regprocedure('public.reservar_turno(uuid, uuid, uuid, date, time, text, uuid, text, text, text, text)') is null
     or to_regprocedure('public.cancelar_turno_propio(uuid)') is null then
    raise exception 'Faltan las funciones de las migraciones 0020 y 0021: corré esas primero.';
  end if;
end $antes$;

drop policy if exists "turnos: el cliente reserva" on public.turnos;
drop policy if exists "turnos: el cliente cancela" on public.turnos;
