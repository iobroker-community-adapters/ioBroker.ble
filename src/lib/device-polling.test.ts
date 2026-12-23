import { expect } from 'chai';
import { DevicePolling, PermanentError } from './device-polling';

describe('device polling => ', () => {
    it('reads in the interval and retries after a failure', async () => {
        let time = 1_000_000;
        let fail = true;
        const reads: string[] = [];
        const polling = new DevicePolling(
            id => {
                reads.push(id);
                return fail ? Promise.reject(new Error('out of range')) : Promise.resolve();
            },
            () => {},
            { what: 'read', intervalMs: 24 * 3600_000, retryMs: 15 * 60_000 },
            () => time,
        );
        const observe = async (after: number): Promise<number> => {
            time += after;
            polling.observe('a');
            polling.observe('a');
            await polling.idle();
            return reads.length;
        };
        polling.observe('a');
        polling.configure('a', true);
        expect(await observe(0)).to.equal(1);
        expect(await observe(14 * 60_000)).to.equal(1);
        fail = false;
        expect(await observe(60_000)).to.equal(2);
        expect(await observe(23 * 3600_000)).to.equal(2);
        expect(await observe(3600_000)).to.equal(3);
        polling.configure('a', false);
        expect(await observe(48 * 3600_000)).to.equal(3);
    });

    it('warns once and does not retry after a permanent failure, until it is switched on again', async () => {
        let time = 1_000_000;
        const warnings: string[] = [];
        const polling = new DevicePolling(
            () => Promise.reject(new PermanentError('not supported')),
            message => warnings.push(message),
            { what: 'read', intervalMs: 24 * 3600_000, retryMs: 15 * 60_000 },
            () => time,
        );
        polling.configure('a', true);
        for (let i = 0; i < 3; i++) {
            polling.observe('a');
            await polling.idle();
            // any change of the device object
            polling.configure('a', true);
            time += 48 * 3600_000;
        }
        expect(warnings).to.deep.equal(['Could not read a: not supported']);
        polling.configure('a', false);
        polling.configure('a', true);
        polling.observe('a');
        await polling.idle();
        expect(warnings).to.have.length(2);
    });

    it('reads all devices once more when the watched value changes', async () => {
        let offset = -60;
        const reads: string[] = [];
        const polling = new DevicePolling(
            id => {
                reads.push(id);
                return Promise.resolve();
            },
            () => {},
            {
                what: 'read',
                intervalMs: 24 * 3600_000,
                retryMs: 15 * 60_000,
                dueOnChangeOf: () => offset,
            },
            () => 1_000_000,
        );
        polling.configure('a', true);
        polling.configure('b', true);
        const observe = async (): Promise<string> => {
            reads.length = 0;
            for (const id of ['a', 'b', 'a', 'b', 'c']) {
                polling.observe(id);
                await polling.idle();
            }
            return reads.join();
        };
        expect(await observe()).to.equal('a,b');
        expect(await observe()).to.equal('');
        offset = -120;
        expect(await observe()).to.equal('a,b');
        expect(await observe()).to.equal('');
    });
});
