export const INCIDENT_TYPES = [
  'Incendio estructural',
  'Incendio forestal',
  'Principio de incendio',
  'Rescate vehicular',
  'Materiales peligrosos',
  'Ejercicio / Práctica',
  'Otro',
] as const;

export const DEFAULT_SECTORS = [
  'Sector Alfa',
  'Sector Bravo',
  'Sector Charlie',
  'Sector Delta',
  'Interior / Ataque',
  'Búsqueda y Rescate',
  'Ventilación / Techumbre',
  'Rehabilitación',
  'RIT / Standby',
] as const;

export const VOLUNTEER_ROLES = [
  'Voluntario',
  'Maquinista',
  'Oficial a cargo',
  'Capitán',
  'Teniente',
  'RIT',
  'Apoyo',
] as const;

export const QUICK_TASKS = [
  'Ataque interior',
  'Búsqueda primaria',
  'Ventilación',
  'Exposición / Cortafuegos',
  'Apoyo línea',
  'RIT',
  'Revisión puntos calientes',
] as const;

export const DEFAULT_WARNING_MINUTES = 15;
export const DEFAULT_CRITICAL_MINUTES = 20;
export const DEFAULT_NFC_DEBOUNCE_SECONDS = 4;
