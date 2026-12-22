import { expect } from 'chai';
import { ScanCycle } from './scan-cycle';

const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

describe('scan cycle => ', () => {
    it('alternates between pause and scan until it is stopped', async () => {
        const calls: string[] = [];
        const cycle = new ScanCycle(
            40,
            20,
            () => calls.push('pause'),
            () => calls.push('resume'),
        );
        cycle.start();
        await wait(70);
        cycle.stop();
        await wait(50);
        expect(calls).to.deep.equal(['pause', 'resume', 'pause']);
        expect(cycle.paused).to.be.false;
    });

    it('does not pause without an interval longer than the window', async () => {
        const calls: string[] = [];
        for (const interval of [0, 10]) {
            const cycle = new ScanCycle(
                interval,
                10,
                () => calls.push('pause'),
                () => {},
            );
            cycle.start();
            await wait(30);
            cycle.stop();
        }
        expect(calls).to.be.empty;
    });
});
