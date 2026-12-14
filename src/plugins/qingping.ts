import { Global as _ } from '../lib/global';
import type { PeripheralInfo } from '../lib/scanProcessInterface';
import { QingpingAdvertisement, type QingpingEvent } from './lib/qingping_protocol';
import { getServiceData, type DeviceObjectDefinition, type Plugin, type StateObjectDefinition } from './plugin';

const SERVICE_UUID = 'fdcd';

interface QingpingContext {
    event?: QingpingEvent;
}

function parseAdvertisementEvent(data: Buffer): QingpingEvent | undefined {
    try {
        return new QingpingAdvertisement(data).event;
    } catch (e) {
        _.adapter.log.debug(`qingping >> failed to parse data: ${(e as Error).message}`);
        return;
    }
}

// remember tested peripherals by their MAC address for 1h
const testValidity = 1000 * 3600;
const testedPeripherals = new Map<string, { timestamp: number; result: boolean }>();

const plugin: Plugin<QingpingContext> = {
    name: 'Qingping',
    description: 'Handles Qingping temperature and humidity sensors',

    advertisedServices: [SERVICE_UUID],
    isHandling: p => {
        if (!p.advertisement?.serviceData?.some(entry => entry.uuid === SERVICE_UUID)) {
            return false;
        }
        const mac = p.address.toLowerCase();
        const cached = testedPeripherals.get(mac);
        if (cached && cached.timestamp >= Date.now() - testValidity) {
            // we have a recent test result, return it
            return cached.result;
        }
        // fdcd is used by other Qingping devices too: only handle frames with temperature and humidity
        const data = getServiceData(p, SERVICE_UUID);
        const ret = data != undefined && parseAdvertisementEvent(data) != undefined;
        // store the test result
        testedPeripherals.set(mac, {
            timestamp: Date.now(),
            result: ret,
        });
        return ret;
    },

    createContext: (peripheral: PeripheralInfo) => {
        const data = getServiceData(peripheral, SERVICE_UUID);
        if (data == undefined) {
            return;
        }

        _.adapter.log.debug(`qingping >> got data: ${data.toString('hex')}`);

        const event = parseAdvertisementEvent(data);
        if (event == undefined) {
            return;
        }

        return { event };
    },

    defineObjects: (context: QingpingContext) => {
        if (context == undefined || context.event == undefined) {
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

        const event = context.event;
        if (event.temperature !== undefined) {
            stateObjects.push({
                id: 'temperature',
                common: {
                    role: 'value.temperature',
                    name: 'Temperature',
                    type: 'number',
                    unit: '°C',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if (event.humidity !== undefined) {
            stateObjects.push({
                id: 'humidity',
                common: {
                    role: 'value.humidity',
                    name: 'Relative Humidity',
                    type: 'number',
                    unit: '%rF',
                    read: true,
                    write: false,
                },
                native: undefined,
            });
        }
        if (event.battery !== undefined) {
            stateObjects.push({
                id: 'battery',
                common: {
                    role: 'value.battery',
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
        return ret;
    },

    getValues: (context: QingpingContext) => {
        if (context == null || context.event == null) {
            return;
        }

        // The event is simply the value dictionary itself
        return { ...context.event };
    },
};

export = plugin as Plugin;
