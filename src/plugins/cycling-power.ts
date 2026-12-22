import type { Plugin } from './plugin';

/** The Cycling Power service of the Bluetooth specification */
const SERVICE = '1818';

/**
 * Cycling power sensors, e.g. crank arms and smart trainers. They advertise the service, but no values:
 * those come as notifications of a connection, which is switched on per device in the Device Manager.
 */
const plugin: Plugin<true> = {
    name: 'cycling-power',
    description: 'Cycling power sensors',
    advertisedServices: [SERVICE],
    isHandling: peripheral => peripheral.advertisement?.serviceUuids?.includes(SERVICE) ?? false,
    createContext: () => true,
    defineObjects: () => ({
        device: { common: undefined, native: { sensor: 'cycling-power' } },
        channels: undefined,
        states: [],
    }),
    getValues: () => undefined,
};

export default plugin as Plugin;
