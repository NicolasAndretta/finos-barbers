-- 0028_alta_sola.sql — El alta sola del local, los nombres reservados, la pausa y los pagos
-- (14/12/2026).
--
-- Hasta acá un local lo creaba solo el equipo, desde /plataforma/nuevo (crear_local, 0014), y
-- se activaba a mano (activar_local, 0026). Desde acá, además, alguien que llega por Google se
-- da de alta solo: crea su cuenta (con el mail confirmado), carga su local y su página queda
-- andando, con los 30 días gratis desde ese momento. /plataforma/nuevo sigue igual.
--
-- Y lo decidido el 13/12 sobre cómo paga el local: 30 días gratis, aviso a los 25, y si a los
-- 35 no pagó, la página se pausa sin borrar nada y vuelve apenas paga.
--
-- QUÉ HACE
--   1. Los nombres reservados: los de siempre, las páginas nuevas (/empezar, /para/...) y los
--      que se confunden con el sistema o con la marca (retoque, andmar, cuenta, pagos...). Si
--      algún local ya usa uno, la migración se frena y lo dice.
--   2. locales.origen: 'equipo' (lo creó el equipo, como hasta hoy) o 'alta' (se dio de alta
--      solo).
--   3. revisar_direccion(slug): si una dirección está libre, ocupada, reservada o mal escrita.
--      La usa el alta para avisar mientras se escribe. Solo el servidor.
--   4. alta_de_local(...): crea el local ACTIVO, con la plantilla de su rubro, el horario de
--      base, el dueño como primer profesional y los 30 días gratis. Solo el servidor (que antes
--      frena a los robots); acá adentro se revisa todo otra vez: el mail confirmado, que no sea
--      una cuenta del equipo, un local por cuenta y un tope de altas por día.
--   5. La pausa: locales.pausa_motivo ('pago' o 'revision') y pausado_en. pausar_local (solo el
--      admin). Al volver a activo, el motivo se borra solo.
--   6. Los pagos: locales.pagado_hasta y la tabla pagos_de_locales. registrar_pago_local (solo
--      el admin): anota el pago, corre la fecha y, si el local estaba pausado por falta de
--      pago, lo vuelve a activar ("vuelve apenas paga"). pagos_del_local: la lista.
--   7. cobro_del_local(local): lo que el dueño ve de su cobro en su panel.
--   8. La guardia de locales: el origen, la pausa y pagado_hasta no se cambian desde el
--      navegador (como el estado y el plan).
--   9. resumen_de_locales (la lista de la plataforma): suma el origen, la pausa, pagado_hasta,
--      el último pago y el WhatsApp del local (para avisarle).
--
-- Cuándo se corre: ANTES de publicar el código de la rama retoque/alta-sola (el código nuevo
-- llama a estas funciones). El código de antes no las usa: correrla antes no rompe nada.
--
-- No borra ni cambia datos (suma columnas con su valor por defecto, una tabla vacía y
-- funciones). Es idempotente. No toca nada de la web de 369.


-- ════════════════════════════════════════════════════════════════════════════
-- 1) LOS NOMBRES RESERVADOS
-- ════════════════════════════════════════════════════════════════════════════
-- La lista se escribe una sola vez, acá: con ella se revisa que ningún local la use y se arma
-- la regla. revisar_direccion (abajo) no la copia: prueba la regla misma.
do $nombres$
declare
  v_reservadas text[] := array[
    -- de la plataforma (0008)
    'login', 'register', 'registro', 'recuperar', 'restablecer', 'auth', 'api',
    'plataforma', 'producto', 'precios', 'ayuda', 'soporte', 'app', 'www',
    'icon', 'apple-icon', 'manifest', 'robots', 'sitemap', 'favicon',
    -- de la página del producto (0018)
    'terminos', 'privacidad', 'arrepentimiento', 'baja',
    -- páginas del panel de la plataforma (0019)
    'solicitudes', 'diag-ip', 'nuevo',
    -- de la demo vieja (redirigen a /roble/...)
    'admin', 'barbero', 'dashboard', 'reservar', 'turnos', 'tienda', 'checkout',
    -- el alta sola y las páginas de cada rubro (0028)
    'empezar', 'para', 'opengraph-image', 'twitter-image',
    -- se confunden con el sistema o con la marca (0028)
    'retoque', 'andmar', 'andmar-studio', 'demo', 'muestra', 'muestras', 'plan', 'planes',
    'contacto', 'cuenta', 'mi-cuenta', 'perfil', 'pago', 'pagos', 'cobros', 'equipo',
    'administrador', 'administracion', 'oficial', 'seguridad', 'legal', 'blog', 'novedades',
    'alta', 'bienvenida', 'ingresar', 'entrar', 'salir', 'logout', 'signup', 'signin',
    'static', 'assets', 'public', 'status', 'health', 'webhook', 'callback',
    'mi-turno', 'reserva-lista', 'local', 'locales', 'turno', 'reserva', 'reservas',
    'test', 'prueba', 'null', 'undefined'
  ];
  v_slug text;
