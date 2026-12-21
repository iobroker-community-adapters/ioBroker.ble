import { expect } from 'chai';
import { RssiExpiry } from './rssi-expiry';

function setup(): { expiry: RssiExpiry; resets: string[]; advance: (ms: number) => void } {
    let time = 1_000_000;
    let timers: { at: number; callback: () => void }[] = [];
    const resets: string[] = [];
    const expiry = new RssiExpiry(
        {
            setTimeout: (callback, ms) => {
                const timer = { at: time + ms, callback };
                timers.push(timer);
                return timer;
            },
            clearTimeout: timer => (timers = timers.filter(t => t !== timer)),
            reset: id => {
                resets.push(id);
                return Promise.resolve();
            },
            warn: () => {},
        },
        60_000,
        () => time,
    );
    return {
        expiry,
        resets,
        advance: ms => {
            const end = time + ms;
            for (;;) {
                const next = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
                if (!next) {
                    break;
                }
                timers = timers.filter(t => t !== next);
                time = next.at;
                next.callback();
            }
            time = end;
        },
    };
}

describe('RSSI expiry => ', () => {
    it('resets once, the timeout after the last advertisement, and starts again with the next one', () => {
        const { expiry, resets, advance } = setup();
        expiry.seen('a');
        advance(40_000);
        expiry.seen('a');
        advance(59_999);
        expect(resets).to.deep.equal([]);
        advance(1);
        expect(resets).to.deep.equal(['a']);
        advance(600_000);
        expect(resets).to.have.length(1);
        expiry.seen('a');
        advance(60_000);
        expect(resets).to.have.length(2);
    });

    it('resets old values from before the start at once', () => {
        const { expiry, resets, advance } = setup();
        expiry.seen('a', 1000);
        advance(0);
        expect(resets).to.deep.equal(['a']);
    });

    it('does not reset removed states and nothing after stop', () => {
        const { expiry, resets, advance } = setup();
        expiry.seen('a');
        expiry.seen('b');
        expiry.remove('a');
        advance(30_000);
        expiry.stop();
        advance(60_000);
        expect(resets).to.deep.equal([]);
    });
});
