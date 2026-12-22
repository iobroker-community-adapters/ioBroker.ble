import { expect } from 'chai';
import { CrashBackoff, isCrashSignal } from './crash-restart';

describe('scanner crash restart => ', () => {
    it('tells crashes from intended ends', () => {
        expect(isCrashSignal('SIGSEGV')).to.be.true;
        expect(isCrashSignal('SIGTERM')).to.be.false;
        expect(isCrashSignal(null)).to.be.false;
    });

    it('waits longer while the crashes continue', () => {
        const backoff = new CrashBackoff();
        const delays = Array.from({ length: 8 }, () => backoff.next(100));
        expect(delays).to.deep.equal([1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000]);
        expect(backoff.next(120_000)).to.equal(1000);
    });
});
