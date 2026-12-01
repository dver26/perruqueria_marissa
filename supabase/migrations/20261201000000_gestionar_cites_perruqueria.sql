alter table public.citas add column if not exists revisio_reserva uuid;

create or replace function public.llistar_cites_perruqueria(p_dia date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'cliente_id', c.cliente_id, 'revisio_reserva', c.revisio_reserva,
    'nom_client', coalesce(nullif(concat_ws(' ', cl.nombre, cl.apellidos), ''), 'Client'),
    'serveis', serveis.valors, 'tasques', tasques.valors
  ) order by tasques.inici nulls last, c.id), '[]'::jsonb)
  from public.citas c
  left join public.clientes cl on cl.id = c.cliente_id
  cross join lateral (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'nom', s.nombre
    ) order by s.nombre, s.id), '[]'::jsonb) as valors
    from public.servicios s
    join (
      select servicio_id from public.cita_servicios where cita_id = c.id
      union
      select servicio_id from public.cita_tareas where cita_id = c.id
    ) l on l.servicio_id = s.id
  ) serveis
  cross join lateral (
    select min(t.fecha_inicio) as inici, coalesce(jsonb_agg(jsonb_build_object(
      'id', t.tarea_id, 'servei', t.servicio_id, 'inici', t.fecha_inicio, 'fi', t.fecha_fin,
      'minuts', round(extract(epoch from (t.fecha_fin - t.fecha_inicio)) / 60)::integer,
      'treballadoraId', (
        select e.empleado_id from public.cita_tareas_empleados e
        where e.cita_tarea_id = t.id order by e.empleado_id limit 1
      )
    ) order by t.fecha_inicio, t.id), '[]'::jsonb) as valors
    from public.cita_tareas t where t.cita_id = c.id
  ) tasques
  where c.dia >= p_dia and c.dia < p_dia + 1;
$$;

