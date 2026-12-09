import { supabase } from './supabase.js'

export async function carregarTasquesTreballador(empleadoId, signal) {
  const [serveis, tasques, assignacions] = await Promise.all([
    supabase.from('servicios').select('id,nombre').order('nombre').abortSignal(signal),
    supabase.from('tareas').select('id,nombre,servicio_id').order('orden').order('id').abortSignal(signal),
    empleadoId ? supabase.from('empleado_tareas').select('tarea_id').eq('empleado_id', empleadoId).abortSignal(signal) : { data: [] }
  ])
  for (const resultat of [serveis, tasques, assignacions]) if (resultat.error) throw resultat.error
  const assignables = tasques.data.filter(t => !/^exposici[oó]n?(?:\s|$)/i.test(t.nombre))
  return {
    grups: serveis.data.map(s => ({ id: s.id, nom: s.nombre, tasques: assignables.filter(t => t.servicio_id === s.id) })).filter(s => s.tasques.length),
    seleccionades: assignacions.data.map(t => t.tarea_id).filter(id => assignables.some(t => t.id === id))
  }
}

export async function guardarTreballador({ tasques, ...dades }) {
  const { data, error } = await supabase.rpc('guardar_empleado_con_tareas', { p_datos: dades, p_tareas: tasques })
  if (error) throw error
  return data
}

export async function guardarTasquesTreballador(id, tasques) {
  const { error } = await supabase.rpc('guardar_tareas_empleado', { p_empleado: id, p_tareas: tasques })
  if (error?.code === 'PGRST202') throw new Error('Cal aplicar la migració de tasques a Supabase per desar els canvis.')
  if (error) throw error
}
