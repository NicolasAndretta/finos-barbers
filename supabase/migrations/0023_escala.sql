-- 0023_escala.sql — Para que el sistema aguante 100 locales con años de turnos.
--
-- Con un local de prueba todo anda rápido. Con 100 locales y años de turnos,
-- dos cosas se rompían (análisis del 03/12/2026, docs/MULTITENANT.md):
--
-- 1) ÍNDICES. La tabla de turnos solo tenía índice por local. Lo que más se pide
--    es "los turnos de este local entre tal y tal fecha" (el panel, la agenda,
--    los reportes, exportar) y "los turnos de esta persona": esa la usa la regla
--    que decide quién ve los datos de quién (puede_ver_persona), una vez por cada
--    cliente que aparece en una lista. Sin índice, cada una recorre la tabla
--    entera de todos los locales. Igual con la caja (local + fecha) y los pedidos
--    de una persona.
--
-- 2) LAS CUENTAS DE LA CAJA. El "Balance acumulado" y el gráfico de seis meses
--    se calculaban en el navegador sumando TODOS los movimientos del local. La
--    API corta cada pedido en 1000 filas: pasado eso, el balance daba mal sin
--    avisar (y además viajaba la historia entera a un celular). Ahora la base
--    devuelve las sumas (resumen_de_caja) y la pantalla trae solo el mes.
--
-- Cuándo se corre: ANTES de publicar el código de la rama escala/retoque (el
-- código nuevo llama a resumen_de_caja). El código de antes no la usa: correrla
-- antes no rompe nada.
--
-- No borra ni cambia datos. Es idempotente. No toca nada de la web de 369
-- (crea índices en tablas compartidas, que a 369 solo le suman velocidad).
--
-- Los índices se crean sin CONCURRENTLY porque el script corre cada archivo en
-- una transacción. Con las tablas de hoy (miles de filas) tarda milisegundos;
-- mientras dura, se frenan las escrituras en esa tabla.


-- ════════════════════════════════════════════════════════════════════════════
-- 1) ÍNDICES
-- ════════════════════════════════════════════════════════════════════════════

-- Los turnos de un local entre dos fechas, ya ordenados (panel, agenda, reportes, exportar).
create index if not exists turnos_local_fecha_idx on public.turnos (local_id, fecha, hora);

-- Los turnos de una persona: puede_ver_persona, "mis turnos" del cliente.
create index if not exists turnos_cliente_idx on public.turnos (cliente_id, local_id) where cliente_id is not null;

-- La agenda de un profesional (la de "Mi agenda" y sus clientes). La de horarios
-- libres ya tiene el suyo (turnos_no_overlap_idx, solo turnos activos).
create index if not exists turnos_barbero_fecha_idx on public.turnos (barbero_id, fecha);

-- La caja de un local por fecha.
create index if not exists transacciones_local_fecha_idx on public.transacciones (local_id, fecha);

-- Los pedidos de una persona: también los mira puede_ver_persona.
create index if not exists pedidos_user_idx on public.pedidos (user_id);


-- ════════════════════════════════════════════════════════════════════════════
-- 2) LAS CUENTAS DE LA CAJA
-- ════════════════════════════════════════════════════════════════════════════
-- Ingresos y egresos por mes desde p_desde, y el balance de toda la historia.
-- La misma regla que la tabla: lo ve quien administra el local, y solo si el
-- plan trae la caja (si no, todo en cero, como la tabla, que no le muestra filas).
create or replace function public.resumen_de_caja(p_local uuid, p_desde date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_res jsonb;
begin
  if not public.puede_administrar(p_local) then
    raise exception 'La caja la ve quien administra el local.' using errcode = '42501';
  end if;
  if not public.plan_permite(p_local, 'finanzas') then
    return jsonb_build_object('acumulado', 0, 'por_mes', '[]'::jsonb);
  end if;

  select jsonb_build_object(
    'acumulado', coalesce((select sum(case when t.tipo = 'ingreso' then t.monto else -t.monto end)
                             from public.transacciones t where t.local_id = p_local), 0),
    'por_mes', coalesce((select jsonb_agg(x order by x->>'mes') from (
                  select jsonb_build_object('mes', to_char(t.fecha, 'YYYY-MM'),
                           'ingresos', coalesce(sum(t.monto) filter (where t.tipo = 'ingreso'), 0),
                           'egresos', coalesce(sum(t.monto) filter (where t.tipo = 'egreso'), 0)) as x
                    from public.transacciones t
                   where t.local_id = p_local and t.fecha >= p_desde
                   group by to_char(t.fecha, 'YYYY-MM')) m), '[]'::jsonb)
  ) into v_res;
  return v_res;
end;
$$;

revoke all on function public.resumen_de_caja(uuid, date) from public, anon, authenticated, service_role;
grant execute on function public.resumen_de_caja(uuid, date) to authenticated, service_role;
