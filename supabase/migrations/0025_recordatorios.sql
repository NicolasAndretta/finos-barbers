-- 0025_recordatorios.sql — El local le recuerda el turno a cada cliente por WhatsApp.
--
-- Lo que más baja los turnos perdidos es recordarlos el día antes. En una
-- barbería eso hoy se hace a mano, desde el celu del dueño, buscando a cada
-- cliente. El panel arma la lista de los turnos del próximo día con turnos, con
-- un botón de WhatsApp por cliente y el mensaje ya escrito.
--
-- Acá se guarda que ya se le recordó (para no mandarlo dos veces, y para que
-- lo vea cualquiera del local, desde cualquier celu). El recordatorio automático
-- por mail (cuando esté el dominio) va a usar su propia marca.
--
-- QUÉ HACE
--   1. turnos.recordado_at: cuándo el local le recordó el turno al cliente.
--   2. marcar_recordado(turno, si): la pone (o la saca, si se tocó sin querer).
--      Solo quien opera el local, en un turno que no esté cancelado.
--
-- Cuándo se corre: ANTES de publicar el código de la rama retoque/recordatorios.
-- El código de antes no la usa: correrla antes no rompe nada.
--
-- No borra ni cambia datos. Es idempotente. No toca nada de la web de 369.

alter table public.turnos add column if not exists recordado_at timestamptz;

comment on column public.turnos.recordado_at is
  'Cuándo el local le recordó el turno al cliente por WhatsApp (desde el panel). Vacío: no se lo recordó.';

create or replace function public.marcar_recordado(p_turno uuid, p_recordado boolean)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_cuando timestamptz;
begin
  select id, local_id, estado into t
    from public.turnos where id = p_turno for update;
  if not found or not public.puede_operar_privado(t.local_id) then
    raise exception 'No tenés permiso para cambiar este turno.' using errcode = '42501';
  end if;

  if coalesce(p_recordado, true) then
    if t.estado = 'cancelado' then
      raise exception 'El turno está cancelado.';
    end if;
    update public.turnos set recordado_at = coalesce(recordado_at, now())
     where id = p_turno
    returning recordado_at into v_cuando;
  else
    update public.turnos set recordado_at = null where id = p_turno;
  end if;
  return v_cuando;
end;
$$;

revoke all on function public.marcar_recordado(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.marcar_recordado(uuid, boolean) to authenticated, service_role;
