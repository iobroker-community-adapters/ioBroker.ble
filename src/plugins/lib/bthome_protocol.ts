import { createDecipheriv } from 'node:crypto';

interface BTHomeMultilevelSensorDefinition {
    id: number;
    label: string;
    signed: boolean;
    size: number;
    factor?: number;
    unit?: string;
    /** Names of the values, for sensors that report a level */
    states?: Record<number, string>;
}

export interface BTHomeMultilevelSensorData {
    label: string;
    value: number;
    unit?: string;
    states?: Record<number, string>;
}

const multilevelSensorsArray: BTHomeMultilevelSensorDefinition[] = [
    {
        id: 0x51,
        label: 'acceleration',
        signed: false,
        size: 2,
        factor: 0.001,
        unit: 'm/s²',
    },
    {
        id: 0x63,
        label: 'acceleration (signed)',
        signed: true,
        size: 4,
        factor: 0.000001,
        unit: 'm/s²',
    },
    {
        id: 0x01,
        label: 'battery',
        signed: false,
        size: 1,
        unit: '%',
    },
    { id: 0x60, label: 'channel', signed: false, size: 1 },
    {
        id: 0x12,
        label: 'co2',
        signed: false,
        size: 2,
        unit: 'ppm',
    },
    {
        id: 0x56,
        label: 'conductivity',
        signed: false,
        size: 2,
        unit: 'µS/cm',
    },
    { id: 0x09, label: 'count', signed: false, size: 1 },
    { id: 0x3d, label: 'count', signed: false, size: 2 },
    { id: 0x3e, label: 'count', signed: false, size: 4 },
    { id: 0x59, label: 'count', signed: true, size: 1 },
    { id: 0x5a, label: 'count', signed: true, size: 2 },
    { id: 0x5b, label: 'count', signed: true, size: 4 },
    {
        id: 0x43,
        label: 'current',
        signed: false,
        size: 2,
        factor: 0.001,
        unit: 'A',
    },
    {
        id: 0x5d,
        label: 'current',
        signed: true,
        size: 2,
        factor: 0.001,
        unit: 'A',
    },
    {
        id: 0x08,
        label: 'dewpoint',
        signed: true,
        size: 2,
        factor: 0.01,
        unit: '°C',
    },
    {
        id: 0x5e,
        label: 'direction',
        signed: false,
        size: 2,
        factor: 0.01,
        unit: '°',
    },
    {
        id: 0x40,
        label: 'distance (mm)',
        signed: false,
        size: 2,
        unit: 'mm',
    },
    {
        id: 0x41,
        label: 'distance (m)',
        signed: false,
        size: 2,
        factor: 0.1,
        unit: 'm',
    },
    {
        id: 0x42,
        label: 'duration',
        signed: false,
        size: 3,
        factor: 0.001,
        unit: 's',
    },
    {
        id: 0x4d,
        label: 'energy',
        signed: false,
        size: 4,
        factor: 0.001,
        unit: 'kWh',
    },
    {
        id: 0x0a,
        label: 'energy',
        signed: false,
        size: 3,
        factor: 0.001,
        unit: 'kWh',
    },
    {
        id: 0x66,
        label: 'frequency',
        signed: false,
        size: 2,
        factor: 0.01,
        unit: 'Hz',
    },
    {
        id: 0x4b,
        label: 'gas',
        signed: false,
        size: 3,
        factor: 0.001,
        unit: 'm3',
    },
    {
        id: 0x4c,
        label: 'gas',
        signed: false,
        size: 4,
        factor: 0.001,
        unit: 'm3',
    },
    {
        id: 0x52,
        label: 'gyroscope',
        signed: false,
        size: 2,
        factor: 0.001,
        unit: '°/s',
    },
    {
        id: 0x03,
        label: 'humidity',
        signed: false,
        size: 2,
        factor: 0.01,
        unit: '%',
    },
    {
        id: 0x2e,
        label: 'humidity',
        signed: false,
        size: 1,
        unit: '%',
    },
    {
        id: 0x05,
        label: 'illuminance',
        signed: false,
        size: 3,
        factor: 0.01,
        unit: 'lux',
    },
    {
        id: 0x64,
        label: 'light level',
        signed: false,
        size: 1,
        states: { 0: 'dark', 1: 'twilight', 2: 'bright' },
    },
    {
        id: 0x06,
        label: 'mass (kg)',
        signed: false,
        size: 2,
        factor: 0.01,
        unit: 'kg',
    },
    {
        id: 0x07,
        label: 'mass (lb)',
        signed: false,
        size: 2,
        factor: 0.01,
        unit: 'lb',
    },
    {
        id: 0x14,
        label: 'moisture',
        signed: false,
        size: 2,
        factor: 0.01,
        unit: '%',
    },
    {
        id: 0x2f,
        label: 'moisture',
        signed: false,
        size: 1,
        unit: '%',
    },
    {
        id: 0x0d,
        label: 'pm2.5',
        signed: false,
        size: 2,
        unit: 'ug/m3',
    },
    {
        id: 0x0e,
        label: 'pm10',
        signed: false,
        size: 2,
        unit: 'ug/m3',
    },
    {
        id: 0x0b,
        label: 'power',
        signed: false,
        size: 3,
        factor: 0.01,
        unit: 'W',
    },
    {
        id: 0x5c,
        label: 'power',
        signed: true,
        size: 4,
        factor: 0.01,
        unit: 'W',
    },
    {
        id: 0x5f,
        label: 'precipitation',
        signed: false,
        size: 2,
        factor: 0.1,
        unit: 'mm',
    },
    {
        id: 0x04,
        label: 'pressure',
        signed: false,
        size: 3,
        factor: 0.01,
        unit: 'hPa',
    },
    {
        id: 0x67,
        label: 'progress',
        signed: false,
        size: 1,
        unit: '%',
    },
    {
        id: 0x3f,
        label: 'rotation',
        signed: true,
        size: 2,
        factor: 0.1,
        unit: '°',
    },
    {
        id: 0x61,
        label: 'rotational speed',
        signed: false,
        size: 2,
        unit: 'rpm',
    },
    { id: 0x65, label: 'settings revision', signed: false, size: 1 },
    {
        id: 0x44,
        label: 'speed',
        signed: false,
        size: 2,
        factor: 0.01,
        unit: 'm/s',
    },
    {
        id: 0x62,
        label: 'speed (signed)',
        signed: true,
        size: 4,
        factor: 0.000001,
        unit: 'm/s',
    },
    {
        id: 0x57,
        label: 'temperature',
        signed: true,
        size: 1,
        unit: '°C',
    },
    {
        id: 0x58,
        label: 'temperature',
        signed: true,
        size: 1,
        factor: 0.35,
        unit: '°C',
    },
    {
        id: 0x45,
        label: 'temperature',
        signed: true,
        size: 2,
        factor: 0.1,
        unit: '°C',
    },
    {
        id: 0x02,
        label: 'temperature',
        signed: true,
        size: 2,
        factor: 0.01,
        unit: '°C',
    },
    {
        id: 0x13,
        label: 'tvoc',
        signed: false,
        size: 2,
        unit: 'ug/m3',
    },
    {
        id: 0x0c,
        label: 'voltage',
        signed: false,
        size: 2,
        factor: 0.001,
        unit: 'V',
    },
    {
        id: 0x4a,
        label: 'voltage',
        signed: false,
        size: 2,
        factor: 0.1,
        unit: 'V',
    },
    {
        id: 0x4e,
        label: 'volume',
        signed: false,
        size: 4,
        factor: 0.001,
        unit: 'L',
    },
    {
        id: 0x47,
        label: 'volume',
        signed: false,
        size: 2,
        factor: 0.1,
        unit: 'L',
    },
    {
        id: 0x48,
        label: 'volume',
        signed: false,
        size: 2,
        unit: 'mL',
    },
    {
        id: 0x55,
        label: 'volume storage',
        signed: false,
        size: 4,
        factor: 0.001,
        unit: 'L',
    },
    {
        id: 0x49,
        label: 'volume flow rate',
        signed: false,
        size: 2,
        factor: 0.001,
        unit: 'm3/hr',
    },
    {
        id: 0x46,
        label: 'UV index',
        signed: false,
        size: 1,
        factor: 0.1,
    },
    {
        id: 0x4f,
        label: 'water',
        signed: false,
        size: 4,
        factor: 0.001,
        unit: 'L',
    },
];

