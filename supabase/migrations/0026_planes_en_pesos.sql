-- 0026_planes_en_pesos.sql — Los 4 planes, en pesos, y los 30 días gratis.
--
-- Decidido por Nico el 07/12/2026, con Delfi: Retoque sale a venderse en persona
-- con la muestra armada y 30 días gratis. Los planes pasan a ser 4, en pesos
-- (precio de lanzamiento), comparados uno por uno con AgendaPro: más baratos en
-- cada tamaño de barbería hasta 5 sillas, y el Premium más caro, a propósito,
-- porque trae más (la tienda y los profesionales sin límite).
--
-- QUÉ HACE
--   1. El plan Individual: 1 profesional, lo mismo que el Básico.
--   2. El precio de cada plan, en pesos (planes.precio_ars):
--        Individual $6.900 · Básico $13.900 · Pro $23.900 · Premium $59.900.
--      precio_usd queda (el código de antes lo lee) pero ya no se usa: se borra
--      en una migración posterior, cuando el código nuevo esté publicado.
--   3. locales.gratis_hasta: hasta cuándo un local activo no paga. Al activarlo,
--      30 días desde hoy (en la hora del local). Vacío: paga desde el principio
--      (o se activó antes de esta migración).
--   4. activar_local: igual que en la 0016, más los 30 días gratis.
--   5. La guardia de locales: gratis_hasta tampoco lo cambia un local desde
--      afuera (como el plan y el estado). El equipo lo cambia solo activando.
--   6. resumen_de_locales (la lista de la plataforma): suma gratis_hasta.
--
-- Cuándo se corre: ANTES de publicar el código de la rama retoque/planes-en-pesos
-- (el código nuevo lee precio_ars y gratis_hasta). El código de antes no los
-- usa: correrla antes no rompe nada.
--
-- No borra ni cambia datos (solo agrega un plan y los precios). Es idempotente.
-- No toca nada de la web de 369.


-- ════════════════════════════════════════════════════════════════════════════
-- 1) Y 2) LOS PLANES: EL INDIVIDUAL Y EL PRECIO EN PESOS
-- ════════════════════════════════════════════════════════════════════════════
-- La regla de los códigos venía escrita en la columna (0016). Se reemplaza por
-- una con nombre, que suma 'individual'.
do $codigos$
declare
  v_regla text;
begin
  for v_regla in
    select c.conname from pg_constraint c
     where c.conrelid = 'public.planes'::regclass and c.contype = 'c'
       and pg_get_constraintdef(c.oid) like '%codigo%'
  loop
    execute format('alter table public.planes drop constraint %I', v_regla);
  end loop;
end $codigos$;

alter table public.planes add constraint planes_codigo_check
  check (codigo in ('individual', 'basico', 'pro', 'premium'));

alter table public.planes add column if not exists precio_ars integer;
alter table public.planes alter column precio_usd drop not null;

comment on column public.planes.precio_ars is
  'Lo que cuesta por mes, en pesos (precio de lanzamiento, 07/12/2026). Se actualiza cada 6 meses.';
comment on column public.planes.precio_usd is
  'YA NO SE USA (desde la 0026 el precio es precio_ars). Queda para el código de antes; se borra después.';

-- El Individual va antes que el Básico (orden 0: el Básico, el Pro y el Premium
-- conservan el suyo).
insert into public.planes as p (codigo, nombre, orden, precio_usd, precio_ars, max_profesionales,
                                cuentas_profesionales, senas, resenas, reportes, tienda, finanzas, exportar)
values ('individual', 'Individual', 0, null, 6900,  1,    false, false, false, false, false, false, true),
       ('basico',     'Básico',     1, 19,   13900, 2,    false, false, false, false, false, false, true),
       ('pro',        'Pro',        2, 35,   23900, 5,    true,  true,  true,  true,  false, false, true),
       ('premium',    'Premium',    3, 59,   59900, null, true,  true,  true,  true,  true,  true,  true)
on conflict (codigo) do update
   set nombre = excluded.nombre, orden = excluded.orden, precio_ars = excluded.precio_ars,
       max_profesionales = excluded.max_profesionales,
       cuentas_profesionales = excluded.cuentas_profesionales, senas = excluded.senas,
       resenas = excluded.resenas, reportes = excluded.reportes, tienda = excluded.tienda,
       finanzas = excluded.finanzas, exportar = excluded.exportar;

alter table public.planes alter column precio_ars set not null;


-- ════════════════════════════════════════════════════════════════════════════
-- 3) LOS 30 DÍAS GRATIS
-- ════════════════════════════════════════════════════════════════════════════
alter table public.locales add column if not exists gratis_hasta date;

comment on column public.locales.gratis_hasta is
  'Hasta qué día (incluido) el local no paga el plan. Lo pone activar_local: 30 días. Vacío: paga desde que se activó.';


