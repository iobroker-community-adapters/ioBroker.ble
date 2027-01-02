import { expect } from 'chai';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { testContext } from './command_context.test';
import { cryptBlock, runMagicSwitchBotAction } from './magicswitchbot_actions';

const fast = { answerTimeoutMs: 100, moveTimeMs: 0 };
const token = Buffer.from('a1b2c3d4', 'hex');

interface FakeDevice {
    context: PluginCommandContext;
    actions: number[];
    log: string[];
}

/**
 * A MagicSwitchBot that answers like the real device
 *
 * @param options how the device behaves
 * @param options.pin the PIN set on the device
 * @param options.silent whether the device never answers
 * @param options.reject whether the device rejects the action
 */
function fakeDevice(options: { pin?: string; silent?: boolean; reject?: boolean } = {}): FakeDevice {
    const actions: number[] = [];
    const log: string[] = [];
    let notify: ((data: Buffer) => void) | undefined;
    const answer = (bytes: number[]): void => {
        const block = Buffer.alloc(16, 0x55);
        Buffer.from(bytes).copy(block);
        setImmediate(() => notify?.(cryptBlock(block)));
    };
    const connection: PluginGattConnection = {
        subscribe: (characteristic, onData, service) => {
            log.push(`subscribe ${service}/${characteristic}`);
            notify = onData;
            return Promise.resolve();
        },
        write: (characteristic, data, withoutResponse, service) => {
            log.push(`write ${service}/${characteristic} ${withoutResponse ? 'without' : 'with'} response`);
            const block = cryptBlock(data, true);
            const [command, , length] = block;
            const parameters = block.subarray(3, 3 + length);
            if (options.silent) {
                return Promise.resolve();
            }
            if (command === 0x06) {
                const pinOk = parameters.toString('ascii') === (options.pin ?? '');
                answer(pinOk ? [0x06, 0x02, 4, ...token] : [0x06, 0x03, 0]);
            } else if (command === 0x05) {
                actions.push(parameters[0]);
                const tokenOk = block.subarray(4, 8).equals(token);
                answer([0x05, 0x02, 1, tokenOk && !options.reject ? 0 : 1]);
            }
            return Promise.resolve();
        },
        read: () => Promise.reject(new Error('not used')),
        disconnect: () => {
            log.push('disconnect');
            return Promise.resolve();
        },
    };
    return {
        actions,
        log,
        context: testContext(address => {
            log.push(`connect ${address}`);
            return Promise.resolve(connection);
        }),
    };
}

describe('MagicSwitchBot actions => ', () => {
    it('authenticates, runs the action with the token and disconnects', async () => {
        const device = fakeDevice();
        await runMagicSwitchBotAction(device.context, 'aa:bb:cc:dd:ee:ff', 'on', undefined, fast);
        expect(device.actions).to.deep.equal([1]);
        expect(device.log).to.deep.equal([
            'connect aa:bb:cc:dd:ee:ff',
            'subscribe fee7/36f6',
            'write fee7/36f5 with response',
            'write fee7/36f5 with response',
            'disconnect',
        ]);
    });

    it('sends the PIN of a protected device', async () => {
        const device = fakeDevice({ pin: '123456' });
        await runMagicSwitchBotAction(device.context, 'aa:bb:cc:dd:ee:01', 'push', '123456', fast);
        expect(device.actions).to.deep.equal([2]);
    });

    it('fails on a wrong PIN, a rejected action or no answer, and disconnects', async () => {
        for (const [device, pin, message] of [
            [fakeDevice({ pin: '123456' }), '654321', /PIN/],
            [fakeDevice({ reject: true }), undefined, /rejected/],
            [fakeDevice({ silent: true }), undefined, /did not answer/],
        ] as const) {
            let error: Error | undefined;
            try {
                await runMagicSwitchBotAction(device.context, 'aa:bb:cc:dd:ee:02', 'off', pin, fast);
            } catch (e) {
                error = e as Error;
            }
            expect(error?.message).to.match(message);
            expect(device.log.at(-1)).to.equal('disconnect');
        }
    });

    it('runs the commands for one device one after the other', async () => {
        const device = fakeDevice();
        await Promise.all([
            runMagicSwitchBotAction(device.context, 'aa:bb:cc:dd:ee:03', 'on', undefined, fast),
            runMagicSwitchBotAction(device.context, 'AA:BB:CC:DD:EE:03', 'off', undefined, fast),
        ]);
        expect(device.actions).to.deep.equal([1, 0]);
        expect(device.log.filter(l => l.startsWith('connect') || l === 'disconnect')).to.deep.equal([
            'connect aa:bb:cc:dd:ee:03',
            'disconnect',
            'connect aa:bb:cc:dd:ee:03',
            'disconnect',
        ]);
    });
});
