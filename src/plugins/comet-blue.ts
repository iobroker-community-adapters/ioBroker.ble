import { parseSetpoints, readCometBlue, setCometBlueSetpoints } from './lib/comet_blue_actions';
import { parseAddress } from './lib/device_commands';
import type { Plugin } from './plugin';

/** Eurotronic Comet Blue thermostats: no advertisements are decoded, the values are read and written on demand */
const plugin: Plugin<undefined> = {
    name: 'comet-blue',
    description: 'Comet Blue thermostats',
    advertisedServices: [],
    isHandling: () => false,
    createContext: () => undefined,
    defineObjects: () => undefined,
    getValues: () => undefined,
    commands: {
        /** sendTo("ble.0", "readCometBlue", { address, pin }) */
        readCometBlue: (message, context) => readCometBlue(context, parseAddress(message.address), message.pin),
        /** sendTo("ble.0", "setCometBlueSetpoints", { address, pin, manualSetpoint?, ecoSetpoint?, comfortSetpoint? }) */
        setCometBlueSetpoints: async (message, context) => {
            const address = parseAddress(message.address);
            const setpoints = parseSetpoints(message);
            await setCometBlueSetpoints(context, address, message.pin, setpoints);
            return setpoints;
        },
    },
};

export default plugin;