-- ════════════════════════════════════════════════════════════════════════════
-- 4) ACTIVAR, CON LOS 30 DÍAS GRATIS
-- ════════════════════════════════════════════════════════════════════════════
-- Igual que en la 0016, más gratis_hasta. La de un solo dato (0016) llama a
-- esta y no cambia.
create or replace function public.activar_local(p_local uuid, p_plan text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_estado text;
  v_zona text;
  v_gratis date;
  n_caja integer; n_pedidos integer; n_turnos integer; n_clientes integer; n_resenas integer;
begin
  if not public.es_equipo() then
    raise exception 'Solo el equipo de la plataforma activa locales.' using errcode = '42501';
  end if;
  select l.estado, l.zona_horaria into v_estado, v_zona from public.locales l where l.id = p_local for update;
  if not found then
    raise exception 'Ese local no existe.';
  end if;
  if v_estado <> 'demo' then
    raise exception 'Solo se activa un local que está en muestra.';
  end if;
  if not exists (select 1 from public.membresias m where m.local_id = p_local and m.rol = 'dueno') then
    raise exception 'Antes de activar, sumá al dueño: si no, nadie puede administrar el local.';
  end if;
  perform public.revisar_cambio_de_plan(p_local, p_plan);

  -- Lo de prueba. La caja primero (apunta a turnos y pedidos); los renglones
  -- de cada pedido se van con su pedido. Las reseñas de la muestra (cargadas a
  -- mano, o de turnos de prueba): en un local activo las dejan sus clientes.
  delete from public.transacciones where local_id = p_local;
  get diagnostics n_caja = row_count;
  delete from public.pedidos where local_id = p_local;
  get diagnostics n_pedidos = row_count;
  delete from public.resenas where local_id = p_local;
  get diagnostics n_resenas = row_count;
  delete from public.turnos where local_id = p_local;
  get diagnostics n_turnos = row_count;
  delete from public.membresias where local_id = p_local and rol = 'cliente';
  get diagnostics n_clientes = row_count;

  -- 30 días gratis desde hoy, en la hora del local.
  v_gratis := (now() at time zone coalesce(v_zona, 'America/Argentina/Buenos_Aires'))::date + 30;

  update public.locales
     set estado = 'activo', plan = p_plan, activado_por = auth.uid(), activado_en = now(),
         gratis_hasta = v_gratis
   where id = p_local;

  return jsonb_build_object('turnos', n_turnos, 'pedidos', n_pedidos, 'movimientos', n_caja,
                            'clientes', n_clientes, 'resenas', n_resenas, 'plan', p_plan,
                            'gratis_hasta', v_gratis);
end;
$$;

revoke all on function public.activar_local(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.activar_local(uuid, text) to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 5) LA GUARDIA DE LOCALES
-- ════════════════════════════════════════════════════════════════════════════
-- Igual que en la 0016, más gratis_hasta.
create or replace function public.guardia_locales()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.estado is distinct from old.estado
     or new.plan is distinct from old.plan
     or new.creado_por is distinct from old.creado_por
     or new.activado_por is distinct from old.activado_por
     or new.activado_en is distinct from old.activado_en
     or new.muestra_hasta is distinct from old.muestra_hasta
     or new.gratis_hasta is distinct from old.gratis_hasta
     or new.created_at is distinct from old.created_at then
    raise exception 'El estado, el plan y el registro de alta de un local se cambian solo desde la plataforma.'
      using errcode = '42501';
  end if;
  if new.slug is distinct from old.slug and not public.es_equipo(array['admin']) then
    raise exception 'La dirección web de un local la cambia solo el admin.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;


-- ════════════════════════════════════════════════════════════════════════════
-- 6) LA LISTA DE LA PLATAFORMA
-- ════════════════════════════════════════════════════════════════════════════
-- Igual que en la 0016, más gratis_hasta (solo en un local activo). Se borra
-- antes de crearla porque cambia lo que devuelve.
drop function if exists public.resumen_de_locales();
create function public.resumen_de_locales()
returns table (
  id uuid, slug text, nombre text, estado text, rubro text,
  creado_en timestamptz, creado_por text, activado_en timestamptz,
  servicios integer, profesionales integer, tramos_horario integer,
  tiene_whatsapp boolean, tiene_direccion boolean,
  duenos integer, duenos_detalle jsonb, mp_conectado boolean, turnos_de_prueba integer,
  muestra_hasta timestamptz, plan text, gratis_hasta date
)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.slug, l.nombre, l.estado, l.rubro,
         l.created_at, nullif(btrim(concat_ws(' ', pc.nombre, pc.apellido)), ''), l.activado_en,
         (select count(*)::integer from public.servicios s where s.local_id = l.id and s.activo),
         (select count(*)::integer from public.barberos b where b.local_id = l.id and b.activo),
         (select count(*)::integer from public.horarios h where h.local_id = l.id and h.barbero_id is null),
         coalesce(l.whatsapp, '') <> '', coalesce(l.direccion, '') <> '',
         (select count(*)::integer from public.membresias m where m.local_id = l.id and m.rol = 'dueno'),
         case when public.es_equipo(array['admin']) or l.estado = 'demo' then
           coalesce((select jsonb_agg(jsonb_build_object(
                              'id', p.id, 'email', p.email,
                              'nombre', btrim(concat_ws(' ', p.nombre, p.apellido)),
                              'entro', u.last_sign_in_at is not null) order by p.email)
                       from public.membresias m
                       join public.profiles p on p.id = m.user_id
                       left join auth.users u on u.id = m.user_id
                      where m.local_id = l.id and m.rol = 'dueno'), '[]'::jsonb)
         end,
         exists (select 1 from public.mp_conexion c where c.local_id = l.id),
         case when l.estado = 'demo' then
           (select count(*)::integer from public.turnos t where t.local_id = l.id)
         end,
         case when l.estado in ('demo', 'archivado') then l.muestra_hasta end,
         l.plan,
         case when l.estado = 'activo' then l.gratis_hasta end
    from public.locales l
    left join public.profiles pc on pc.id = l.creado_por
   where public.es_equipo()
   order by l.created_at desc;
$$;

revoke all on function public.resumen_de_locales() from public, anon, authenticated, service_role;
grant execute on function public.resumen_de_locales() to authenticated, service_role;
