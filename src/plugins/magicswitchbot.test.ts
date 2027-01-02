import { expect } from 'chai';
import type { PeripheralInfo } from '../lib/scanProcessInterface';
import { testContext } from './lib/command_context.test';
import plugin from './magicswitchbot';

function packet(hex: string): PeripheralInfo {
    return {
        address: 'aa:bb:cc:dd:ee:ff',
        advertisement: { manufacturerData: Buffer.from(hex, 'hex') },
    } as PeripheralInfo;
}

describe('MagicSwitchBot advertisements', () => {
    it('reads the battery and whether the device has a password configured', () => {
        const advertisement = packet('0205aabbccddeeff64010000');
        expect(plugin.isHandling(advertisement)).to.be.true;
        expect(plugin.getValues(plugin.createContext(advertisement)!)).to.deep.equal({
            battery: 100,
            passwordEnabled: true,
        });
        expect(plugin.createContext(packet('0205ffeeddccbbaa00000000'))).to.deep.equal({
            battery: 0,
            passwordEnabled: false,
        });
    });

    it('ignores payloads from other companies or addresses and invalid values', () => {
        for (const hex of [
            '0305aabbccddeeff64010000',
            '0205aabbccddeeee64010000',
            '0205aabbccddeeff65010000',
            '0205aabbccddeeff64020000',
            '0205aabbccddeeff640100',
        ]) {
            expect(plugin.isHandling(packet(hex))).to.be.false;
        }
    });
});

describe('MagicSwitchBot command runMagicSwitchBotAction', () => {
    const command = plugin.commands!.runMagicSwitchBotAction;
    const context = testContext(() => Promise.reject(new Error('must not connect')));

    it('rejects invalid addresses, actions and PINs before connecting', async () => {
        for (const [message, error] of [
            [{ address: 'nope', action: 'on' }, /address/],
            [{ address: 'aa:bb:cc:dd:ee:ff', action: 'toggle' }, /action/],
            [{ address: 'aa:bb:cc:dd:ee:ff', action: 'on', pin: 1234 }, /pin/],
            [{ address: 'aa:bb:cc:dd:ee:ff', action: 'on', pin: '12345' }, /pin/],
        ] as const) {
            let thrown: Error | undefined;
            try {
                await command(message, context);
            } catch (e) {
                thrown = e as Error;
            }
            expect(thrown?.message).to.match(error);
        }
    });
});
