import { describe, expect, it } from 'vitest';
import type { AccessEntry, EraEquipmentRef, Volunteer } from '../types';
import {
  displayNfcUid,
  findActiveEntryForVolunteer,
  findEraByNfc,
  findVolunteerByNfc,
  formatElapsed,
  formatPressure,
  formatSectorLabel,
  getRadioCheckStatus,
  getTimerLevel,
  getUnitLowestPressure,
  isLowPressure,
  normalizeNfcUid,
} from './accessHelpers';

const mockVolunteers: Volunteer[] = [
  {
    id: 'vol-1',
    fullName: 'Juan Pérez',
    registryNumber: '123',
    company: 'Séptima Compañía',
    role: 'Voluntario',
    active: true,
    nfcUids: ['04A1B2C3'],
    notes: '',
    updatedAt: '2026-12-30T12:00:00.000Z',
  },
];

const mockEra: EraEquipmentRef[] = [
  {
    id: 'era-1',
    type: 'Arnés',
    model: 'MSA G1',
    serialNumber: 'SN-99',
    internalNumber: 'E-07',
    nfcUids: ['E0040150AABB'],
    status: 'No Operativo',
    location: 'B-7 CORTINA',
    observations: 'Revisión pendiente',
  },
];

function makeEntry(overrides: Partial<AccessEntry> = {}): AccessEntry {
  return {
    id: 'ent-1',
    incidentId: 'inc-1',
    volunteerId: 'vol-1',
    volunteerName: 'Juan Pérez',
    volunteerRegistry: '123',
    volunteerCompany: 'Séptima Compañía',
    volunteerNfcUid: '04A1B2C3',
    unitName: 'A-1',
    eraEquipmentId: null,
    eraInternalNumber: '',
    eraSerialNumber: '',
    eraNfcUid: '',
    eraStatusSnapshot: '',
    sector: 'Lado 2 · Cuad. A · Piso 2',
    sectorSide: 'Lado 2',
    sectorQuadrant: 'A',
    sectorFloor: 'Piso 2',
    task: 'Ataque interior',
    eppVerified: true,
    radioVerified: true,
    pressureUnit: 'psi',
    entryPressure: 4200,
    lastPressure: 3000,
    lastPressureAt: '2026-12-30T12:00:00.000Z',
    exitPressure: null,
    radioChecks: [],
    lastRadioCheckAt: '2026-12-30T12:00:00.000Z',
    missedRadioCalls: 0,
    status: 'Dentro',
    enteredAt: '2026-12-30T12:00:00.000Z',
    exitedAt: null,
    observations: '',
    recordedBy: '',
    updatedAt: '2026-12-30T12:00:00.000Z',
    ...overrides,
  };
}

describe('accessHelpers', () => {
  it('normalizes and formats NFC UIDs', () => {
    expect(normalizeNfcUid('04:a1-b2 c3')).toBe('04A1B2C3');
    expect(displayNfcUid('04a1b2c3')).toBe('04:A1:B2:C3');
  });

  it('finds volunteer and ERA equipment by NFC UID', () => {
    expect(findVolunteerByNfc(mockVolunteers, '04:a1:b2:c3')?.fullName).toBe(
      'Juan Pérez',
    );
    expect(findEraByNfc(mockEra, 'e0:04:01:50:aa:bb')?.internalNumber).toBe(
      'E-07',
    );
  });

  it('formats elapsed stopwatch durations', () => {
    expect(formatElapsed(65_000)).toBe('01:05');
    expect(formatElapsed(3_661_000)).toBe('01:01:01');
  });

  it('computes alert timer levels with configurable thresholds', () => {
    expect(getTimerLevel(10 * 60_000, 15, 20)).toBe('ok');
    expect(getTimerLevel(15 * 60_000, 15, 20)).toBe('warning');
    expect(getTimerLevel(20 * 60_000, 15, 20)).toBe('critical');
  });

  it('formats CBC sectorización and pressure units', () => {
    expect(formatSectorLabel('Lado 2', 'A', 'Piso 2')).toBe(
      'Lado 2 · Cuad. A · Piso 2',
    );
    expect(formatSectorLabel('Lado 1', '', '')).toBe('Lado 1');
    expect(formatPressure(2400, 'psi')).toBe('2400 psi');
    expect(formatPressure(200, 'bar')).toBe('200 bar');
    expect(isLowPressure(1100, 'psi')).toBe(true);
    expect(isLowPressure(2500, 'psi')).toBe(false);
    expect(isLowPressure(70, 'bar')).toBe(true);
  });

  it('tracks 10-minute radio checks and missed calls', () => {
    const base = new Date('2026-12-30T12:00:00.000Z').getTime();
    const ok = getRadioCheckStatus(makeEntry(), 10, base + 5 * 60_000);
    expect(ok.overdue).toBe(false);
    expect(ok.level).toBe('ok');

    const due = getRadioCheckStatus(makeEntry(), 10, base + 10 * 60_000);
    expect(due.overdue).toBe(true);
    expect(due.level).toBe('warning');

    const missed2 = getRadioCheckStatus(
      makeEntry({ missedRadioCalls: 2 }),
      10,
      base + 2 * 60_000,
    );
    expect(missed2.level).toBe('critical');
  });

  it('returns the lowest pressure across a unit group', () => {
    const low = getUnitLowestPressure([
      makeEntry({ id: 'a', lastPressure: 3200 }),
      makeEntry({ id: 'b', lastPressure: 2100 }),
      makeEntry({ id: 'c', lastPressure: 2800 }),
    ]);
    expect(low.value).toBe(2100);
    expect(low.unit).toBe('psi');
  });

  it('detects an active entry for a volunteer inside the incident', () => {
    const entries = [makeEntry()];
    expect(findActiveEntryForVolunteer(entries, 'inc-1', 'vol-1')?.id).toBe(
      'ent-1',
    );
    expect(findActiveEntryForVolunteer(entries, 'inc-2', 'vol-1')).toBeUndefined();
  });
});
