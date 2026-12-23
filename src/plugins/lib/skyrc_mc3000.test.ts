import { expect } from 'chai';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { controlMc3000Slot, parseSlot, readMc3000Slot } from './skyrc_mc3000';

const ADDRESS = 'aa:bb:cc:11:22:33';
/** Slot 1 and 2 */
const status = '0f55000000000414561051000004f91b001d70d8';
const status2 = '0f55010000000414561051000004f91b001d70d9';
const query2 = '0f55010000000000000000000000000000000065';

/**
 * A charger that answers requests
 *
 * @param answers the notifications after each request, by the request
 * @param properties the properties of the characteristic
 */
function fakeCharger(
    answers: Record<string, string[]>,
    properties = ['writeWithoutResponse', 'notify'],
): { context: PluginCommandContext; log: string[] } {
    const log: string[] = [];
    let notify: (data: Buffer) => void = () => {};
    const connection: PluginGattConnection = {
        characteristics: [{ serviceUuid: 'ffe0', uuid: 'ffe1', properties }],
        subscribe: (characteristic, onData, service) => {
            log.push(`subscribe ${service}/${characteristic}`);
            notify = onData;
            return Promise.resolve();
        },
        write: (_characteristic, data, withoutResponse) => {
            const request = data.toString('hex');
            log.push(`${withoutResponse ? 'command' : 'request'} ${request}`);
            answers[request]?.forEach(answer => notify(Buffer.from(answer, 'hex')));
            return Promise.resolve();
        },
        read: () => Promise.reject(new Error('not used')),
        disconnect: () => {
            log.push('disconnect');
            return Promise.resolve();
        },
    };
    return { context: { connect: () => Promise.resolve(connection) }, log };
}

async function errorOf(promise: Promise<unknown>): Promise<string> {
    try {
        await promise;
    } catch (e) {
        return (e as Error).message;
    }
    throw new Error('the promise did not reject');
}

describe('SkyRC MC3000 => ', () => {
    it('reads a slot and ignores frames of other slots and corrupt ones', async () => {
        const query = '0f55000000000000000000000000000000000064';
        const charger = fakeCharger({ [query]: [status2, `${status.slice(0, -2)}00`, status] });
        expect(await readMc3000Slot(charger.context, ADDRESS, 1)).to.deep.equal({
            slot: 1,
            status: 4,
            elapsedSeconds: 5206,
            voltage: 4.177,
            current: 0,
            capacity: 1273,
            temperature: 27,
        });
        expect(charger.log).to.deep.equal(['subscribe ffe0/ffe1', `command ${query}`, 'disconnect']);
    });

    it('starts and stops the program of a slot after the charger has answered the query', async () => {
        const start = '0f05020000000000000000000000000000000016';
        const stop = '0ffe02000000000000000000000000000000000f';
        const charger = fakeCharger(
            {
                [query2]: [status2],
                [start]: [`0f0502f0ffff${'00'.repeat(13)}04`],
                [stop]: [`0ffe02f0ffff${'00'.repeat(13)}fd`],
            },
            ['write', 'notify'],
        );
        await controlMc3000Slot(charger.context, ADDRESS, 2, 'start');
        await controlMc3000Slot(charger.context, ADDRESS, 2, 'stop');
        expect(charger.log.filter(entry => entry.startsWith('request'))).to.deep.equal([
            `request ${query2}`,
            `request ${start}`,
            `request ${query2}`,
            `request ${stop}`,
        ]);
    });

    it('sends no control command to a device that does not answer like the charger', async () => {
        const other = fakeCharger({});
        expect(await errorOf(controlMc3000Slot(other.context, ADDRESS, 2, 'start', 20))).to.match(/did not answer/);
        expect(other.log).to.deep.equal(['subscribe ffe0/ffe1', `command ${query2}`, 'disconnect']);
    });

    it('accepts only the slots 1 to 4', () => {
        expect(parseSlot(4)).to.equal(4);
        for (const slot of [0, 5, 1.5, '1', undefined]) {
            expect(() => parseSlot(slot)).to.throw(/slot must be/);
        }
    });
});
