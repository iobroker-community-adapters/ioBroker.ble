import type { Plugin } from './plugin';

/** The service with the live values of the Flower Power */
const LIVE_SERVICE = '39e1fa0084a811e2afba0002a5d5c51b';

/**
 * Parrot Flower Power plant sensors. Their advertisements carry no values: those are read through a
 * connection, which is switched on per device in the Device Manager.
 */
const plugin: Plugin<true> = {
    name: 'parrot',
    description: 'Parrot Flower Power',
    advertisedServices: [LIVE_SERVICE],
    isHandling: ({ advertisement }) =>
        !!advertisement &&
        (/^flower power/i.test(advertisement.localName ?? '') ||
            (advertisement.serviceUuids?.includes(LIVE_SERVICE) ?? false)),
    createContext: () => true,
    defineObjects: () => ({
        device: { common: undefined, native: { sensor: 'flower-power' } },
        channels: undefined,
        states: [],
    }),
    getValues: () => undefined,
};

export default plugin as Plugin;
