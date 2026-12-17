import { Global as _ } from '../lib/global';
import {
    BTHomeAdvertisement,
    type BTHomeBinarySensorData,
    type BTHomeCredentials,
    type BTHomeEvent,
    type BTHomeMultilevelSensorData,
    type SpecialSensors,
} from './lib/bthome_protocol';
import { getServiceData, type DeviceObjectDefinition, type Plugin, type StateObjectDefinition } from './plugin';

interface BTHomeContext {
    readonly packetId?: number;
    readonly multilevelSensors: readonly BTHomeMultilevelSensorData[];
    readonly binarySensors: readonly BTHomeBinarySensorData[];
    readonly specialSensors: readonly SpecialSensors[];
    readonly events: readonly BTHomeEvent[];
}

interface BTHomeDevice extends BTHomeCredentials {
    /** The counter of the last authenticated packet, older or repeated packets are ignored */
    lastCounter?: number;
}

let loadedBindkeyConfig: string | undefined;
const devices = new Map<string, BTHomeDevice>();

/**
 * The credentials of a device, from the setting bthomeBindkeys: a JSON list of { address, key }
 *
 * @param address the Bluetooth address of the device
 */
function findDevice(address: string | undefined): BTHomeDevice | undefined {
    const config = _.adapter.config.bthomeBindkeys;
    if (config !== loadedBindkeyConfig) {
        loadedBindkeyConfig = config;
        devices.clear();
        try {
            const rows: unknown = JSON.parse(config || '[]');
            if (Array.isArray(rows)) {
                for (const row of rows) {
                    if (typeof row?.address !== 'string' || typeof row?.key !== 'string') {
                        continue;
                    }
                    const mac = row.address.trim().replace(/[:-]/g, '').toLowerCase();
                    const key = row.key.trim().replace(/-/g, '');
                    if (/^[0-9a-f]{12}$/.test(mac) && /^[0-9a-f]{32}$/i.test(key) && !devices.has(mac)) {
                        devices.set(mac, { mac: Buffer.from(mac, 'hex'), key: Buffer.from(key, 'hex') });
                    }
                }
            }
        } catch {
            _.adapter.log.warn('BTHome bindkey configuration is invalid.');
        }
    }
    return address ? devices.get(address.replace(/[:-]/g, '').toLowerCase()) : undefined;
}

function parseAdvertisement(data: Buffer, device?: BTHomeDevice): BTHomeAdvertisement | undefined {
    // try to parse the data
    let advertisement: BTHomeAdvertisement;
    try {
        advertisement = new BTHomeAdvertisement(data, device);
    } catch (e) {
        _.adapter.log.debug(`bthome >> failed to parse data: ${(e as Error).message}`);
        return;
    }
    if (advertisement.unsupportedObjectId != undefined) {
        _.adapter.log.debug(
            `bthome >> unsupported object ID 0x${advertisement.unsupportedObjectId.toString(16)}, the objects after it are skipped`,
        );
    }

    // succesful - return it
    return advertisement;
}

/**
 * The ID of the state of a label, e.g. "distance_mm" for "distance (mm)".
 * Objects and values must use the same ID, so it may contain no spaces or brackets.
 *
 * @param label the label of the sensor or event
 */
function toStateId(label: string): string {
    return label.toLowerCase().replace(/[()]/g, '').trim().replace(/\s+/g, '_');
}