const multilevelSensorDefinitions = new Map<number, BTHomeMultilevelSensorDefinition>(
    multilevelSensorsArray.map(def => [def.id, def] as const),
);

/**
 * Multiplies a raw value with its factor and rounds the result to the decimals of the factor,
 * so e.g. 2506 * 0.01 gives 25.06 and not 25.060000000000002
 *
 * @param raw the value as transmitted
 * @param factor the factor of the sensor
 */
function applyFactor(raw: number, factor: number): number {
    const decimals = String(factor).split('.')[1]?.length ?? 0;
    return Number((raw * factor).toFixed(decimals));
}

/** Lengths of the device information objects, which carry no sensor values */
const deviceInformationSizes = new Map<number, number>([
    [0xf0, 2], // device type id
    [0xf1, 4], // firmware version (4 parts)
    [0xf2, 3], // firmware version (3 parts)
]);

const buttonEvents = new Map<number, BTHomeButtonEvent>([
    [0x01, 'press'],
    [0x02, 'double_press'],
    [0x03, 'triple_press'],
    [0x04, 'long_press'],
    [0x05, 'long_double_press'],
    [0x06, 'long_triple_press'],
    [0x80, 'hold_press'],
    [0x81, 'hold_release'],
]);

interface BTHomeBinarySensorDefinition {
    id: number;
    label: string;
    states: {
        true: string;
        false: string;
    };
}