begin
  select l.slug into v_slug from public.locales l where l.slug = any (v_reservadas) limit 1;
  if v_slug is not null then
    raise exception 'El local "%" usa una dirección que ahora queda reservada para la plataforma: renombralo antes de correr esta migración.', v_slug;
  end if;

  alter table public.locales drop constraint if exists locales_slug_no_reservado;
  execute format('alter table public.locales add constraint locales_slug_no_reservado check (slug <> all (%L::text[]))', v_reservadas);
end $nombres$;


-- ════════════════════════════════════════════════════════════════════════════
-- 2) DE DÓNDE SALIÓ CADA LOCAL
-- ════════════════════════════════════════════════════════════════════════════
alter table public.locales add column if not exists origen text not null default 'equipo';
alter table public.locales drop constraint if exists locales_origen_check;
alter table public.locales add constraint locales_origen_check check (origen in ('equipo', 'alta'));
create index if not exists locales_origen_idx on public.locales (origen, created_at);

comment on column public.locales.origen is
  'equipo: lo creó el equipo desde la plataforma (crear_local). alta: se dio de alta solo desde /empezar (alta_de_local, 0028).';


-- ════════════════════════════════════════════════════════════════════════════
-- 3) ¿ESTÁ LIBRE ESTA DIRECCIÓN?
-- ════════════════════════════════════════════════════════════════════════════
-- Devuelve: libre · ocupada (ya es de otro local, aunque esté archivado) · reservada (es de la
-- plataforma) · parecida (empieza con el nombre del producto o de la marca) · formato.
--
-- Para no copiar la lista de reservadas, prueba la regla de verdad: intenta crear un local con
-- esa dirección y lo deshace siempre (un bloque con su propio "rollback"). Si lo frena una
-- regla, dice cuál.
create or replace function public.revisar_direccion(p_slug text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_regla text;
begin
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) not between 2 and 40 then
    return 'formato';
  end if;
  if v_slug ~ '^(retoque|andmar)(-|$)' then
    return 'parecida';
  end if;
  begin
    insert into public.locales (slug, nombre) values (v_slug, 'Prueba de dirección');
    -- Llegó hasta acá: está libre. Se deshace con un error propio.
    raise exception using errcode = 'RT900';
  exception
    when sqlstate 'RT900' then
      return 'libre';
    when unique_violation then
      return 'ocupada';
    when check_violation then
      get stacked diagnostics v_regla = constraint_name;
      return case when v_regla = 'locales_slug_no_reservado' then 'reservada' else 'formato' end;
  end;
end;
$$;

