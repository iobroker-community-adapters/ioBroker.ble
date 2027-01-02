import { Global as _ } from '../lib/global';
import { getBindkey } from './lib/bindkeys';
import {
    BTHomeAdvertisement,
    type BTHomeBinarySensorData,
    type BTHomeCredentials,
    type BTHomeEvent,
    type BTHomeMultilevelSensorData,
    type SpecialSensors,
} from './lib/bthome_protocol';
import { PacketCounters } from './lib/packet_counters';
import { hasPvvxName } from './lib/pvvx_clock';
import { getServiceData, type DeviceObjectDefinition, type Plugin, type StateObjectDefinition } from './plugin';

interface BTHomeContext {
    /** The device has the pvvx firmware, its clock can be set */
    readonly pvvx?: boolean;
    readonly packetId?: number;
    readonly multilevelSensors: readonly BTHomeMultilevelSensorData[];
    readonly binarySensors: readonly BTHomeBinarySensorData[];
    readonly specialSensors: readonly SpecialSensors[];
    readonly events: readonly BTHomeEvent[];
}

/** The counter of the last authenticated packet of each key, older or repeated packets are ignored */
const lastCounters = new Map<string, number>();
const packetIds = new PacketCounters();
/** Without a packet ID and encryption, the same event after this pause is a new one */
const EVENT_PAUSE_MS = 2000;
/** The last packet with an event of each device without a counter */
const lastEvents = new Map<string, { content: string; at: number }>();
/** The table of the settings, a change forgets the counters */
let loadedTable: string | undefined;

interface BTHomeDevice extends BTHomeCredentials {
    /** Identifies the device and its key */
    id: string;
}

/**
 * The credentials of a device, if it has a bindkey
 *
 * @param address the Bluetooth address of the device
 */
function findDevice(address: string | undefined): BTHomeDevice | undefined {
    if (_.adapter.config.bthomeBindkeys !== loadedTable) {
        loadedTable = _.adapter.config.bthomeBindkeys;
        lastCounters.clear();
    }
    let key: string | undefined;
    try {
        key = address ? getBindkey(address, _.adapter.config.bthomeBindkeys) : undefined;
    } catch {
        _.adapter.log.warn('BTHome bindkey configuration is invalid.');
    }
    // BTHome knows only keys of 16 bytes
    if (!address || key?.length !== 32) {
        return;
    }
    const mac = address.replace(/[:-]/g, '').toLowerCase();
    return { id: `${mac} ${key}`, mac: Buffer.from(mac, 'hex'), key: Buffer.from(key, 'hex') };
}

/**
 * Whether the packet of a device without a counter repeats the event of the last one
 *
 * @param address the Bluetooth address of the device
 * @param content the content of the packet
 */
function isRepeatedEvent(address: string, content: string): boolean {
    const now = Date.now();
    const last = lastEvents.get(address);
    // Counted from the last copy, as a device sends them for some time
    lastEvents.set(address, { content, at: now });
    return last?.content === content && now - last.at < EVENT_PAUSE_MS;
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

        const firmware = hasPvvxName(peripheral.advertisement.localName, peripheral.address) ? { pvvx: true } : {};
        const device = findDevice(peripheral.address);
        // Without the key nothing can be read, but the device is recorded, so that the key can be entered there
        if (!device && data.length && data[0] & 1 && data[0] >>> 5 === 2) {
            return { ...firmware, multilevelSensors: [], binarySensors: [], specialSensors: [], events: [] };
        }
        const advertisement = parseAdvertisement(data, device);
        if (!advertisement) {
            return;
        }
        if (device && advertisement.encryptionCounter !== undefined) {
            // only authenticated packets with a higher counter than the last one are accepted
            const lastCounter = lastCounters.get(device.id);
            if (lastCounter !== undefined && advertisement.encryptionCounter <= lastCounter) {
                return;
            }
            lastCounters.set(device.id, advertisement.encryptionCounter);
        }
        const { packetId, multilevelSensors, binarySensors, specialSensors, events } = advertisement;
        const values = { multilevelSensors, binarySensors, specialSensors, events };
        // The decrypted values: the same packet can be encrypted again
        const content = JSON.stringify(values);
        if (packetId !== undefined) {
            if (packetIds.isOldOrRepeated(peripheral.address, packetId, content)) {
                return;
            }
        } else if (advertisement.encryptionCounter === undefined && events.some(({ event }) => event)) {
            if (isRepeatedEvent(peripheral.address, content)) {
                return;
            }
        }

        return { ...firmware, packetId, ...values };
    },

    defineObjects: context => {
        if (context == undefined) {
            return;
        }

        const deviceObject: DeviceObjectDefinition = {
            // no special definitions neccessary
            common: undefined,
            native: context.pvvx ? { sensor: 'pvvx' } : undefined,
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

            if (evt.type === 'button') {
                ret[stateId] = evt.event ?? null;
            } else {
                ret[stateId] = evt.event?.event ?? null;
                ret[`${stateId}_steps`] = evt.event?.steps ?? null;
            }
        }

        return ret;
    },
};

export = plugin as Plugin;