export interface BTHomeBinarySensorData {
    label: string;
    value: boolean;
    states: {
        true: string;
        false: string;
    };
}

const binarySensorsArray: BTHomeBinarySensorDefinition[] = [
    { id: 0x15, label: 'battery', states: { false: 'Normal', true: 'Low' } },
    {
        id: 0x16,
        label: 'battery charging',
        states: { false: 'Not Charging', true: 'Charging' },
    },
    {
        id: 0x17,
        label: 'carbon monoxide',
        states: { false: 'Not detected', true: 'Detected' },
    },
    { id: 0x18, label: 'cold', states: { false: 'Normal', true: 'Cold' } },
    {
        id: 0x19,
        label: 'connectivity',
        states: { false: 'Disconnected', true: 'Connected' },
    },
    { id: 0x1a, label: 'door', states: { false: 'Closed', true: 'Open' } },
    {
        id: 0x1b,
        label: 'garage door',
        states: { false: 'Closed', true: 'Open' },
    },
    { id: 0x1c, label: 'gas', states: { false: 'Clear', true: 'Detected' } },
    {
        id: 0x0f,
        label: 'generic boolean',
        states: { false: 'Off', true: 'On' },
    },
    { id: 0x1d, label: 'heat', states: { false: 'Normal', true: 'Hot' } },
    {
        id: 0x1e,
        label: 'light',
        states: { false: 'No light', true: 'Light detected' },
    },
    { id: 0x1f, label: 'lock', states: { false: 'Locked', true: 'Unlocked' } },
    { id: 0x20, label: 'moisture', states: { false: 'Dry', true: 'Wet' } },
    { id: 0x21, label: 'motion', states: { false: 'Clear', true: 'Detected' } },
    {
        id: 0x22,
        label: 'moving',
        states: { false: 'Not moving', true: 'Moving' },
    },
    {
        id: 0x23,
        label: 'occupancy',
        states: { false: 'Clear', true: 'Detected' },
    },
    { id: 0x11, label: 'opening', states: { false: 'Closed', true: 'Open' } },
    {
        id: 0x24,
        label: 'plug',
        states: { false: 'Unplugged', true: 'Plugged in' },
    },
    { id: 0x10, label: 'power', states: { false: 'Off', true: 'On' } },
    { id: 0x25, label: 'presence', states: { false: 'Away', true: 'Home' } },
    { id: 0x26, label: 'problem', states: { false: 'OK', true: 'Problem' } },
    {
        id: 0x27,
        label: 'running',
        states: { false: 'Not Running', true: 'Running' },
    },
    { id: 0x28, label: 'safety', states: { false: 'Unsafe', true: 'Safe' } },
    { id: 0x29, label: 'smoke', states: { false: 'Clear', true: 'Detected' } },
    { id: 0x2a, label: 'sound', states: { false: 'Clear', true: 'Detected' } },
    { id: 0x2b, label: 'tamper', states: { false: 'Off', true: 'On' } },
    {
        id: 0x2c,
        label: 'vibration',
        states: { false: 'Clear', true: 'Detected' },
    },
    { id: 0x2d, label: 'window', states: { false: 'Closed', true: 'Open' } },
];

