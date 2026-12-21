import { expect } from 'chai';
import { DevicePresence, parsePresenceRule } from './device-presence';

function setup(): {
    presence: DevicePresence;
    writes: boolean[];
    advance: (ms: number) => void;
    flush: () => Promise<void>;
} {
    let time = 1_000_000;
    let timer: { at: number; callback: () => void } | undefined;
    const writes: boolean[] = [];
    const presence = new DevicePresence(
        {
            setTimeout: (callback, ms) => (timer = { at: time + ms, callback }),
            clearTimeout: handle => {
                if (handle === timer) {
                    timer = undefined;
                }
            },
            write: (_id, present) => {
                writes.push(present);
                return Promise.resolve();
            },
            warn: () => {},
        },
        () => time,
    );
    return {
        presence,
        writes,
        advance: ms => {
            time += ms;
            if (timer && timer.at <= time) {
                const { callback } = timer;
                timer = undefined;
                callback();
            }
        },
        flush: () => new Promise(resolve => setImmediate(resolve)),
    };
}

describe('device presence => ', () => {
    const rule = { packets: 3, absenceSeconds: 60 };

    it('needs the configured number of packets and expires without them', async () => {
        const { presence, writes, advance, flush } = setup();
        await presence.configure('a', rule);
        presence.observe('a');
        presence.observe('a');
        await flush();
        expect(writes).to.deep.equal([false]);
        presence.observe('a');
        await flush();
        expect(writes).to.deep.equal([false, true]);
        advance(59_000);
        await flush();
        expect(writes).to.deep.equal([false, true]);
        advance(1_000);
        await flush();
        expect(writes).to.deep.equal([false, true, false]);
    });

    it('does not count packets that are too far apart', async () => {
        const { presence, writes, advance, flush } = setup();
        await presence.configure('a', rule);
        for (let i = 0; i < 5; i++) {
            presence.observe('a');
            advance(30_000);
        }
        await flush();
        expect(writes).to.deep.equal([false]);
    });

    it('keeps the score for the same rule and writes false when tracking ends', async () => {
        const { presence, writes, flush } = setup();
        await presence.configure('a', rule);
        presence.observe('a');
        presence.observe('a');
        await presence.configure('a', { ...rule });
        presence.observe('a');
        await presence.configure('a', undefined);
        presence.observe('a');
        await flush();
        expect(writes).to.deep.equal([false, true, false]);
    });

    it('ignores devices without rule and writes nothing after removal', async () => {
        const { presence, writes, flush } = setup();
        presence.observe('b');
        await presence.configure('b', undefined);
        await presence.configure('a', { packets: 1, absenceSeconds: 1 });
        presence.remove('a');
        presence.observe('a');
        await flush();
        expect(writes).to.deep.equal([false]);
    });

    it('accepts only valid rules', () => {
        expect(parsePresenceRule({ packets: 3, absenceSeconds: 60 })).to.deep.equal(rule);
        for (const invalid of [null, {}, { packets: 0, absenceSeconds: 60 }, { packets: 3, absenceSeconds: 1.5 }]) {
            expect(parsePresenceRule(invalid)).to.be.undefined;
        }
    });
});
