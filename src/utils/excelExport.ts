import * as XLSX from 'xlsx';
import type { AccessAppState, AccessEntry, Incident } from '../types';
import {
  formatDateTime,
  formatElapsed,
  formatPressure,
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

  const summaryRows = [
    ['Control de Acceso en Incendios — CBC (IT-01-03) — Séptima Compañía', ''],
    ['Emergencia', incident.title],
    ['Código / Clave', incident.code || '—'],
    ['Clave 10 / Tipo', incident.incidentType],
    ['Dirección / Lugar', incident.location || '—'],
    ['OBAC', incident.obac || incident.commander || '—'],
    ['Jefe de Seguridad de la Emergencia', incident.safetyChief || '—'],
    ['Oficial de Seguridad de Compañía', incident.companySafetyOfficer || '—'],
    ['Frecuencia radial', incident.radioFrequency || '—'],
    ['Puesto de control', incident.controlPost || '—'],
    ['Unidad de presión', incident.pressureUnit],
    ['Intervalo chequeo radial (min)', incident.radioCheckMinutes],
    ['Umbral Aviso / Crítico (min)', `${incident.warningMinutes} / ${incident.criticalMinutes}`],
    ['Novedad / Accidente (7-8)', incident.hasAccidentOrNovelty ? 'SÍ' : 'No'],
    ['Detalle novedad', incident.noveltySummary || '—'],
    ['Estado', incident.status],
    ['Inicio', formatDateTime(incident.startedAt)],
    ['Cierre', incident.closedAt ? formatDateTime(incident.closedAt) : 'En curso'],
    ['Total registros', incidentEntries.length],
    ['Actualmente dentro', insideCount],
    ['Exportado el', new Date().toLocaleString('es-CL')],
    ['Observaciones', incident.notes || '—'],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 34 }, { wch: 52 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen');

  const detailRows = incidentEntries.map((e) => ({
    Estado: e.status,
    Unidad: e.unitName || '—',
    Voluntario: e.volunteerName,
    'N° Registro': e.volunteerRegistry,
    Compañía: e.volunteerCompany,
    Sectorización: e.sector,
    Lado: e.sectorSide,
    Cuadrante: e.sectorQuadrant || '—',
    Piso: e.sectorFloor || '—',
    Tarea: e.task || '—',
    'EPP verificado': e.eppVerified ? 'Sí' : 'No',
    'Radio verificada': e.radioVerified ? 'Sí' : 'No',
    'ERA N° Interno': e.eraInternalNumber || '—',
    'Estado ERA ingreso': e.eraStatusSnapshot || '—',
    'Presión entrada': formatPressure(e.entryPressure, e.pressureUnit),
    'Última presión': formatPressure(e.lastPressure, e.pressureUnit),
    'Presión salida': formatPressure(e.exitPressure, e.pressureUnit),
    'Llamadas s/respuesta': e.missedRadioCalls,
    'Hora Ingreso': formatDateTime(e.enteredAt),
    'Hora Egreso': e.exitedAt ? formatDateTime(e.exitedAt) : 'En interior',
    Permanencia: formatElapsed(getElapsedMs(e.enteredAt, e.exitedAt)),
    'Registrado por': e.recordedBy,
    Observaciones: e.observations,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(detailRows),
    'Ingresos y Egresos',
  );

  const radioRows = incidentEntries.flatMap((e) =>
    e.radioChecks.map((rc) => ({
      Hora: formatDateTime(rc.at),
      Unidad: e.unitName || '—',
      Voluntario: e.volunteerName,
      Estado: rc.status,
      Presión: formatPressure(rc.pressure, rc.unit),
      Ubicación: rc.location,
      Nota: rc.note,
      'Registrado por': rc.recordedBy,
    })),
  );
  if (radioRows.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(radioRows),
      'Chequeos Radiales',
    );
  }

  const eventRows = [
    ...incident.maydayEvents.map((m) => ({
      Tipo: 'MAYDAY / LUNAAR',
      Estado: m.status,
      Inicio: formatDateTime(m.activatedAt),
      Cierre: m.resolvedAt ? formatDateTime(m.resolvedAt) : 'Activo',
      'L - Localización': m.localization,
      'U - Unidad / Cía.': m.unitAndCompany,
      'N - Nombre(s)': m.names,
      'A - Aire': m.airRemaining,
      'A - Acciones': m.actions,
      'R - Recursos': m.resources,
      'Frec. RIT': m.ritFrequency,
      Notas: m.notes,
    })),
    ...incident.evacuationEvents.map((ev) => ({
      Tipo: 'EVACUACIÓN (SEE)',
      Estado: ev.active ? 'Activa' : 'Finalizada',
      Inicio: formatDateTime(ev.activatedAt),
      Cierre: ev.endedAt ? formatDateTime(ev.endedAt) : 'En curso',
      'L - Localización': '',
      'U - Unidad / Cía.': `${ev.initialInsideCount} adentro al activar`,
      'N - Nombre(s)': ev.reason,
      'A - Aire': '',
      'A - Acciones': '',
      'R - Recursos': '',
      'Frec. RIT': '',
      Notas: ev.notes,
    })),
  ];
  if (eventRows.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(eventRows),
      'MAYDAY - Evacuación',
    );
  }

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
    'Clave 10 / Tipo': i.incidentType,
    Lugar: i.location,
    OBAC: i.obac || i.commander,
    'Jefe Seguridad': i.safetyChief,
    'Of. Seguridad Cía': i.companySafetyOfficer,
    Frecuencia: i.radioFrequency,
    Puesto: i.controlPost,
    'Novedad / 7-8': i.hasAccidentOrNovelty ? 'SÍ' : 'No',
    'Resumen Novedad': i.noveltySummary,
    MAYDAYs: i.maydayEvents.length,
    'Evacuaciones SEE': i.evacuationEvents.length,
    Estado: i.status,
    Inicio: formatDateTime(i.startedAt),
    Cierre: i.closedAt ? formatDateTime(i.closedAt) : '—',
    'Rad. / Aviso / Crít. (min)': `${i.radioCheckMinutes} / ${i.warningMinutes} / ${i.criticalMinutes}`,
    Registros: state.entries.filter((e) => e.incidentId === i.id).length,
    Observaciones: i.notes,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(incRows),
    'Incidentes (Informe día 10)',
  );

  const entryRows = state.entries.map((e) => {
    const inc = incById.get(e.incidentId);
    return {
      Incidente: inc ? `${inc.code ? `${inc.code} - ` : ''}${inc.title}` : e.incidentId,
      Estado: e.status,
      Unidad: e.unitName,
      Voluntario: e.volunteerName,
      'N° Registro': e.volunteerRegistry,
      Compañía: e.volunteerCompany,
      Sectorización: e.sector,
      Tarea: e.task,
      'EPP+Radio': e.eppVerified && e.radioVerified ? 'OK' : 'Pendiente',
      'ERA Interno': e.eraInternalNumber,
      'Presión IN': formatPressure(e.entryPressure, e.pressureUnit),
      'Última Presión': formatPressure(e.lastPressure, e.pressureUnit),
      'Presión OUT': formatPressure(e.exitPressure, e.pressureUnit),
      'Chequeos radiales': e.radioChecks.length,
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