const binarySensorDefinitions = new Map<number, BTHomeBinarySensorDefinition>(
    binarySensorsArray.map(def => [def.id, def] as const),
);

export type BTHomeButtonEvent =
    | 'press' // 0x01
    | 'double_press' // 0x02
    | 'triple_press' // 0x03
    | 'long_press' // 0x04
    | 'long_double_press' // 0x05
    | 'long_triple_press' // 0x06
    | 'hold_press' // 0x80
    | 'hold_release'; // 0x81

export type BTHomeEvent =
    | {
          type: 'button';
          event?: BTHomeButtonEvent;
      }
    | {
          type: 'dimmer';
          event?: {
              event: 'rotate left'; // 0x01
              steps: number;
          };
      };

export type SpecialSensors =
    | {
          type: 'timestamp';
          value: Date;
      }
    | {
          type: 'text';
          value: string;
      }
    | {
          type: 'raw';
          value: Buffer;
      };

/** Data needed to authenticate an encrypted advertisement. */
export interface BTHomeCredentials {
    /** The six bytes of the MAC address in display order */
    readonly mac: Buffer;
    /** The 16-byte bindkey of the device */
    readonly key: Buffer;
}

export class BTHomeAdvertisement {
    public constructor(data: Buffer, credentials?: BTHomeCredentials) {
        if (!data || data.length < 1) {
            throw new Error('A BTHome v2 advertisement frame must be at least 1 byte long');
        }

        const btHomeInfoByte = data[0];
        this.encrypted = !!(btHomeInfoByte & 0b1);
        this.triggerBased = !!(btHomeInfoByte & 0b100);
        this.btHomeVersion = btHomeInfoByte >>> 5;

        if (this.btHomeVersion === 1) {
            throw new Error('BTHome v1 is not yet supported by this plugin');
        } else if (this.btHomeVersion !== 2) {
            throw new Error('Only BTHome v2 advertisements are supported');
        }

        if (this.encrypted) {
            if (!credentials || data.length < 10) {
                throw new Error('Missing bindkey or truncated encrypted BTHome frame');
            }
            // https://bthome.io/encryption/: MAC address, UUID (little endian), device info byte, counter
            const counter = data.subarray(-8, -4);
            const nonce = Buffer.concat([credentials.mac, Buffer.from([0xd2, 0xfc, btHomeInfoByte]), counter]);
            const decipher = createDecipheriv('aes-128-ccm', credentials.key, nonce, { authTagLength: 4 });
            decipher.setAuthTag(data.subarray(-4));
            data = Buffer.concat([decipher.update(data.subarray(1, -8)), decipher.final()]);
            this.encryptionCounter = counter.readUInt32LE();
        } else if (credentials) {
            throw new Error('Unencrypted BTHome frame from a device with a bindkey');
        } else {
            data = data.subarray(1);
        }

        const multilevelSensors: BTHomeMultilevelSensorData[] = [];
        const binarySensors: BTHomeBinarySensorData[] = [];
        const specialSensors: SpecialSensors[] = [];
        const events: BTHomeEvent[] = [];

        while (data.length > 0) {
            const objectId = data[0];
            if (objectId === 0x00) {
                this.packetId = data[1];
                data = data.slice(2);
            } else if (multilevelSensorDefinitions.has(objectId)) {
                const def = multilevelSensorDefinitions.get(objectId)!;
                let value = def.signed ? data.readIntLE(1, def.size) : data.readUIntLE(1, def.size);
                if (def.factor) {
                    value = applyFactor(value, def.factor);
                }
                const sensorData: BTHomeMultilevelSensorData = {
                    label: def.label,
                    value,
                };
                if (def.unit) {
                    sensorData.unit = def.unit;
                }
                if (def.states) {
                    sensorData.states = def.states;
                }
                multilevelSensors.push(sensorData);

                data = data.slice(1 + def.size);
            } else if (binarySensorDefinitions.has(objectId)) {
                const def = binarySensorDefinitions.get(objectId)!;
                const sensorData: BTHomeBinarySensorData = {
                    label: def.label,
                    value: data[1] === 0x01,
                    states: def.states,
                };
                binarySensors.push(sensorData);

                data = data.slice(2);
            } else if (objectId === 0x3a) {
                // button event
                const eventId = data[1];

                const event: BTHomeEvent = {
                    type: 'button',
                };
                // 0x00: no event in this slot
                const name = buttonEvents.get(eventId);
                if (name) {
                    event.event = name;
                }
                events.push(event);

                data = data.slice(2);
            } else if (objectId === 0x3c) {
                // button event
                const eventId = data[1];

                const event: BTHomeEvent = {
                    type: 'dimmer',
                };
                if (eventId !== 0x00) {
                    event.event = {
                        // @ts-expect-error
                        event: (['rotate left', 'rotate right'] as const)[eventId - 1],
                        steps: data[2],
                    };
                }
                events.push(event);

                data = data.slice(3);
            } else if (objectId === 0x50) {
                // unix timestamp UTC
                const timestamp = data.readUInt32LE(1);
                specialSensors.push({
                    type: 'timestamp',
                    value: new Date(timestamp * 1000),
                });
                data = data.slice(5);
            } else if (objectId === 0x53) {
                // text sensor (utf8)
                const length = data[1];
                const value = data.slice(2, 2 + length).toString('utf8');
                specialSensors.push({
                    type: 'text',
                    value,
                });
                data = data.slice(2 + length);
            } else if (objectId === 0x54) {
                // raw sensor
                const length = data[1];
                const value = data.slice(2, 2 + length);
                specialSensors.push({
                    type: 'raw',
                    value,
                });
                data = data.slice(2 + length);
            } else if (deviceInformationSizes.has(objectId)) {
                // device type and firmware version: no sensor values
                data = data.slice(1 + deviceInformationSizes.get(objectId)!);
            } else {
                // The length of an unknown object is unknown, so nothing after it can be read. The objects are
                // sent in the order of their IDs, so the ones read until here are complete and stay valid.
                this.unsupportedObjectId = objectId;
                break;
            }
        }

        this.multilevelSensors = multilevelSensors;
        this.binarySensors = binarySensors;
        this.specialSensors = specialSensors;
        this.events = events;
    }

    public readonly btHomeVersion: number;
    public readonly encrypted: boolean;
    public readonly triggerBased: boolean;
    /** The counter of an encrypted advertisement, it increases with every packet */
    public readonly encryptionCounter?: number;

    public readonly packetId?: number;
    /** The first object ID this parser does not know; it stopped reading there */
    public readonly unsupportedObjectId?: number;

    public readonly multilevelSensors: readonly BTHomeMultilevelSensorData[];
    public readonly binarySensors: readonly BTHomeBinarySensorData[];
    public readonly specialSensors: readonly SpecialSensors[];
    public readonly events: readonly BTHomeEvent[];
}
