import { describe, expect, it } from 'vitest';
import type { AccessEntry, EraEquipmentRef, Volunteer } from '../types';
import {
  displayNfcUid,
  findActiveEntryForVolunteer,
  findEraByNfc,
  findVolunteerByNfc,
  formatElapsed,
  getTimerLevel,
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
    expect(getTimerLevel(12 * 60_000, 10, 18)).toBe('warning');
    expect(getTimerLevel(18 * 60_000, 10, 18)).toBe('critical');
  });

  it('detects an active entry for a volunteer inside the incident', () => {
    const entries: AccessEntry[] = [
      {
        id: 'ent-1',
        incidentId: 'inc-1',
        volunteerId: 'vol-1',
        volunteerName: 'Juan Pérez',
        volunteerRegistry: '123',
        volunteerCompany: 'Séptima Compañía',
        volunteerNfcUid: '04A1B2C3',
        eraEquipmentId: null,
        eraInternalNumber: '',
        eraSerialNumber: '',
        eraNfcUid: '',
        eraStatusSnapshot: '',
        sector: 'Sector Alfa',
        task: '',
        entryPressureBar: null,
        exitPressureBar: null,
        status: 'Dentro',
        enteredAt: '2026-12-30T12:00:00.000Z',
        exitedAt: null,
        observations: '',
        recordedBy: '',
        updatedAt: '2026-12-30T12:00:00.000Z',
      },
    ];
    expect(findActiveEntryForVolunteer(entries, 'inc-1', 'vol-1')?.id).toBe(
      'ent-1',
    );
    expect(findActiveEntryForVolunteer(entries, 'inc-2', 'vol-1')).toBeUndefined();
  });
});
