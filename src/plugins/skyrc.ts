import { parseAddress } from './lib/device_commands';
import { controlMc3000Slot, parseSlot, readMc3000Slot } from './lib/skyrc_mc3000';
import type { Plugin } from './plugin';

/** SkyRC MC3000 chargers: no advertisements are decoded, the slots are read and controlled on demand */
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
        /** sendTo("ble.0", "controlSkyrcMc3000Slot", { address, slot, action: "start" | "stop" }) */
        controlSkyrcMc3000Slot: async (message, context) => {
            const address = parseAddress(message.address);
            const slot = parseSlot(message.slot);
            const { action } = message;
            if (action !== 'start' && action !== 'stop') {
                throw new Error('action must be start or stop');
            }
            await controlMc3000Slot(context, address, slot, action);
            return { slot, action };
        },
    },
};

export default plugin;
