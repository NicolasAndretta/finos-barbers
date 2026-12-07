-- 0024_turnos_del_mostrador.sql — El local carga turnos de gente sin cuenta.
--
-- En una barbería casi todos los turnos entran por WhatsApp o en el mostrador.
-- Hasta acá, "Nueva reserva" en el panel solo dejaba elegir clientes con cuenta,
-- y la regla de la tabla (0020) pedía nombre, WhatsApp Y mail para un turno sin
-- cuenta. El que pide un turno por WhatsApp casi nunca deja su mail.
--
-- Ahora un turno sin cuenta necesita nombre y WhatsApp. El mail sigue siendo
-- obligatorio para reservar desde la web: lo exige reservar_turno (0020), que es
-- la única puerta que tiene el público. Directo en la tabla solo escribe quien
-- opera el local (la 0022 cerró las reglas viejas del cliente).
--
-- Sin mail no sale ningún mail (ni la confirmación ni la cancelación): el turno
-- igual tiene su link propio, que el local le manda por WhatsApp.
--
-- Cuándo se corre: ANTES de publicar el código de la rama
-- retoque/turno-sin-cuenta-panel. El código de antes no carga turnos sin cuenta:
-- correrla antes no rompe nada.
--
-- No borra ni cambia datos. Es idempotente. No toca nada de la web de 369.

alter table public.turnos drop constraint if exists turnos_cliente_identificado;
alter table public.turnos add constraint turnos_cliente_identificado
  check (cliente_id is not null or (cliente_nombre is not null and cliente_telefono is not null));