revoke all on function public.revisar_direccion(text) from public, anon, authenticated, service_role;
grant execute on function public.revisar_direccion(text) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 4) EL ALTA SOLA
-- ════════════════════════════════════════════════════════════════════════════
-- La llama solo el servidor de la app, con la cuenta de la sesión (p_usuario): así el tope por
-- conexión de la app no se puede saltear llamándola a mano. Acá adentro se revisa todo otra vez.
--
-- p_datos: { whatsapp, direccion, ciudad } (los tres obligatorios).
-- p_servicios: la plantilla del rubro (src/lib/plantillas.ts), [{ nombre, descripcion, precio,
--   duracion }]. Viene de la app, como en crear_local: el dueño la cambia después desde su panel.
create or replace function public.alta_de_local(
  p_usuario uuid, p_nombre text, p_slug text, p_rubro text, p_plan text,
  p_datos jsonb, p_servicios jsonb
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  -- El tope de altas solas por día, de todos juntos: si un robot pasa los otros frenos, no
  -- llena la base. Con más altas de verdad que esto, se sube acá.
  c_altas_por_dia constant integer := 20;
  v_nombre    text := btrim(coalesce(p_nombre, ''));
  v_slug      text := lower(btrim(coalesce(p_slug, '')));
  v_whatsapp  text := regexp_replace(coalesce(p_datos ->> 'whatsapp', ''), '\D', '', 'g');
  v_direccion text := btrim(coalesce(p_datos ->> 'direccion', ''));
  v_ciudad    text := btrim(coalesce(p_datos ->> 'ciudad', ''));
  v_confirmado timestamptz;
  v_perfil    record;
  v_id        uuid;
  v_gratis    date;
  v_regla     text;
  s           jsonb;
  v_precio    numeric;
  v_duracion  integer;
begin
  if p_usuario is null then
    raise exception 'Para crear tu local, primero entrá con tu cuenta.';
  end if;
  -- Un alta a la vez por cuenta: si toca dos veces el botón, la segunda espera y ve que ya
  -- tiene su local.
  perform pg_advisory_xact_lock(hashtextextended('alta_de_local:' || p_usuario::text, 0));

  select u.email_confirmed_at into v_confirmado from auth.users u where u.id = p_usuario;
  if not found then
    raise exception 'Esa cuenta no existe.';
  end if;
  if v_confirmado is null then
    raise exception 'Confirmá tu mail antes de crear tu local: buscá el mail que te mandamos (mirá también en spam).';
  end if;
  select p.nombre, p.apellido into v_perfil from public.profiles p where p.id = p_usuario;
  if not found then
    raise exception 'Esa cuenta no existe.';
  end if;
  if exists (select 1 from public.equipo e where e.user_id = p_usuario) then
    raise exception 'Una cuenta del equipo de la plataforma no puede ser dueña de un local: creá la muestra desde la plataforma.';
  end if;
  if exists (select 1 from public.membresias m where m.user_id = p_usuario and m.rol = 'dueno') then
    raise exception 'Tu cuenta ya tiene un local. Para sumar otro, escribinos.';
  end if;
  if (select count(*) from public.locales l
       where l.origen = 'alta' and l.created_at > now() - interval '24 hours') >= c_altas_por_dia then
    raise exception 'Hoy entraron muchas altas juntas. Probá de nuevo mañana, o escribinos y te la armamos nosotros.';
  end if;

  if char_length(v_nombre) not between 2 and 80 then
    raise exception 'El nombre del local tiene que tener entre 2 y 80 letras.';
  end if;
  if p_rubro is null or p_rubro not in ('barberia', 'unas', 'pestanas', 'peluqueria', 'estetica') then
    raise exception 'Elegí el rubro de tu local.';
  end if;
  if p_plan is null or not exists (select 1 from public.planes pl where pl.codigo = p_plan) then
    raise exception 'Elegí con qué plan arrancás.';
  end if;
  if v_slug ~ '^(retoque|andmar)(-|$)' then
    raise exception 'La dirección web "%" se confunde con la de Retoque: elegí otra.', v_slug;
  end if;
  if v_whatsapp !~ '^[0-9]{11,15}$' then
    raise exception 'Revisá el WhatsApp: va con el código de área (ej.: 11 2345 6789).';
  end if;
  if char_length(v_direccion) not between 3 and 120 then
    raise exception 'Poné la dirección del local (calle y número).';
  end if;
  if char_length(v_ciudad) not between 2 and 80 then
    raise exception 'Poné el barrio o la localidad.';
  end if;
  if jsonb_typeof(coalesce(p_servicios, '[]')) <> 'array' or jsonb_array_length(coalesce(p_servicios, '[]')) not between 1 and 30 then
    raise exception 'La plantilla llegó con un formato inválido.';
  end if;

  -- 30 días gratis desde hoy, en la hora de Buenos Aires (la zona de todos los locales nuevos).
  v_gratis := (now() at time zone 'America/Argentina/Buenos_Aires')::date + 30;

  begin
    -- Sin seña (sena_porcentaje 0): todavía no cargó un alias ni conectó Mercado Pago, así que el
    -- cliente no tendría cómo pagarla y cada turno quedaría pendiente. La prende desde su panel.
    insert into public.locales (slug, nombre, rubro, estado, plan, origen, creado_por, activado_por,
                                activado_en, gratis_hasta, muestra_hasta, whatsapp, direccion, ciudad,
                                sena_porcentaje)
    values (v_slug, v_nombre, p_rubro, 'activo', p_plan, 'alta', p_usuario, p_usuario,
            now(), v_gratis, null, v_whatsapp, left(v_direccion, 120), left(v_ciudad, 80),
            0)
    returning id into v_id;
  exception
    when unique_violation then
      raise exception 'La dirección web "%" ya es de otro local: elegí otra.', v_slug;
    when check_violation then
      get stacked diagnostics v_regla = constraint_name;
      if v_regla = 'locales_slug_no_reservado' then
        raise exception 'La dirección web "%" está reservada para la plataforma: elegí otra.', v_slug;
      elsif v_regla = 'locales_slug_formato' then
        raise exception 'La dirección web va en minúsculas, números y guiones (entre 2 y 40).';
      end if;
      raise;
  end;

  -- Los servicios de la plantilla del rubro (como en crear_local).
  for s in select * from jsonb_array_elements(p_servicios) loop
    begin
      v_precio := (s ->> 'precio')::numeric;
      v_duracion := (s ->> 'duracion')::integer;
    exception when others then
      raise exception 'Un servicio de la plantilla tiene un precio o una duración inválida.';
    end;
    if btrim(coalesce(s ->> 'nombre', '')) = '' or v_precio is null or v_precio < 0
       or v_duracion is null or v_duracion not between 5 and 600 then
      raise exception 'Un servicio de la plantilla está incompleto.';
    end if;
    insert into public.servicios (local_id, nombre, descripcion, precio, duracion_minutos)
    values (v_id, left(btrim(s ->> 'nombre'), 80), left(btrim(coalesce(s ->> 'descripcion', '')), 300), v_precio, v_duracion);
  end loop;

  -- El dueño es el primer profesional: así la reserva anda desde el primer minuto. Suma más
  -- desde su panel (hasta lo que permita su plan).
  insert into public.barberos (local_id, nombre, apellido)
  values (v_id,
          coalesce(nullif(left(btrim(coalesce(v_perfil.nombre, '')), 60), ''), 'Profesional'),
          left(btrim(coalesce(v_perfil.apellido, '')), 60));

  -- El horario de base: lunes (1) a sábado (6), de 10 a 20 (el de crear_local).
  insert into public.horarios (local_id, barbero_id, dia_semana, desde, hasta)
  select v_id, null, d, '10:00', '20:00' from generate_series(1, 6) as d;

  insert into public.membresias (user_id, local_id, rol) values (p_usuario, v_id, 'dueno');

  return jsonb_build_object('id', v_id, 'slug', v_slug, 'gratis_hasta', v_gratis);
end;
$$;

revoke all on function public.alta_de_local(uuid, text, text, text, text, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.alta_de_local(uuid, text, text, text, text, jsonb, jsonb) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 5) LA PAUSA
-- ════════════════════════════════════════════════════════════════════════════
-- Un local pausado es un local "suspendido" (0014) con su motivo:
--   pago     → no pagó a tiempo. Vuelve solo apenas se registra el pago.
--   revision → lo pausó el admin para revisarlo (por ejemplo, un alta trucha).
-- El público ve el mismo aviso en los dos casos (no se cuenta por qué); el dueño, en su panel,
-- ve el motivo y qué hacer. No se borra nada: turnos, clientes y caja quedan como estaban.
alter table public.locales add column if not exists pausa_motivo text;
alter table public.locales add column if not exists pausado_en timestamptz;
alter table public.locales drop constraint if exists locales_pausa_motivo_check;
alter table public.locales add constraint locales_pausa_motivo_check
  check (pausa_motivo is null or pausa_motivo in ('pago', 'revision'));

comment on column public.locales.pausa_motivo is
  'Por qué está pausado (suspendido): pago (no pagó a tiempo; vuelve solo al registrar el pago) o revision (lo pausó el admin). Vacío si no está pausado.';

-- Lo mantiene la base, venga de donde venga el cambio de estado: al pausar, la fecha (y
-- "revision" si nadie dijo el motivo, por ejemplo desde cambiar_estado_local); al volver, se
-- borra todo.
create or replace function public.fecha_de_la_pausa()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.estado = 'suspendido' then
    if old.estado is distinct from 'suspendido' then
      new.pausado_en := coalesce(new.pausado_en, now());
      new.pausa_motivo := coalesce(new.pausa_motivo, 'revision');
    end if;
  else
    new.pausa_motivo := null;
    new.pausado_en := null;
  end if;
  return new;
end;
$$;

-- Es de un disparador: nadie la llama desde afuera.
revoke all on function public.fecha_de_la_pausa() from public, anon, authenticated;

drop trigger if exists locales_fecha_de_la_pausa on public.locales;
create trigger locales_fecha_de_la_pausa
  before update of estado on public.locales
  for each row execute function public.fecha_de_la_pausa();

-- Pausar un local activo: solo el admin (es cortarle la página a alguien).
create or replace function public.pausar_local(p_local uuid, p_motivo text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_estado text;
begin
  if not public.es_equipo(array['admin']) then
    raise exception 'Pausar un local lo hace solo el admin.' using errcode = '42501';
  end if;
  if p_motivo is null or p_motivo not in ('pago', 'revision') then
    raise exception 'Decí por qué se pausa: por el pago o para revisarlo.';
  end if;
  select l.estado into v_estado from public.locales l where l.id = p_local for update;
  if not found then
    raise exception 'Ese local no existe.';
  end if;
  if v_estado = 'suspendido' then
    -- Ya estaba pausado: solo cambia el motivo.
    update public.locales set pausa_motivo = p_motivo where id = p_local;
    return 'suspendido';
  end if;
  if v_estado <> 'activo' then
    raise exception 'Solo se pausa un local activo.';
  end if;
  update public.locales
     set estado = 'suspendido', pausa_motivo = p_motivo, pausado_en = now()
   where id = p_local;
  return 'suspendido';
end;
$$;

revoke all on function public.pausar_local(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.pausar_local(uuid, text) to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 6) LOS PAGOS
-- ════════════════════════════════════════════════════════════════════════════
-- Hasta qué día (incluido) está pago el plan. Vacío: todavía no pagó nunca (rige gratis_hasta).
alter table public.locales add column if not exists pagado_hasta date;

comment on column public.locales.pagado_hasta is
  'Hasta qué día (incluido) está pago el plan. Lo corre registrar_pago_local. Vacío: nunca pagó (rige gratis_hasta).';

-- Cada pago que anota el admin. Nadie la lee ni la escribe directo: todo por las funciones.
create table if not exists public.pagos_de_locales (
  id             uuid primary key default gen_random_uuid(),
  local_id       uuid not null references public.locales (id) on delete restrict,
  monto          integer not null,
  medio          text not null,
  meses          integer not null,
  desde          date not null,
  hasta          date not null,
  nota           text,
  registrado_por uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint pagos_de_locales_monto_check check (monto between 0 and 100000000),
  constraint pagos_de_locales_medio_check check (medio in ('transferencia', 'mercadopago', 'efectivo', 'otro')),
  constraint pagos_de_locales_meses_check check (meses between 1 and 12),
  constraint pagos_de_locales_periodo_check check (hasta >= desde)
);

comment on table public.pagos_de_locales is
  'Lo que cada local le paga a Retoque por su plan (transferencia o link de Mercado Pago). Lo anota el admin con registrar_pago_local.';

create index if not exists pagos_de_locales_local_idx on public.pagos_de_locales (local_id, created_at desc);

alter table public.pagos_de_locales enable row level security;
-- Sin políticas a propósito: solo por las funciones (y el servidor, para las copias).
revoke all on table public.pagos_de_locales from public, anon, authenticated, service_role;
grant all on table public.pagos_de_locales to service_role;

-- Anota un pago. El período arranca el día después de lo que ya estaba cubierto (los días de
-- gracia después de vencer se usaron, así que se cuentan). Si el local estaba pausado por no
-- pagar, arranca hoy (los días pausados no se cobran) y el local vuelve a andar.
create or replace function public.registrar_pago_local(
  p_local uuid, p_meses integer, p_monto integer, p_medio text, p_nota text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_local record;
  v_hoy   date;
  v_cubre date;
  v_desde date;
  v_hasta date;
  v_vuelve boolean := false;
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  if not public.es_equipo(array['admin']) then
    raise exception 'Los pagos los anota solo el admin.' using errcode = '42501';
  end if;
  if p_meses is null or p_meses not between 1 and 12 then
    raise exception 'Los meses van de 1 a 12.';
  end if;
  if p_monto is null or p_monto not between 0 and 100000000 then
    raise exception 'Revisá el monto.';
  end if;
  if p_medio is null or p_medio not in ('transferencia', 'mercadopago', 'efectivo', 'otro') then
    raise exception 'Elegí cómo pagó.';
  end if;
  if char_length(coalesce(v_nota, '')) > 300 then
    raise exception 'La nota es demasiado larga (hasta 300 letras).';
  end if;

  select l.estado, l.pausa_motivo, l.gratis_hasta, l.pagado_hasta, l.zona_horaria into v_local
    from public.locales l where l.id = p_local for update;
  if not found then
    raise exception 'Ese local no existe.';
  end if;
  if v_local.estado not in ('activo', 'suspendido') then
    raise exception 'Los pagos se anotan en un local activo o pausado.';
  end if;

  v_hoy := (now() at time zone coalesce(v_local.zona_horaria, 'America/Argentina/Buenos_Aires'))::date;
  v_cubre := coalesce(v_local.pagado_hasta, v_local.gratis_hasta);
  if v_cubre is null then
    v_desde := v_hoy;
  elsif v_local.estado = 'suspendido' and v_local.pausa_motivo = 'pago' then
    v_desde := greatest(v_cubre + 1, v_hoy);
  else
    v_desde := v_cubre + 1;
  end if;
  v_hasta := (v_desde + make_interval(months => p_meses))::date - 1;

  insert into public.pagos_de_locales (local_id, monto, medio, meses, desde, hasta, nota, registrado_por)
  values (p_local, p_monto, p_medio, p_meses, v_desde, v_hasta, v_nota, auth.uid());

  update public.locales set pagado_hasta = v_hasta where id = p_local;

  -- Vuelve apenas paga: si estaba pausado por el pago, se reactiva. Si lo pausó el admin para
  -- revisarlo, sigue pausado hasta que él lo reactive.
  if v_local.estado = 'suspendido' and v_local.pausa_motivo = 'pago' then
    update public.locales set estado = 'activo' where id = p_local;
    v_vuelve := true;
  end if;

  return jsonb_build_object('desde', v_desde, 'hasta', v_hasta, 'reactivado', v_vuelve);
end;
$$;

revoke all on function public.registrar_pago_local(uuid, integer, integer, text, text) from public, anon, authenticated, service_role;
grant execute on function public.registrar_pago_local(uuid, integer, integer, text, text) to authenticated, service_role;

-- Los pagos de un local, del más nuevo al más viejo. Solo el admin; para el resto, vacía.
create or replace function public.pagos_del_local(p_local uuid)
returns table (id uuid, monto integer, medio text, meses integer, desde date, hasta date,
               nota text, registrado_por text, creado timestamptz)
language sql stable security definer set search_path = ''
as $$
  select pg.id, pg.monto, pg.medio, pg.meses, pg.desde, pg.hasta, pg.nota,
         nullif(btrim(concat_ws(' ', p.nombre, p.apellido)), ''), pg.created_at
    from public.pagos_de_locales pg
    left join public.profiles p on p.id = pg.registrado_por
   where pg.local_id = p_local and public.es_equipo(array['admin'])
   order by pg.created_at desc
   limit 60;
$$;

revoke all on function public.pagos_del_local(uuid) from public, anon, authenticated, service_role;
grant execute on function public.pagos_del_local(uuid) to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 7) LO QUE EL DUEÑO VE DE SU COBRO
-- ════════════════════════════════════════════════════════════════════════════
-- Para el aviso de su panel: hasta cuándo es gratis o está pago, el plan y su precio, y si está
-- pausado, por qué. Quien administra el local (el dueño, el admin) y el equipo; para el resto,
-- vacía.
create or replace function public.cobro_del_local(p_local uuid)
returns table (estado text, origen text, plan text, plan_nombre text, precio_ars integer,
               gratis_hasta date, pagado_hasta date, pausa_motivo text, hoy date)
language sql stable security definer set search_path = ''
as $$
  select l.estado, l.origen, l.plan, pl.nombre, pl.precio_ars, l.gratis_hasta, l.pagado_hasta,
         l.pausa_motivo,
         (now() at time zone coalesce(l.zona_horaria, 'America/Argentina/Buenos_Aires'))::date
    from public.locales l
    join public.planes pl on pl.codigo = l.plan
   where l.id = p_local and (public.puede_administrar(p_local) or public.es_equipo());
$$;

revoke all on function public.cobro_del_local(uuid) from public, anon, authenticated, service_role;
grant execute on function public.cobro_del_local(uuid) to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 8) LA GUARDIA DE LOCALES
-- ════════════════════════════════════════════════════════════════════════════
-- Igual que en la 0026, más el origen, la pausa y pagado_hasta: los cambian solo las funciones.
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
     or new.origen is distinct from old.origen
     or new.pausa_motivo is distinct from old.pausa_motivo
     or new.pausado_en is distinct from old.pausado_en
     or new.pagado_hasta is distinct from old.pagado_hasta
     or new.created_at is distinct from old.created_at then
    raise exception 'El estado, el plan, los pagos y el registro de alta de un local se cambian solo desde la plataforma.'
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
-- 9) LA LISTA DE LA PLATAFORMA
-- ════════════════════════════════════════════════════════════════════════════
-- Igual que en la 0026, más: el origen, la pausa, pagado_hasta, el último pago (solo el admin)
-- y el WhatsApp del local (es público: está en su página). gratis_hasta también en un local
-- pausado. Se borra antes de crearla porque cambia lo que devuelve.
drop function if exists public.resumen_de_locales();
create function public.resumen_de_locales()
returns table (
  id uuid, slug text, nombre text, estado text, rubro text,
  creado_en timestamptz, creado_por text, activado_en timestamptz,
  servicios integer, profesionales integer, tramos_horario integer,
  tiene_whatsapp boolean, tiene_direccion boolean,
  duenos integer, duenos_detalle jsonb, mp_conectado boolean, turnos_de_prueba integer,
  muestra_hasta timestamptz, plan text, gratis_hasta date,
  origen text, pausa_motivo text, pausado_en timestamptz, pagado_hasta date,
  ultimo_pago jsonb, whatsapp text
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
         case when l.estado in ('activo', 'suspendido') then l.gratis_hasta end,
         l.origen,
         l.pausa_motivo,
         l.pausado_en,
         l.pagado_hasta,
         case when public.es_equipo(array['admin']) then
           (select jsonb_build_object('monto', pg.monto, 'medio', pg.medio, 'meses', pg.meses,
                                      'hasta', pg.hasta, 'creado', pg.created_at)
              from public.pagos_de_locales pg
             where pg.local_id = l.id
             order by pg.created_at desc
             limit 1)
         end,
         l.whatsapp
    from public.locales l
    left join public.profiles pc on pc.id = l.creado_por
   where public.es_equipo()
   order by l.created_at desc;
$$;

revoke all on function public.resumen_de_locales() from public, anon, authenticated, service_role;
grant execute on function public.resumen_de_locales() to authenticated, service_role;
