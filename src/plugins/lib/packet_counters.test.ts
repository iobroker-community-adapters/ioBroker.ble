import { expect } from 'chai';
import { PacketCounters, REPEAT_WINDOW_MS } from './packet_counters';

describe('packet counters => ', () => {
    it('skips copies and older packets, also when the counter starts again at 0', () => {
        const counters = new PacketCounters();
        expect(counters.isOldOrRepeated('a', 254, 0)).to.be.false;
        expect(counters.isOldOrRepeated('A', 254, 100)).to.be.true;
        expect(counters.isOldOrRepeated('a', 253, 200)).to.be.true;
        expect(counters.isOldOrRepeated('a', 1, 300)).to.be.false;
        expect(counters.isOldOrRepeated('a', 255, 400)).to.be.true;
        expect(counters.isOldOrRepeated('b', 1, 400)).to.be.false;
    });

    it('accepts any counter some time after the last accepted packet', () => {
        const counters = new PacketCounters();
        counters.isOldOrRepeated('a', 80, 0);
        expect(counters.isOldOrRepeated('a', 80, REPEAT_WINDOW_MS)).to.be.true;
        expect(counters.isOldOrRepeated('a', 0, REPEAT_WINDOW_MS + 1)).to.be.false;
    });
});