create or replace function public.eliminar_cita_perruqueria(p_cita uuid, p_revisio uuid default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  revisio uuid;
begin
  if p_cita is null then
    raise exception 'Falta identificar la cita.';
  end if;

  select revisio_reserva into revisio from public.citas where id = p_cita for update;
  if not found then
    return;
  end if;
  if revisio is distinct from p_revisio then
    raise exception 'La cita ha canviat. Obre-la de nou des del resum del dia.';
  end if;

  delete from public.cita_tareas_empleados e
  using public.cita_tareas t
  where e.cita_tarea_id = t.id and t.cita_id = p_cita;

  delete from public.cita_tareas where cita_id = p_cita;
  delete from public.cita_servicios where cita_id = p_cita;
  delete from public.citas where id = p_cita;
  if not found then
    raise exception 'No s’ha pogut eliminar la cita.';
  end if;
end;
$$;

create or replace function public.desar_cita_perruqueria(
  p_reserva uuid,
  p_client uuid,
  p_serveis uuid[],
  p_dia date,
  p_torn text,
  p_tasques jsonb,
  p_cita_original uuid default null,
  p_revisio_original uuid default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  tasca record;
  cita_existent public.citas%rowtype;
  tasques_existents jsonb;
  ids_cataleg uuid[];
  ids_seleccionats uuid[];
  serveis_originals uuid[];
  hora_inici timestamp;
  hora_fi timestamp;
  fi_anterior integer;
  id_cita_tasca uuid;
  id_cita uuid := coalesce(p_cita_original, p_reserva);
  te_tasca_assignada boolean := false;
  dia_setmana integer := extract(dow from p_dia);
  es_exposicio boolean;
  estats_cancelats constant text[] := array['cancelada', 'cancelado', 'anulada', 'anulado'];
begin
  if p_reserva is null or p_client is null or p_dia is null
    or coalesce(cardinality(p_serveis), 0) = 0 or array_position(p_serveis, null::uuid) is not null
    or p_reserva = p_cita_original
    or p_torn is null or p_torn not in ('mati', 'tarda', 'indiferent')
    or jsonb_typeof(p_tasques) is distinct from 'array' then
    raise exception 'Falten dades de la reserva.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('perruqueria:cites:' || p_dia::text, 0));

  select * into cita_existent from public.citas where id = id_cita for update;
  if p_cita_original is not null and (not found or cita_existent.cliente_id is distinct from p_client) then
    raise exception 'La cita original ja no està disponible. Torna al resum del dia.';
  end if;

  if found and (p_cita_original is null or cita_existent.revisio_reserva = p_reserva) then
    select jsonb_agg(jsonb_build_object(
      'tarea_id', t.tarea_id,
      'empleado_id', e.empleado_id,
      'inici', (extract(epoch from (t.fecha_inicio - p_dia::timestamp)) / 60)::integer,
      'fi', (extract(epoch from (t.fecha_fin - p_dia::timestamp)) / 60)::integer
    ) order by t.fecha_inicio) into tasques_existents
    from public.cita_tareas t
    left join public.cita_tareas_empleados e on e.cita_tarea_id = t.id
    where t.cita_id = id_cita;

    if cita_existent.cliente_id = p_client and cita_existent.dia::date = p_dia
      and tasques_existents = p_tasques then
      return id_cita;
    end if;
    raise exception 'Aquesta reserva ja s’ha desat amb altres dades.';
  end if;

  if p_cita_original is not null then
    if cita_existent.revisio_reserva is distinct from p_revisio_original then
      raise exception 'La cita ha canviat. Obre-la de nou des del resum del dia.';
    end if;

    select array_agg(servicio_id order by servicio_id) into serveis_originals
    from (
      select servicio_id from public.cita_servicios where cita_id = p_cita_original
      union
      select servicio_id from public.cita_tareas where cita_id = p_cita_original
    ) originals;

    if serveis_originals is distinct from array(select id from unnest(p_serveis) as servei(id) order by id) then
      raise exception 'Els serveis de la cita han canviat. Obre de nou la cita des del resum del dia.';
    end if;
  elsif exists (
    select 1 from unnest(p_serveis) as entrada(id)
    where not exists (select 1 from public.servicios s where s.id = entrada.id and s.activo)
  ) or cardinality(p_serveis) <> 1 then
    raise exception 'El servei de la reserva no està disponible.';
  end if;

  select array_agg(t.id order by s.posicio, t.orden, t.id) into ids_cataleg
  from unnest(p_serveis) with ordinality as s(id, posicio)
  join public.tareas t on t.servicio_id = s.id;

  select array_agg((entrada.valor ->> 'tarea_id')::uuid order by entrada.posicio) into ids_seleccionats
  from jsonb_array_elements(p_tasques) with ordinality as entrada(valor, posicio);

  if ids_cataleg is null or ids_cataleg is distinct from ids_seleccionats then
    raise exception 'El catàleg dels serveis ha canviat. Torna a configurar la cita.';
  end if;

  for tasca in
    select f.*, t.nombre
    from jsonb_array_elements(p_tasques) with ordinality as entrada(valor, posicio)
    cross join lateral jsonb_to_record(entrada.valor) as f(tarea_id uuid, empleado_id uuid, inici integer, fi integer)
    join public.tareas t on t.id = f.tarea_id
    order by entrada.posicio
  loop
    if tasca.inici is null or tasca.fi is null
      or tasca.inici < 0 or tasca.fi > 1440 or tasca.fi <= tasca.inici
      or (fi_anterior is not null and tasca.inici < fi_anterior) then
      raise exception 'Comprova l’ordre i la durada de les tasques.';
    end if;

    es_exposicio := tasca.nombre ~* '^exposici[oó]n?([[:space:]]|$)';
    if es_exposicio and tasca.empleado_id is not null then
      raise exception 'Una tasca d’exposició no necessita cap treballadora assignada.';
    end if;

    if not es_exposicio then
      te_tasca_assignada := true;
      hora_inici := p_dia::timestamp + make_interval(mins => tasca.inici);
      hora_fi := p_dia::timestamp + make_interval(mins => tasca.fi);

      if not exists (
        select 1 from public.empleado_tareas et
        join public.empleados e on e.id = et.empleado_id
          and (e.activo or e.inactivo_por_ausencia) and e.fecha_baja is null
        where et.tarea_id = tasca.tarea_id and e.id = tasca.empleado_id
      ) or not exists (
        select 1 from public.horarios_empleados h
        where h.empleado_id = tasca.empleado_id and h.dia_semana % 7 = dia_setmana
          and ((p_torn <> 'tarda' and hora_inici >= p_dia + h.hora_inicio_manana and hora_fi <= p_dia + h.hora_fin_manana)
            or (p_torn <> 'mati' and hora_inici >= p_dia + h.hora_inicio_tarde and hora_fi <= p_dia + h.hora_fin_tarde))
      ) or exists (
        select 1 from public.ausencias_empleados a
        where a.empleado_id = tasca.empleado_id and a.fecha_inicio < hora_fi
          and (a.fecha_fin is null or a.fecha_fin > hora_inici)
      ) or exists (
        select 1 from public.cita_tareas_empleados e
        join public.cita_tareas t on t.id = e.cita_tarea_id
        join public.citas c on c.id = t.cita_id
        where e.empleado_id = tasca.empleado_id and t.fecha_inicio < hora_fi and t.fecha_fin > hora_inici
          and c.id is distinct from p_cita_original
          and lower(trim(coalesce(t.estado, ''))) <> all(estats_cancelats)
          and lower(trim(coalesce(c.estado, ''))) <> all(estats_cancelats)
      ) then
        raise exception 'La franja ja no està disponible. Desfés la selecció i tria una altra hora.';
      end if;
    end if;

    fi_anterior := tasca.fi;
  end loop;

  if not te_tasca_assignada then
    raise exception 'La cita ha d’incloure almenys una tasca amb una treballadora assignada.';
  end if;

  if p_cita_original is null then
    insert into public.citas (id, cliente_id, estado, dia, revisio_reserva)
    values (id_cita, p_client, 'confirmada', p_dia::timestamp, p_reserva);
    insert into public.cita_servicios (cita_id, servicio_id)
    select id_cita, id from unnest(p_serveis) as servei(id);
  else
    -- Conserva la fitxa de la cita i els serveis. Substitueix les assignacions dins la mateixa transacció.
    update public.citas set dia = p_dia::timestamp, estado = 'confirmada', revisio_reserva = p_reserva where id = id_cita;
    if not found then
      raise exception 'No s’ha pogut actualitzar la cita.';
    end if;
    delete from public.cita_tareas_empleados e
    using public.cita_tareas t
    where e.cita_tarea_id = t.id and t.cita_id = id_cita;
    delete from public.cita_tareas where cita_id = id_cita;
    if exists (select 1 from public.cita_tareas where cita_id = id_cita) then
      raise exception 'No s’han pogut substituir les tasques anteriors.';
    end if;
    insert into public.cita_servicios (cita_id, servicio_id)
    select id_cita, servei.id from unnest(p_serveis) as servei(id)
    where not exists (
      select 1 from public.cita_servicios cs where cs.cita_id = id_cita and cs.servicio_id = servei.id
    );
  end if;

  for tasca in
    select f.*, t.servicio_id
    from jsonb_to_recordset(p_tasques) as f(tarea_id uuid, empleado_id uuid, inici integer, fi integer)
    join public.tareas t on t.id = f.tarea_id
  loop
    id_cita_tasca := gen_random_uuid();
    insert into public.cita_tareas (id, cita_id, servicio_id, tarea_id, fecha_inicio, fecha_fin, estado)
    values (id_cita_tasca, id_cita, tasca.servicio_id, tasca.tarea_id,
      p_dia::timestamp + make_interval(mins => tasca.inici),
      p_dia::timestamp + make_interval(mins => tasca.fi), 'confirmada');

    if tasca.empleado_id is not null then
      insert into public.cita_tareas_empleados (cita_tarea_id, empleado_id) values (id_cita_tasca, tasca.empleado_id);
    end if;
  end loop;

  return id_cita;
end;
$$;

revoke execute on function public.eliminar_cita_perruqueria(uuid, uuid) from public;
revoke execute on function public.desar_cita_perruqueria(uuid, uuid, uuid[], date, text, jsonb, uuid, uuid) from public;
grant execute on function public.eliminar_cita_perruqueria(uuid, uuid) to anon, authenticated;
grant execute on function public.desar_cita_perruqueria(uuid, uuid, uuid[], date, text, jsonb, uuid, uuid) to anon, authenticated;

revoke execute on function public.llistar_cites_perruqueria(date) from public;
grant execute on function public.llistar_cites_perruqueria(date) to anon, authenticated;
