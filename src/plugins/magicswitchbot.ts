import type { PeripheralInfo } from '../lib/scanProcessInterface';
import { runMagicSwitchBotAction } from './lib/magicswitchbot_actions';
import type { Plugin } from './plugin';

const companyId = 0x0502;

interface BotReading {
    battery: number;
    passwordEnabled: boolean;
}

function readBot(peripheral: PeripheralInfo): BotReading | undefined {
    const data = peripheral.advertisement?.manufacturerData;
    if (!data || data.length !== 12 || data.readUInt16LE() !== companyId) {
        return;
    }
    const mac = peripheral.address?.replace(/[:-]/g, '').toLowerCase();
    const embeddedMac = data.subarray(2, 8);
    const reverse = Buffer.from(embeddedMac).reverse().toString('hex');
    if (!mac || (embeddedMac.toString('hex') !== mac && reverse !== mac)) {
        return;
    }
    const battery = data[8];
    const password = data[9];
    if (battery > 100 || password > 1) {
        return;
    }
    return { battery, passwordEnabled: password === 1 };
}

const plugin: Plugin<BotReading> = {
    name: 'magicswitchbot',
    description: 'MagicSwitchBot advertisements',
    advertisedServices: [],
    manufacturerIds: [companyId],
    isHandling: peripheral => readBot(peripheral) != null,
    createContext: readBot,
    defineObjects: () => ({
        device: { common: { name: 'MagicSwitchBot' } },
        channels: undefined,
        states: [
            {
                id: 'battery',
                common: {
                    name: 'Battery',
                    role: 'value.battery',
                    type: 'number',
                    unit: '%',
                    read: true,
                    write: false,
                },
            },
            {
                id: 'passwordEnabled',
                common: {
                    name: 'Device password enabled',
                    role: 'indicator',
                    type: 'boolean',
                    read: true,
                    write: false,
                },
            },
        ],
    }),
    getValues: reading => ({ ...reading }),
    commands: {
        /** sendTo("ble.0", "runMagicSwitchBotAction", { address, action: "on" | "off" | "push", pin? }) */
        runMagicSwitchBotAction: async (message, context) => {
            const { address, action, pin } = message;
            if (typeof address !== 'string' || !/^(?:[0-9a-f]{2}[:-]?){5}[0-9a-f]{2}$/i.test(address.trim())) {
                throw new Error('address must be a Bluetooth MAC address');
            }
            if (action !== 'on' && action !== 'off' && action !== 'push') {
                throw new Error('action must be on, off or push');
            }
            if (pin !== undefined && (typeof pin !== 'string' || !/^\d{6}$/.test(pin))) {
                throw new Error('pin must be a six-digit string');
            }
            const mac = address.trim().replace(/[:-]/g, '').toLowerCase();
            await runMagicSwitchBotAction(context, mac.match(/../g)!.join(':'), action, pin);
            return { action };
        },
    },
};

export default plugin;
