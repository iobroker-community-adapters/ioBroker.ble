/*!
 * Plugin for Xiaomi devices using the fe95 characteristic
 */

import type {} from '../lib/adapter-config';
import { Global as _ } from '../lib/global';
import { getBindkey } from './lib/bindkeys';
import type { PeripheralInfo } from '../lib/scanProcessInterface';
import { XiaomiAdvertisement, type XiaomiEvent } from './lib/xiaomi_protocol';
import { PacketCounters } from './lib/packet_counters';
import { parseAddress } from './lib/device_commands';
import { syncLywsd02Clock } from './lib/lywsd02_clock';
import { type DeviceObjectDefinition, type Plugin, type StateObjectDefinition } from './plugin';

/** MiBeacon product ID of the LYWSD02 clock */
const LYWSD02 = 0x045b;

interface XiaomiContext {
    /** The device is an LYWSD02, its clock can be set */
    clock?: boolean;
    event?: XiaomiEvent;
    /** Values of a frame that the device sent before, they are no new events */
    repeated?: string[];
}

/**
 * The bindkey of a device
 *
 * @param mac the MAC address of the device, 12 hex digits in lower case
 */
function findBindkey(mac: string): Buffer | undefined {
    let key: string | undefined;
    try {
        key = getBindkey(mac, _.adapter.config.xiaomiBindkeys);
    } catch {
        _.adapter.log.warn('Xiaomi bindkey configuration is invalid.');
    }
    return key ? Buffer.from(key, 'hex') : undefined;
}

function parseAdvertisement(data: Buffer, address: string): XiaomiAdvertisement | undefined {
    // try to parse the data
    let advertisement: XiaomiAdvertisement;
    try {
        advertisement = new XiaomiAdvertisement(data, address, findBindkey);
    } catch {
        _.adapter.log.debug(`xiaomi >> failed to parse data`);
        return;
    }

    if (!advertisement.hasEvent || advertisement.isBindingFrame) {
        _.adapter.log.debug(`xiaomi >> The device is not fully initialized.`);
        _.adapter.log.debug(`xiaomi >> Use its app to complete the initialization.`);
        return;
    }

    // succesful - return it
    return advertisement;
}

const frameCounters = new PacketCounters();

// Remember devices that sent a valid event for 1h, counted from their last valid event
const testValidity = 1000 * 3600;
const recognizedPeripherals = new Map<string, number>();

