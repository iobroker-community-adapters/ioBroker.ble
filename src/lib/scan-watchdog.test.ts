import { expect } from 'chai';
import { ScanWatchdog } from './scan-watchdog';

describe('scan watchdog => ', () => {
    it('fires only after the timeout without anything received', () => {
        let time = 0;
        let timer: { at: number; callback: () => void } | undefined;
        let fired = 0;
        const watchdog = new ScanWatchdog(
            {
                setTimeout: (callback, ms) => (timer = { at: time + ms, callback }),
                clearTimeout: () => (timer = undefined),
            },
            1000,
            () => fired++,
            () => time,
        );
        const advance = (to: number): void => {
            while (timer && timer.at <= to) {
                const { at, callback } = timer;
                timer = undefined;
                time = at;
                callback();
            }
            time = to;
        };
        watchdog.start();
        advance(800);
        watchdog.seen();
        advance(1799);
        expect(fired).to.equal(0);
        advance(1800);
        expect(fired).to.equal(1);
        watchdog.start();
        watchdog.stop();
        advance(10_000);
        expect(fired).to.equal(1);
    });
});
