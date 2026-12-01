create or replace function public.guardar_empleado_con_tareas(p_datos jsonb, p_tareas uuid[])
returns setof public.empleados
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_datos ->> 'id')::uuid;
begin
  if p_tareas is null or array_position(p_tareas, null::uuid) is not null then
    raise exception 'Cal indicar les tasques que pot fer el treballador.';
  end if;
  if exists (
    select 1 from unnest(p_tareas) as seleccion(id)
    where not exists (
      select 1 from public.tareas t where t.id = seleccion.id
        and t.nombre !~* '^exposici[oó]n?([[:space:]]|$)'
    )
  ) then
    raise exception 'Hi ha tasques que ja no estan disponibles. Torna a obrir el formulari.';
  end if;

  if v_id is null then
    insert into public.empleados (nombre, apellidos, telefono, email, activo)
    values (p_datos ->> 'nombre', p_datos ->> 'apellidos', p_datos ->> 'telefono',
      p_datos ->> 'email', coalesce((p_datos ->> 'activo')::boolean, true))
    returning id into v_id;
  else
    -- Conserva les validacions de vacances, baixes i reactivacions existents.
    perform public.guardar_empleado(p_datos);
  end if;

  delete from public.empleado_tareas where empleado_id = v_id;
  insert into public.empleado_tareas (empleado_id, tarea_id)
  select v_id, id from (select distinct unnest(p_tareas) as id) seleccion;
  return query select * from public.empleados where id = v_id;
end;
$$;