const plugin: Plugin<XiaomiContext> = {
    name: 'Xiaomi',
    description: 'Xiaomi devices',

    advertisedServices: ['fe95'],
    isHandling: p => {
        // If the peripheral has no serviceData with UUID fe95, this is not for us
        if (
            !p.advertisement ||
            !p.advertisement.serviceData ||
            !p.advertisement.serviceData.some(entry => entry.uuid === 'fe95')
        ) {
            return false;
        }

        const mac = p.address.toLowerCase();
        const cached = recognizedPeripherals.get(mac);
        if (cached != undefined && cached >= Date.now() - testValidity) {
            // this device sent a valid event recently
            return true;
        }

        // Try to parse advertisement data as a XiaomiEvent to see if this is for us.
        // A status or incomplete frame can precede an event from the same device, so only a success is
        // remembered. A receiver may also deliver several frames of the service.
        const recognized = p.advertisement.serviceData.some(
            ({ uuid, data }) => uuid === 'fe95' && parseAdvertisement(data, p.address)?.event != undefined,
        );
        if (!recognized) {
            recognizedPeripherals.delete(mac);
            return false;
        }
        recognizedPeripherals.set(mac, Date.now());
        return true;
    },

    createContext: (peripheral: PeripheralInfo) => {
        let merged: XiaomiEvent | undefined;
        let valid = false;
        const repeated = new Set<string>();
        // Some receivers collect multiple frames of the same service in order.
        // Keep the most recent value of each measurement carried in those frames.
        for (const { uuid, data } of peripheral.advertisement?.serviceData ?? []) {
            if (uuid !== 'fe95') {
                continue;
            }
            _.adapter.log.debug(`xiaomi >> got data: ${data.toString('hex')}`);
            const advertisement = parseAdvertisement(data, peripheral.address);
            if (advertisement?.event == undefined) {
                continue;
            }
            valid = true;
            const frame = frameCounters.check(peripheral.address, advertisement.frameCounter);
            if (frame !== 'ignore') {
                Object.assign((merged ??= {}), advertisement.event);
                for (const id of Object.keys(advertisement.event)) {
                    if (frame === 'same') {
                        repeated.add(id);
                    } else {
                        repeated.delete(id);
                    }
                }
            }
        }
        if (valid) {
            // Still recognized: a status frame after the hour must not go to the default plugin
            recognizedPeripherals.set(peripheral.address.toLowerCase(), Date.now());
        }
        const clock = peripheral.advertisement?.serviceData?.some(
            ({ uuid, data }) => uuid === 'fe95' && data.length >= 4 && data.readUInt16LE(2) === LYWSD02,
        );
        return (
            merged && {
                event: merged,
                ...(clock ? { clock } : {}),
                ...(repeated.size ? { repeated: [...repeated] } : {}),
            }
        );
    },

    defineObjects: (context: XiaomiContext) => {
        if (context == undefined || context.event == undefined) {
            return;
        }

        const deviceObject: DeviceObjectDefinition = {
            // no special definitions neccessary
            common: undefined,
            native: context.clock ? { sensor: 'lywsd02' } : undefined,
        };

        // no channels

        const stateObjects: StateObjectDefinition[] = [];

        const ret = {
            device: deviceObject,
            channels: undefined,
            states: stateObjects,
        };

        const event = context.event;
        if ('temperature' in event) {
            stateObjects.push({
                id: 'temperature',
                common: {
                    role: 'value',
                    name: 'Temperature',
                    type: 'number',
                    unit: '°C',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if ('humidity' in event) {
            stateObjects.push({
                id: 'humidity',
                common: {
                    role: 'value',
                    name: 'Relative Humidity',
                    type: 'number',
                    unit: '%rF',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if ('illuminance' in event) {
            stateObjects.push({
                id: 'illuminance',
                common: {
                    role: 'value',
                    name: 'Illuminance',
                    type: 'number',
                    unit: 'lux',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if ('moisture' in event) {
            stateObjects.push({
                id: 'moisture',
                common: {
                    role: 'value',
                    name: 'Moisture',
                    desc: 'Moisture of the soil',
                    type: 'number',
                    unit: '%',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if ('fertility' in event) {
            stateObjects.push({
                id: 'fertility',
                common: {
                    role: 'value',
                    name: 'Fertility',
                    desc: 'Fertility of the soil',
                    type: 'number',
                    unit: 'µS/cm',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if ('battery' in event) {
            stateObjects.push({
                id: 'battery',
                common: {
                    role: 'value',
                    name: 'Battery',
                    desc: 'Battery status of the sensor',
                    type: 'number',
                    unit: '%',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if ('kettleStatus' in event) {
            stateObjects.push({
                id: 'kettleStatus',
                common: {
                    role: 'value',
                    name: 'Kettle status',
                    desc: 'What the kettle is currently doing',
                    type: 'number',
                    read: true,
                    write: false,
                    states: {
                        0: 'Idle',
                        1: 'Heating',
                        2: 'Cooling',
                        3: 'Keeping warm',
                    },
                },
                native: undefined,
            });
        }
        if ('switch' in event) {
            stateObjects.push({
                id: 'switch',
                common: {
                    role: 'indicator',
                    name: 'Switched on',
                    desc: 'Whether the device is switched on, e.g. the mosquito repellent',
                    type: 'boolean',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if ('consumable' in event) {
            stateObjects.push({
                id: 'consumable',
                common: {
                    role: 'value',
                    name: 'Consumable',
                    desc: 'What is left of the consumable, e.g. the tablet of the mosquito repellent',
                    type: 'number',
                    unit: '%',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        for (const [id, role, name] of [
            ['contactOpen', 'sensor.door', 'Door or window open'],
            ['doorLeftOpen', 'indicator.alarm', 'Door or window left open'],
        ] as const) {
            if (id in event) {
                stateObjects.push({
                    id,
                    common: { role, name, type: 'boolean', read: true, write: false },
                    native: undefined,
                });
            }
        }

        if ('dimmerAction' in event) {
            stateObjects.push({
                id: 'dimmerAction',
                common: { name: 'Dimmer action', type: 'string', role: 'text', read: true, write: false },
                native: undefined,
            });
        }
        if ('dimmerSteps' in event) {
            stateObjects.push({
                id: 'dimmerSteps',
                common: {
                    name: 'Dimmer steps in the last rotation',
                    type: 'number',
                    role: 'value',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }

        // Create objects for unknown events
        for (const key of Object.keys(event)) {
            if (key.startsWith('unknown ')) {
                stateObjects.push({
                    id: key.replace(/[()]+/g, '').replace(' ', '_'),
                    common: {
                        role: 'value',
                        name: key,
                        type: 'number',
                        read: true,
                        write: false,
                    },
                    native: undefined,
                });
            }
        }

        return ret;
    },
    getValues: (context: XiaomiContext) => {
        if (context == null || context.event == null) {
            return;
        }

        for (const [prop, value] of Object.entries(context.event)) {
            _.adapter.log.debug(`xiaomi >> got ${prop} update => ${value}`);
        }
        // The event is simply the value dictionary itself
        return context.event;
    },
    getEvents: context =>
        ['dimmerAction', 'dimmerSteps'].filter(
            id => context?.event && id in context.event && !context.repeated?.includes(id),
        ),
    commands: {
        /** sendTo("ble.0", "syncLywsd02Clock", { address }) */
        syncLywsd02Clock: async (message, context) => {
            const time = await syncLywsd02Clock(context, parseAddress(message.address));
            return { time };
        },
    },
};

export = plugin as Plugin;
