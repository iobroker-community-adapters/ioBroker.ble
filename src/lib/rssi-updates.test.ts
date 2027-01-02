import { expect } from 'chai';
import { useFakeTimers, type SinonFakeTimers } from 'sinon';
import { RssiUpdates } from './rssi-updates';

const ID = 'ble.0.aa:bb:cc:11:22:33.rssi';

describe('RSSI updates => ', () => {
    let clock: SinonFakeTimers;
    let stored: any;
    let reads: number;
    let writes: number;
    const read = (): Promise<any> => {
        reads++;
        return Promise.resolve(stored);
    };
    const write = (): Promise<void> => {
        writes++;
        return Promise.resolve();
    };

    beforeEach(() => {
        clock = useFakeTimers({ now: 100_000 });
        stored = { val: -60, ts: 99_500 };
        reads = writes = 0;
    });
    afterEach(() => clock.restore());

    it('reads the state once and writes at most once per interval', async () => {
        const updates = new RssiUpdates(read, 1000);
        await updates.update(ID, write);
        expect(writes).to.equal(0);
        clock.tick(501);
        await Promise.all([updates.update(ID, write), updates.update(ID, write)]);
        expect(writes).to.equal(1);
        clock.tick(1001);
        await updates.update(ID, write);
        expect({ reads, writes }).to.deep.equal({ reads: 1, writes: 2 });
    });

    it('writes once when the first advertisements of a new device arrive together', async () => {
        stored = null;
        const updates = new RssiUpdates(read, 1000);
        await Promise.all([updates.update(ID, write), updates.update(ID, write)]);
        expect(writes).to.equal(1);
    });

    it('writes at once after a reset to 0', async () => {
        const updates = new RssiUpdates(read, 1000);
        await updates.update(ID, write);
        updates.observe(ID, { val: 0, ts: Date.now() });
        await updates.update(ID, write);
        expect(writes).to.equal(1);
    });

    it('reads the state again after it was deleted', async () => {
        const updates = new RssiUpdates(read, 1000);
        await updates.update(ID, write);
        stored = null;
        updates.observe(ID, null);
        await updates.update(ID, write);
        expect({ reads, writes }).to.deep.equal({ reads: 2, writes: 1 });
    });

    it('tries again after a failed write', async () => {
        stored = null;
        const updates = new RssiUpdates(read, 1000);
        const error = await updates.update(ID, () => Promise.reject(new Error('no database'))).catch(e => e);
        expect(error.message).to.equal('no database');
        await updates.update(ID, write);
        expect(writes).to.equal(1);
    });
});
