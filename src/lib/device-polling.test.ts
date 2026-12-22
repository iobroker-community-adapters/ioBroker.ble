import { expect } from 'chai';
import { DevicePolling } from './device-polling';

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
});
