export const ACTIONS = {
  ACTUALITZAR: 'ACTUALITZAR'
}

export const PANTALLAS = {
  INICIO: 'INICIO',
  CONFIGURACIO_CITA: 'CONFIGURACIO_CITA',
  EDITAR_CLIENT: 'EDITAR_CLIENT',
  CALENDARI: 'CALENDARI',
  VISOR_DIA: 'VISOR_DIA',
  RESUM_DIA: 'RESUM_DIA',
  RESUM_SETMANAL: 'RESUM_SETMANAL',
  EDITAR_TREBALLADOR: 'EDITAR_TREBALLADOR',
  EDITAR_TASQUES_TREBALLADOR: 'EDITAR_TASQUES_TREBALLADOR',
  HORARI_TREBALLADOR: 'HORARI_TREBALLADOR',
  DIES_FESTA: 'DIES_FESTA',
  CREAR_TREBALLADOR: 'CREAR_TREBALLADOR',
  CREAR_CLIENT: 'CREAR_CLIENT'
}

export const TAULES = {
  SERVICIOS: 'servicios',
  EMPLEADOS: 'empleados',
  HORARIOS_EMPLEADOS: 'horarios_empleados',
  AUSENCIAS_EMPLEADOS: 'ausencias_empleados',
  CITA_TAREAS_EMPLEADOS: 'cita_tareas_empleados',
  EMPLEADO_TAREAS: 'empleado_tareas',
  TAREAS: 'tareas',
  DURACIONS: 'tarea_duracions'
}

export const TORNS = {
  MATI: 'mati',
  TARDA: 'tarda',
  INDIFERENT: 'indiferent'
}

export const LIMITS_TORNS = {
  [TORNS.MATI]: { inici: 0, fi: 14 * 60 },
  [TORNS.TARDA]: { inici: 15 * 60, fi: 24 * 60 },
  [TORNS.INDIFERENT]: { inici: 0, fi: 24 * 60 }
}

export const RESERVA_BUIDA = {
  nomClientReserva: null,
  idClientReserva: null,
  idReserva: null,
  citaOriginal: null,
  tasquesCitaOriginal: null,
  revisioCitaOriginal: null,
  nomesHorari: false,
  servei: null,
  configuracioReserva: null,
  guardantReserva: false
}