const plugin: Plugin<BTHomeContext> = {
    name: 'BTHome',
    description: 'BTHome devices',

    advertisedServices: ['fcd2'],
    isHandling: p => {
        return p.advertisement?.serviceData?.some(entry => entry.uuid === 'fcd2');
    },

    createContext: peripheral => {
        const data = getServiceData(peripheral, 'fcd2');
        if (data == undefined) {
            return;
        }

        _.adapter.log.debug(`bthome >> got data: ${data.toString('hex')}`);

        const device = findDevice(peripheral.address);
        const advertisement = parseAdvertisement(data, device);
        if (!advertisement) {
            return;
        }
        if (device && advertisement.encryptionCounter !== undefined) {
            // only authenticated packets with a higher counter than the last one are accepted
            if (device.lastCounter !== undefined && advertisement.encryptionCounter <= device.lastCounter) {
                return;
            }
            device.lastCounter = advertisement.encryptionCounter;
        }

        return {
            packetId: advertisement.packetId,
            multilevelSensors: advertisement.multilevelSensors,
            binarySensors: advertisement.binarySensors,
            specialSensors: advertisement.specialSensors,
            events: advertisement.events,
        };
    },

    defineObjects: context => {
        if (context == undefined) {
            return;
        }

        const deviceObject: DeviceObjectDefinition = {
            // no special definitions neccessary
            common: undefined,
            native: undefined,
        };

        // no channels

        const stateObjects: StateObjectDefinition[] = [];

        const ret = {
            device: deviceObject,
            channels: undefined,
            states: stateObjects,
        };

        const duplicates = new Map<string, number>();

        for (const ms of context.multilevelSensors) {
            const id = toStateId(ms.label);
            const count = duplicates.get(id) ?? 0;
            duplicates.set(id, count + 1);
            const stateId = id + (count > 0 ? `_${count + 1}` : '');
            const stateName = ms.label + (count > 0 ? ` (${count + 1})` : '');

            const stateObject: StateObjectDefinition = {
                id: stateId,
                common: {
                    name: stateName,
                    read: true,
                    write: false,
                    type: 'number',
                    role: 'value',
                    unit: ms.unit,
                    ...(ms.states ? { states: ms.states } : {}),
                },
                native: undefined,
            };
            stateObjects.push(stateObject);
        }

        for (const bs of context.binarySensors) {
            const id = toStateId(bs.label);
            const count = duplicates.get(id) ?? 0;
            duplicates.set(id, count + 1);
            const stateId = id + (count > 0 ? `_${count + 1}` : '');
            const stateName = bs.label + (count > 0 ? ` (${count + 1})` : '');

            const stateObject: StateObjectDefinition = {
                id: stateId,
                common: {
                    name: stateName,
                    read: true,
                    write: false,
                    type: 'boolean',
                    role: 'indicator',
                    states: bs.states,
                },
                native: undefined,
            };
            stateObjects.push(stateObject);
        }

        for (const ss of context.specialSensors) {
            const id = toStateId(ss.type);
            const count = duplicates.get(id) ?? 0;
            duplicates.set(id, count + 1);
            const stateId = id + (count > 0 ? `_${count + 1}` : '');
            const stateName = ss.type + (count > 0 ? ` (${count + 1})` : '');

            if (ss.type === 'text' || ss.type === 'raw') {
                const stateObject: StateObjectDefinition = {
                    id: stateId,
                    common: {
                        name: stateName,
                        read: true,
                        write: false,
                        type: 'string',
                        role: 'text',
                    },
                    native: undefined,
                };
                stateObjects.push(stateObject);
            } else if (ss.type === 'timestamp') {
                const stateObject: StateObjectDefinition = {
                    id: stateId,
                    common: {
                        name: stateName,
                        read: true,
                        write: false,
                        type: 'number',
                        role: 'value.time',
                    },
                    native: undefined,
                };
                stateObjects.push(stateObject);
            }
        }

        for (const evt of context.events) {
            const id = toStateId(evt.type);
            const count = duplicates.get(id) ?? 0;
            duplicates.set(id, count + 1);
            const stateId = id + (count > 0 ? `_${count + 1}` : '');
            const stateName = evt.type + (count > 0 ? ` (${count + 1})` : '');

            if (evt.type === 'button') {
                const stateObject: StateObjectDefinition = {
                    id: stateId,
                    common: {
                        name: stateName,
                        read: true,
                        write: false,
                        type: 'string',
                        role: 'text',
                    },
                    native: undefined,
                };
                stateObjects.push(stateObject);
            } else if (evt.type === 'dimmer') {
                stateObjects.push(
                    {
                        id: stateId,
                        common: {
                            name: stateName,
                            read: true,
                            write: false,
                            type: 'string',
                            role: 'text',
                        },
                        native: undefined,
                    },
                    {
                        id: `${stateId}_steps`,
                        common: {
                            name: `${stateName} steps`,
                            read: true,
                            write: false,
                            type: 'number',
                            role: 'value',
                        },
                        native: undefined,
                    },
                );
            }
        }

        return ret;
    },

    getValues: context => {
        if (context == undefined) {
            return;
        }

        const duplicates = new Map<string, number>();
        const ret: Record<string, any> = {};

        for (const ms of context.multilevelSensors) {
            const id = toStateId(ms.label);
            const count = duplicates.get(id) ?? 0;
            duplicates.set(id, count + 1);

            const stateId = id + (count > 0 ? `_${count + 1}` : '');
            ret[stateId] = ms.value;
        }

        for (const bs of context.binarySensors) {
            const id = toStateId(bs.label);
            const count = duplicates.get(id) ?? 0;
            duplicates.set(id, count + 1);

            const stateId = id + (count > 0 ? `_${count + 1}` : '');
            ret[stateId] = bs.value;
        }

        for (const ss of context.specialSensors) {
            const id = toStateId(ss.type);
            const count = duplicates.get(id) ?? 0;
            duplicates.set(id, count + 1);

            const stateId = id + (count > 0 ? `_${count + 1}` : '');
            if (ss.type === 'text') {
                ret[stateId] = ss.value;
            } else if (ss.type === 'raw') {
                ret[stateId] = ss.value.toString('hex');
            } else if (ss.type === 'timestamp') {
                ret[stateId] = ss.value.getTime();
            }
        }

        for (const evt of context.events) {
            const id = toStateId(evt.type);
            const count = duplicates.get(id) ?? 0;
            duplicates.set(id, count + 1);
            const stateId = id + (count > 0 ? `_${count + 1}` : '');

            ret[stateId] = evt.event ?? null;
            if (evt.type === 'dimmer') {
                ret[`${stateId}_steps`] = evt.event?.steps ?? null;
            }
        }

        return ret;
    },
};

export = plugin as Plugin;
