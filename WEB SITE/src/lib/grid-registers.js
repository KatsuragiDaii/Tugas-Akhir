import { formatGridValue, gridStatus, sourceName, SMARTGRID_SOURCES } from './smartgrid.js';

export const REGISTER_GROUPS = [
  { id: null, name: 'Global' },
  ...[...SMARTGRID_SOURCES].sort((a,b) => a.id - b.id),
];

export function loadSharingLabel(value, donor = false) {
  if (value === 99) return donor ? 'Tidak ada saran' : 'Tidak ada overload';
  if (donor && value === 88) return 'Semua pembangkit penuh';
  return [0,1,2].includes(value) ? sourceName(value) : '—';
}

const number = (unit, digits) => value => `${formatGridValue(value,digits)}${unit ? ' ' + unit : ''}`;
const volts = number('V',2), amps = number('A',3), gain = number('',1);

// Offsets follow the HMI register address, even if a tag is absent from JSON.
// Physical values are already converted on the server. Never scale them twice.
const GLOBAL = [
  ['TARGET_V', 'targetVoltage', volts],
  ['CMD_RESET_FAULT', 'resetFault', id => [0,1,2].includes(id) ? sourceName(id) : `Kode ${id}`],
  ['LS_SOURCE_OVERLOAD', 'overloadSource', id => loadSharingLabel(id)],
  ['LS_SUGGESTED_DONOR', 'suggestedDonor', id => loadSharingLabel(id, true)],
];
const SOURCE = [
  ['VIN', 'vin', volts], ['VOUT', 'vout', volts], ['IOUT', 'iout', amps],
  ['EFF', 'efficiency', number('%',2)], ['STATUS', 'status', gridStatus],
  ['KP', 'kp', gain], ['KI', 'ki', gain], ['KD', 'kd', gain],
  ['OVP', 'ovp', volts], ['OCP', 'ocp', amps],
];

export function registerRows(snapshot, groupId = null) {
  const group = REGISTER_GROUPS.find(item => item.id === groupId);
  if (!group) return [];
  const global = groupId === null;
  const data = global ? snapshot : snapshot?.sources?.find(source => source.id === groupId);
  const offset = global ? 0 : 4 + 10 * groupId;
  return (global ? GLOBAL : SOURCE).map(([tag, property, format], index) => {
    const address = offset + index;
    const name = `ESP32_MB_${global ? '' : group.name + '_'}${tag}`;
    const raw = snapshot?.telemetryFormat === 'registers'
      ? snapshot.rawRegisters?.[address] : snapshot?.rawTags?.[name];
    const value = data?.[property];
    return { address, name, raw: raw ?? null, display: Number.isFinite(value) ? format(value) : '—' };
  });
}
