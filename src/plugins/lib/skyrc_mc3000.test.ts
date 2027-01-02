import { expect } from 'chai';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { connectedContext } from './command_context.test';
import { controlMc3000Slot, parseSlot, readMc3000Slot } from './skyrc_mc3000';

const ADDRESS = 'aa:bb:cc:11:22:33';
/** Slot 1 and 2 */
const status = '0f55000000000414561051000004f91b001d70d8';
const status2 = '0f55010000000414561051000004f91b001d70d9';
/** Slot 2 with another status code */
function slot2(code: number): string {
    const frame = Buffer.from(status2, 'hex');
    frame[6] = code;
    frame[19] = frame.subarray(0, 19).reduce((sum, byte) => sum + byte, 0);
    return frame.toString('hex');
}
const query2 = '0f55010000000000000000000000000000000065';

/**
 * A charger that answers requests
 *
 * @param answers the notifications after each request, by the request
 * @param properties the properties of the characteristic
 * @param slotCodes the status codes of slot 2, one per query, the last one stays
 */
function fakeCharger(
    answers: Record<string, string[]>,
    properties = ['writeWithoutResponse', 'notify'],
    slotCodes: number[] = [],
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
            const code = request === query2 ? (slotCodes.length > 1 ? slotCodes.shift() : slotCodes[0]) : undefined;
            const list = code === undefined ? answers[request] : [slot2(code)];
            list?.forEach(answer => notify(Buffer.from(answer, 'hex')));
            return Promise.resolve();
        },
        read: () => Promise.reject(new Error('not used')),
        disconnect: () => {
            log.push('disconnect');
            return Promise.resolve();
        },
    };
    return { context: connectedContext(connection), log };
}

const start = '0f05020000000000000000000000000000000016';
const stop = '0ffe02000000000000000000000000000000000f';
const confirmations = {
    [start]: [`0f0502f0ffff${'00'.repeat(13)}04`],
    [stop]: [`0ffe02f0ffff${'00'.repeat(13)}fd`],
};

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
        const charger = fakeCharger(
            confirmations,
            ['write', 'notify'],
            // idle before and shortly after the start, then charging
            [0, 0, 1],
        );
        await controlMc3000Slot(charger.context, ADDRESS, 2, 'start', 20, 0);
        await controlMc3000Slot(charger.context, ADDRESS, 2, 'stop');
        expect(charger.log.filter(entry => entry.startsWith('request'))).to.deep.equal([
            `request ${query2}`,
            `request ${start}`,
            `request ${query2}`,
            `request ${query2}`,
            `request ${query2}`,
            `request ${stop}`,
        ]);
    });

    it('does not start a slot that is finished or shows an error, but stops it', async () => {
        for (const [code, message] of [
            [4, /finished, send stop first/],
            [135, /error 135, send stop first/],
        ] as const) {
            const charger = fakeCharger(confirmations, undefined, [code]);
            expect(await errorOf(controlMc3000Slot(charger.context, ADDRESS, 2, 'start', 20, 0))).to.match(message);
            expect(charger.log).not.to.include(`command ${start}`);
            await controlMc3000Slot(charger.context, ADDRESS, 2, 'stop');
            expect(charger.log).to.include(`command ${stop}`);
        }
    });

    it('reports a start that was confirmed but not carried out', async () => {
        for (const [codes, message] of [
            [[0], /does not run/],
            [[0, 139], /error 139 after the start/],
        ] as const) {
            const charger = fakeCharger(confirmations, undefined, [...codes]);
            expect(await errorOf(controlMc3000Slot(charger.context, ADDRESS, 2, 'start', 20, 0))).to.match(message);
            expect(charger.log.at(-1)).to.equal('disconnect');
        }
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
