import { expect } from 'chai';
import { PacketCounters, REPEAT_WINDOW_MS } from './packet_counters';

describe('packet counters => ', () => {
    it('skips copies and older packets, also when the counter starts again at 0', () => {
        const counters = new PacketCounters();
        expect(counters.check('a', 254, 0)).to.equal('new');
        expect(counters.check('A', 254, 100)).to.equal('ignore');
        expect(counters.check('a', 253, 200)).to.equal('ignore');
        expect(counters.check('a', 1, 300)).to.equal('new');
        expect(counters.check('a', 255, 400)).to.equal('ignore');
        expect(counters.check('b', 1, 400)).to.equal('new');
    });

    it('accepts any counter some time after the last accepted packet', () => {
        const counters = new PacketCounters();
        counters.check('a', 80, 0);
        expect(counters.check('a', 80, REPEAT_WINDOW_MS)).to.equal('ignore');
        expect(counters.check('a', 0, REPEAT_WINDOW_MS + 1)).to.equal('new');
    });

    it('recognizes the last packet when the device keeps sending it', () => {
        const counters = new PacketCounters();
        const step = REPEAT_WINDOW_MS + 1;
        expect(counters.check('a', 80, 0)).to.equal('new');
        expect(counters.check('a', 80, step)).to.equal('same');
        expect(counters.check('a', 80, 2 * step)).to.equal('same');
        expect(counters.check('a', 81, 2 * step + 1)).to.equal('new');
    });
});
