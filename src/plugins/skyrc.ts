import { parseAddress } from './lib/device_commands';
import { parseSlot, readMc3000Slot } from './lib/skyrc_mc3000';
import type { Plugin } from './plugin';

/** SkyRC MC3000 chargers: no advertisements are decoded, the slots are read on demand */
const plugin: Plugin<undefined> = {
    name: 'skyrc',
    description: 'SkyRC MC3000 chargers',
    advertisedServices: [],
    isHandling: () => false,
    createContext: () => undefined,
    defineObjects: () => undefined,
    getValues: () => undefined,
    commands: {
        /** sendTo("ble.0", "readSkyrcMc3000Slot", { address, slot }) */
        readSkyrcMc3000Slot: async (message, context) =>
            readMc3000Slot(context, parseAddress(message.address), parseSlot(message.slot)),
    },
};

export default plugin;
