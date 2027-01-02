import { expect } from 'chai';
import { createHmac, hkdfSync } from 'node:crypto';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { connectedContext } from './command_context.test';
import { parseToken, readKettlePro } from './kettle_pro';

const ADDRESS = 'aa:bb:cc:11:22:33';
const TOKEN = '00112233445566778899aabbccddeeff';
const RANDOM = Buffer.alloc(16, 0x42);
const timing = { loginStateTimeoutMs: 5, answerTimeoutMs: 50, statusTimeoutMs: 50, writeGapMs: 0 };

/**
 * A kettle that answers the login
 *
 * @param options how the kettle behaves
 * @param options.silent whether it never answers
 * @param options.loggedIn whether it reports that it is logged in already
 */
function fakeKettle(options: { silent?: boolean; loggedIn?: boolean } = {}): {
    context: PluginCommandContext;
    writes: string[];
    state: { open: boolean; loggedIn: boolean };
} {
    const writes: string[] = [];
    const state = { open: true, loggedIn: false };
    const handlers = new Map<string, (data: Buffer) => void>();
    const notify = (uuid: string, hex: string): void => handlers.get(uuid)!(Buffer.from(hex, 'hex'));
    let clientRandom: Buffer | undefined;
    let randomSent = false;
    let proofAnnounced = false;
    let clientProof = '';

    const onData = (data: Buffer): void => {
        const hex = data.toString('hex');
        if (hex === '0000000b0100') {
            return notify('0019', '00000101');
        }
        if (!clientRandom) {
            clientRandom = data.subarray(2);
            notify('0019', '00000100');
            return notify('0019', '0000000d0100');
        }
        const salt = Buffer.concat([clientRandom, RANDOM]);
        const keys = Buffer.from(hkdfSync('sha256', Buffer.from(TOKEN, 'hex'), salt, 'mible-login-info', 64));
        if (hex === '00000101' && !randomSent) {
            randomSent = true;
            notify('0019', `0100${RANDOM.toString('hex')}`);
        } else if (hex === '00000101') {
            const proof = createHmac('sha256', keys.subarray(0, 16)).update(RANDOM).update(clientRandom).digest('hex');
            notify('0019', `0100${proof.slice(0, 36)}`);
            notify('0019', `0200${proof.slice(36)}`);
        } else if (hex === '00000100' && !proofAnnounced) {
            proofAnnounced = true;
            notify('0019', '0000000c0200');
        } else if (hex === '0000000a0200') {
            notify('0019', '00000101');
        } else if (hex.startsWith('0100') || hex.startsWith('0200')) {
            clientProof += hex.slice(4);
            if (clientProof === createHmac('sha256', keys.subarray(16, 32)).update(salt).digest('hex')) {
                state.loggedIn = true;
                notify('0019', '00000100');
                notify('0010', '21000000');
                notify('aa02', '0300000003400100000001');
            }
        }
    };
    const connection: PluginGattConnection = {
        subscribe: (characteristic, handler) => {
            handlers.set(characteristic, handler);
            return Promise.resolve();
        },
        write: (characteristic, data, withoutResponse, service) => {
            writes.push(`${service}/${characteristic}`);
            expect(withoutResponse).to.be.true;
            expect(data.length).to.be.at.most(20);
            if (options.loggedIn && data.toString('hex') === '24000000') {
                notify('0010', 'e2000000');
                notify('aa02', '0300000003400100000001');
            }
            if (!options.silent && characteristic === '0019') {
                onData(data);
            }
            return Promise.resolve();
        },
        read: () => Promise.reject(new Error('not used')),
        disconnect: () => {
            state.open = false;
            return Promise.resolve();
        },
    };
    return { context: connectedContext(connection), writes, state };
}

async function errorOf(promise: Promise<unknown>): Promise<string> {
    try {
        await promise;
    } catch (e) {
        return (e as Error).message;
    }
    throw new Error('the promise did not reject');
}

describe('Xiaomi Kettle Pro => ', () => {
    it('logs in and reads temperature and status', async () => {
        const kettle = fakeKettle();
        expect(await readKettlePro(kettle.context, ADDRESS, parseToken(TOKEN), timing)).to.deep.equal({
            temperature: 64,
            status: 'keeping_warm',
        });
        expect(kettle.writes.slice(0, 3)).to.deep.equal(['fe95/0010', 'fe95/0010', 'fe95/0019']);
        expect(kettle.state.open).to.be.false;
    });

    it('skips the login when the kettle is logged in already', async () => {
        const kettle = fakeKettle({ loggedIn: true });
        expect(await readKettlePro(kettle.context, ADDRESS, parseToken(TOKEN), timing)).to.deep.equal({
            temperature: 64,
            status: 'keeping_warm',
        });
        expect(kettle.writes).to.deep.equal(['fe95/0010', 'fe95/0010']);
    });

    it('does not prove a wrong token to the kettle', async () => {
        const kettle = fakeKettle();
        const token = parseToken('ff'.repeat(16));
        expect(await errorOf(readKettlePro(kettle.context, ADDRESS, token, timing))).to.match(/login failed/);
        expect(kettle.state).to.deep.equal({ open: false, loggedIn: false });
    });

    it('disconnects when the kettle does not answer', async () => {
        const kettle = fakeKettle({ silent: true });
        expect(await errorOf(readKettlePro(kettle.context, ADDRESS, parseToken(TOKEN), timing))).to.match(
            /did not answer/,
        );
        expect(kettle.state.open).to.be.false;
    });

    it('checks the token', () => {
        expect(parseToken(TOKEN.slice(0, 24))).to.have.length(12);
        for (const token of ['1234', TOKEN.slice(0, 28), undefined]) {
            expect(() => parseToken(token)).to.throw(/24 or 32 hexadecimal/);
        }
    });
});
