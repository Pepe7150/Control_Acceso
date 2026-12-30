import * as XLSX from 'xlsx';
import type { AccessAppState, AccessEntry, Incident } from '../types';
import {
  formatDateTime,
  formatElapsed,
  getElapsedMs,
  todayIso,
} from './accessHelpers';

export function exportIncidentToXlsx(
  incident: Incident,
  entries: AccessEntry[],
): void {
  const wb = XLSX.utils.book_new();
  const incidentEntries = entries
    .filter((e) => e.incidentId === incident.id)
    .sort((a, b) => b.enteredAt.localeCompare(a.enteredAt));

  const insideCount = incidentEntries.filter((e) => e.status === 'Dentro').length;
  const totalCount = incidentEntries.length;

  const summaryRows = [
    ['Control de Acceso en Incendios — Séptima Compañía', ''],
    ['Emergencia', incident.title],
    ['Código / Clave', incident.code || '—'],
    ['Tipo', incident.incidentType],
    ['Dirección / Lugar', incident.location || '—'],
    ['Encargado / Comandante', incident.commander || '—'],
    ['Estado', incident.status],
    ['Inicio', formatDateTime(incident.startedAt)],
    ['Cierre', incident.closedAt ? formatDateTime(incident.closedAt) : 'En curso'],
    ['Umbral Aviso (min)', incident.warningMinutes],
    ['Umbral Crítico (min)', incident.criticalMinutes],
    ['Total registros', totalCount],
    ['Actualmente dentro', insideCount],
    ['Exportado el', new Date().toLocaleString('es-CL')],
    ['Observaciones', incident.notes || '—'],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 24 }, { wch: 48 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen');

  const detailRows = incidentEntries.map((e) => ({
    Estado: e.status,
    Voluntario: e.volunteerName,
    'N° Registro': e.volunteerRegistry,
    Compañía: e.volunteerCompany,
    'Sector / Tarea': [e.sector, e.task].filter(Boolean).join(' — '),
    'ERA N° Interno': e.eraInternalNumber || '—',
    'ERA Serie': e.eraSerialNumber || '—',
    'Estado ERA al ingreso': e.eraStatusSnapshot || '—',
    'Presión entrada (bar)': e.entryPressureBar ?? '',
    'Presión salida (bar)': e.exitPressureBar ?? '',
    'Hora Ingreso': formatDateTime(e.enteredAt),
    'Hora Egreso': e.exitedAt ? formatDateTime(e.exitedAt) : 'En interior',
    Permanencia: formatElapsed(getElapsedMs(e.enteredAt, e.exitedAt)),
    'Registrado por': e.recordedBy,
    Observaciones: e.observations,
  }));

  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Ingresos y Egresos');

  const safeTitle = (incident.code || incident.title || 'Incidente')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 32);
  XLSX.writeFile(wb, `Control_Acceso_${safeTitle}_${todayIso()}.xlsx`);
}

export function exportAllHistoryToXlsx(state: AccessAppState): void {
  const wb = XLSX.utils.book_new();
  const incById = new Map(state.incidents.map((i) => [i.id, i]));

  const incRows = state.incidents.map((i) => ({
    Código: i.code,
    Título: i.title,
    Tipo: i.incidentType,
    Lugar: i.location,
    Encargado: i.commander,
    Estado: i.status,
    Inicio: formatDateTime(i.startedAt),
    Cierre: i.closedAt ? formatDateTime(i.closedAt) : '—',
    'Aviso (min)': i.warningMinutes,
    'Crítico (min)': i.criticalMinutes,
    Registros: state.entries.filter((e) => e.incidentId === i.id).length,
    Observaciones: i.notes,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(incRows),
    'Incidentes',
  );

  const entryRows = state.entries.map((e) => {
    const inc = incById.get(e.incidentId);
    return {
      Incidente: inc ? `${inc.code ? `${inc.code} - ` : ''}${inc.title}` : e.incidentId,
      Estado: e.status,
      Voluntario: e.volunteerName,
      'N° Registro': e.volunteerRegistry,
      Compañía: e.volunteerCompany,
      Sector: e.sector,
      Tarea: e.task,
      'ERA Interno': e.eraInternalNumber,
      'Presión IN': e.entryPressureBar ?? '',
      'Presión OUT': e.exitPressureBar ?? '',
      'Hora Ingreso': formatDateTime(e.enteredAt),
      'Hora Egreso': e.exitedAt ? formatDateTime(e.exitedAt) : '',
      Permanencia: formatElapsed(getElapsedMs(e.enteredAt, e.exitedAt)),
      Observaciones: e.observations,
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(entryRows),
    'Movimientos',
  );

  const volRows = state.volunteers.map((v) => ({
    Nombre: v.fullName,
    'N° Registro': v.registryNumber,
    Compañía: v.company,
    Rol: v.role,
    Activo: v.active ? 'Sí' : 'No',
    'Tags NFC': v.nfcUids.join(', '),
    Observaciones: v.notes,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(volRows),
    'Voluntarios',
  );

  XLSX.writeFile(wb, `Control_Acceso_Historial_${todayIso()}.xlsx`);
}

export function exportBackupJson(state: AccessAppState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Respaldo_Control_Acceso_${todayIso()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
