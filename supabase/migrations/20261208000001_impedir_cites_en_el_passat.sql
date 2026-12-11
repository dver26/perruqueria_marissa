create or replace function public.comprovar_inici_cita_futur()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.fecha_inicio is not distinct from old.fecha_inicio then
      return new;
    end if;
  end if;

  -- Les hores de la cita són hores locals de la perruqueria.
  if new.fecha_inicio < (clock_timestamp() at time zone 'Europe/Madrid') then
    raise exception 'No es poden reservar hores que ja han passat.';
  end if;
  return new;
end;
$$;

drop trigger if exists cita_tareas_inici_futur on public.cita_tareas;
create trigger cita_tareas_inici_futur
before insert or update of fecha_inicio on public.cita_tareas
for each row execute function public.comprovar_inici_cita_futur();
