import { expect } from 'chai';
import { PacketCounters, REPEAT_WINDOW_MS } from './packet_counters';

describe('packet counters => ', () => {
    it('skips copies and older packets, also when the counter starts again at 0', () => {
        const counters = new PacketCounters();
        expect(counters.isOldOrRepeated('a', 254, 'x', 0)).to.be.false;
        expect(counters.isOldOrRepeated('A', 254, 'x', 100)).to.be.true;
        expect(counters.isOldOrRepeated('a', 253, 'x', 200)).to.be.true;
        expect(counters.isOldOrRepeated('a', 1, 'x', 300)).to.be.false;
        expect(counters.isOldOrRepeated('a', 255, 'x', 400)).to.be.true;
        expect(counters.isOldOrRepeated('b', 1, 'x', 400)).to.be.false;
    });

    it('accepts any other packet some time after the last accepted one', () => {
        const counters = new PacketCounters();
        const later = REPEAT_WINDOW_MS + 1;
        counters.isOldOrRepeated('a', 80, 'x', 0);
        expect(counters.isOldOrRepeated('a', 0, 'x', later - 1)).to.be.true;
        expect(counters.isOldOrRepeated('a', 0, 'x', later)).to.be.false;
        // a device that always sends the same counter
        expect(counters.isOldOrRepeated('a', 0, 'y', later + 1)).to.be.true;
        expect(counters.isOldOrRepeated('a', 0, 'y', 2 * later)).to.be.false;
    });

    it('skips the last packet as long as the device keeps sending it', () => {
        const counters = new PacketCounters();
        counters.isOldOrRepeated('a', 80, 'x', 0);
        expect(counters.isOldOrRepeated('a', 80, 'x', 5000)).to.be.true;
        expect(counters.isOldOrRepeated('a', 80, 'x', 3600000)).to.be.true;
        expect(counters.isOldOrRepeated('a', 81, 'x', 3600001)).to.be.false;
    });
});
