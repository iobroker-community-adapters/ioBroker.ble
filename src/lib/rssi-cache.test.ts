import { expect } from 'chai';
import { RssiCache } from './rssi-cache';

describe('RSSI cache => ', () => {
    it('reads a state once and follows its changes', async () => {
        let reads = 0;
        const cache = new RssiCache(() => Promise.resolve({ val: -50, ts: ++reads }));
        expect((await cache.get('a'))?.ts).to.equal(1);
        expect((await cache.get('a'))?.ts).to.equal(1);
        cache.set('a', { val: 0, ts: 9 });
        expect(await cache.get('a')).to.deep.equal({ val: 0, ts: 9 });
        cache.set('a', null);
        expect((await cache.get('a'))?.ts).to.equal(2);
    });
});
