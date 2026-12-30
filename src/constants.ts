/** Claves 10 oficiales CBC (Orden del Día N°94/2019 — Séptima Compañía). */
export const CBC_CLAVES_10 = [
  '10-0 Inflamación ducto chimenea',
  '10-0-1 Casa habitación',
  '10-0-2 Edificios',
  '10-0-3 Centro de alta concurrencia',
  '10-0-4 Bodegas / MATPEL / explosivos',
  '10-1-1 Fuego vehículo menor',
  '10-1-2 Fuego vehículo mayor',
  '10-1-3 Fuego vehículo gas / MATPEL',
  '10-2-1 Fuego vegetación / basura',
  '10-2-2 Despacho forestal',
  '10-3-7 Zanjas, pozos y esp. confinados',
  '10-4-2 Rescate vehicular (≤3 les.)',
  '10-4-3 Rescate transp. público / ≥4 les.',
  '10-4-4 Vehículo pesado / desbarranc.',
  '10-5-1 MATPEL vía pública / estructura',
  '10-5-2 MATPEL gran extensión',
  '10-6-1 Gas inflamable casa habitación',
  '10-6-2 Gas inflamable edificios',
  '10-6-3 Gas fábricas / bodegas / locales',
  '10-7-2 Incidente eléctrico estructura',
  '10-8-1 Alarma de incendio / humo',
  '10-10 Rebrote de incendio',
  '10-15 Simulacro / Ejercicio (6-17)',
  '10-16 Colapso de estructuras / aluvión',
  '10-9 Otros servicios',
] as const;

/** Sectorización exterior CBC-IT-01-02 (sentido horario desde frente/lobby). */
export const CBC_SIDES = ['Lado 1', 'Lado 2', 'Lado 3', 'Lado 4'] as const;

/** Cuadrantes interiores CBC-IT-01-02 (A-D horario desde unión L1-L2, E núcleo). */
export const CBC_QUADRANTS = ['A', 'B', 'C', 'D', 'E'] as const;

/** Pisos/niveles frecuentes para incendios estructurales y altura (PO-10-0-03). */
export const CBC_FLOORS = [
  'Subt.',
  'Piso 1',
  'Piso 2',
  'Piso 3',
  'Piso 4',
  'Techumbre',
] as const;

/** Unidades operativas frecuentes (CBC-IT-01-03 §4.1 y PO-10-0-03/04). */
export const CBC_UNITS = [
  'A-1',
  'A-2',
  'Base',
  'ByR-1',
  'ByR-2',
  'Vent-1',
  'Ilum-1',
  'Forz-1',
  'RIT',
  'PMA',
] as const;

/** Tareas rápidas (alineadas con PO-10-0-01/03/04). */
export const QUICK_TASKS = [
  'Ataque interior',
  'Protección expos.',
  'Búsqueda y Rescate',
  'Ventilación',
  'Forzamiento entrada',
  'Iluminación',
  'Salvataje',
  'RIT / Standby',
  'Revisión puntos cal.',
] as const;

/** Frecuencias radiales CBC (Claves 5 — O.D. 94/2019). */
export const CBC_FREQUENCIES = [
  'Frecuencia 1',
  'Frecuencia 2',
  'Frecuencia 3',
  'Frecuencia 4',
  'Frecuencia 5',
  'Frec. Interna Cía.',
  'Frec. Nacional',
] as const;

/** Puestos de control (IT-01-03 / PO-10-0-03). */
export const CBC_CONTROL_POSTS = [
  'Control de Acceso',
  'Lobby',
  'PMC (Puesto Mando Central)',
  'PMA (Puesto Mando Avanzado)',
] as const;

export const VOLUNTEER_ROLES = [
  'Voluntario',
  'Líder de Unidad',
  'Oficial de Seguridad',
  'Oficial a cargo',
  'Capitán',
  'Teniente',
  'Maquinista',
  'RIT',
  'Apoyo',
] as const;

export const DEFAULT_PRESSURE_UNIT = 'psi' as const;
export const DEFAULT_RADIO_CHECK_MINUTES = 10;
export const DEFAULT_WARNING_MINUTES = 15;
export const DEFAULT_CRITICAL_MINUTES = 20;
export const DEFAULT_NFC_DEBOUNCE_SECONDS = 4;
