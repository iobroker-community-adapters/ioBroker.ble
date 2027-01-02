import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AdapterTimers } from '../../lib/timers';
import type { PluginCommandContext, PluginGattConnection } from '../plugin';
import { queueForDevice } from './device_commands';

/**
 * Xiaomi Mi Smart Kettle Pro (yunmi.kettle.v12). It sends its status only after a login, in which both sides prove
 * that they know the token of the device. See https://github.com/asruda/mi_kettle_pro/issues/5
 */
const AUTH_SERVICE = 'fe95';
const AUTH_CONTROL = '0010';
const AUTH_DATA = '0019';
const KETTLE_SERVICE = '01344736-0000-1000-8000-262837236156';
const KETTLE_STATUS = 'aa02';

const READY = '00000101';
const RECEIVED = '00000100';
const ALREADY_LOGGED_IN = Buffer.from('e2000000', 'hex');
const STATUSES = ['idle', 'heating', 'heating', 'keeping_warm', 'cooling'];

export interface KettleProTiming {
    /** How long to wait whether the kettle reports that it is logged in already */
    loginStateTimeoutMs: number;
    /** How long the kettle may take for each step of the login */
    answerTimeoutMs: number;
    /** How long to wait for the status after the login */
    statusTimeoutMs: number;
    /** Pause after each write */
    writeGapMs: number;
}

const TIMING: KettleProTiming = {
    loginStateTimeoutMs: 1500,
    answerTimeoutMs: 3000,
    statusTimeoutMs: 8000,
    writeGapMs: 50,
};

export interface KettleProStatus {
    /** Water temperature in °C */
    temperature: number;
    status: string;
}

/** The notifications of a characteristic. They can arrive before the write that caused them has completed. */
class Notifications {
    private readonly queued: Buffer[] = [];
    private receive?: (data: Buffer) => boolean;

    public constructor(
        private readonly timers: AdapterTimers,
        private readonly timeoutMs: number,
    ) {}

    public push(data: Buffer): void {
        if (this.receive?.(data)) {
            return;
        }
        this.queued.push(data);
        if (this.queued.length > 16) {
            this.queued.shift();
        }
    }

    public clear(): void {
        this.queued.length = 0;
    }

    public take(matches: (data: Buffer) => boolean, timeoutMs = this.timeoutMs): Promise<Buffer> {
        const index = this.queued.findIndex(matches);
        if (index >= 0) {
            return Promise.resolve(this.queued.splice(index, 1)[0]);
        }
        return new Promise<Buffer>((resolve, reject) => {
            const timer = this.timers.setTimeout(() => {
                this.receive = undefined;
                reject(new Error('the kettle did not answer'));
            }, timeoutMs);
            this.receive = data => {
                if (!matches(data)) {
                    return false;
                }
                this.receive = undefined;
                this.timers.clearTimeout(timer);
                resolve(data);
                return true;
            };
        });
    }

    public async expect(hex: string): Promise<void> {
        const expected = Buffer.from(hex, 'hex');
        await this.take(data => data.equals(expected));
    }

    /**
     * Long values arrive in numbered parts
     *
     * @param index the number of the part, from 1
     */
    public async part(index: number): Promise<Buffer> {
        return (await this.take(data => data.length > 2 && data.readUInt16LE(0) === index)).subarray(2);
    }
}

/**
 * The token of a command. Xiaomi uses tokens of 12 and of 16 bytes, the login works with both
 *
 * @param token the token of the message
 */
export function parseToken(token: unknown): Buffer {
    if (typeof token !== 'string' || !/^([0-9a-f]{24}|[0-9a-f]{32})$/i.test(token.trim())) {
        throw new Error('token must have 24 or 32 hexadecimal characters');
    }
    return Buffer.from(token.trim(), 'hex');
}

/**
 * Reads water temperature and status of the kettle
 *
 * @param context connects to the kettle
 * @param address the Bluetooth address of the kettle
 * @param token the token of the kettle
 * @param timing how long to wait, only changed by tests
 */
export function readKettlePro(
    context: PluginCommandContext,
    address: string,
    token: Buffer,
    timing = TIMING,
): Promise<KettleProStatus> {
    return queueForDevice(address, async () => {
        const connection = await context.connect(address);
        try {
            const status = new Notifications(context.timers, timing.statusTimeoutMs);
            await connection.subscribe(KETTLE_STATUS, data => status.push(data), KETTLE_SERVICE);
            // Only a status of the logged-in connection counts
            await login(connection, context.timers, token, timing, () => status.clear());
            const reading = await status.take(data => data.length >= 11);
            return { temperature: reading[5], status: STATUSES[reading[0]] ?? 'unknown' };
        } finally {
            await connection.disconnect().catch(() => undefined);
        }
    });
}

async function login(
    connection: PluginGattConnection,
    timers: AdapterTimers,
    token: Buffer,
    timing: KettleProTiming,
    beforeLastStep: () => void,
): Promise<void> {
    const control = new Notifications(timers, timing.answerTimeoutMs);
    const answers = new Notifications(timers, timing.answerTimeoutMs);
    await connection.subscribe(AUTH_CONTROL, data => control.push(data), AUTH_SERVICE);
    await connection.subscribe(AUTH_DATA, data => answers.push(data), AUTH_SERVICE);

    const write = async (uuid: string, value: Buffer | string): Promise<void> => {
        const properties = connection.characteristics?.find(
            c => c.serviceUuid === AUTH_SERVICE && c.uuid === uuid,
        )?.properties;
        // Without response, unless the firmware does not offer that
        const withoutResponse = !properties || properties.includes('writeWithoutResponse');
        const data = typeof value === 'string' ? Buffer.from(value, 'hex') : value;
        await connection.write(uuid, data, withoutResponse, AUTH_SERVICE);
        await timers.delay(timing.writeGapMs);
    };
    const writePart = (index: number, value: Buffer): Promise<void> =>
        write(AUTH_DATA, Buffer.concat([Buffer.from([index, 0]), value]));

    await write(AUTH_CONTROL, 'a4');
    await write(AUTH_CONTROL, '24000000');
    // Nothing comes if the login is still needed
    const loggedIn = await control
        .take(data => data.equals(ALREADY_LOGGED_IN), timing.loginStateTimeoutMs)
        .then(
            () => true,
            () => false,
        );
    if (loggedIn) {
        return;
    }

    // Announce the random value of this side (0x0b, one part) and send it
    await write(AUTH_DATA, '0000000b0100');
    await answers.expect(READY);
    const ownRandom = randomBytes(16);
    await writePart(1, ownRandom);
    await answers.expect(RECEIVED);

    // The random value of the kettle (0x0d, one part)
    await answers.expect('0000000d0100');
    await write(AUTH_DATA, READY);
    const kettleRandom = await answers.part(1);
    if (kettleRandom.length !== 16) {
        throw new Error('invalid answer to the login');
    }
    await write(AUTH_DATA, RECEIVED);

    const salt = Buffer.concat([ownRandom, kettleRandom]);
    const keys = Buffer.from(hkdfSync('sha256', token, salt, 'mible-login-info', 64));

    // The proof of the kettle (0x0c, two parts)
    await answers.expect('0000000c0200');
    await write(AUTH_DATA, READY);
    const proof = Buffer.concat([await answers.part(1), await answers.part(2)]);
    const expected = createHmac('sha256', keys.subarray(0, 16)).update(kettleRandom).update(ownRandom).digest();
    if (proof.length !== expected.length || !timingSafeEqual(proof, expected)) {
        throw new Error('the login failed, the token does not belong to this kettle');
    }
    await write(AUTH_DATA, RECEIVED);

    // The proof of this side (0x0a, two parts)
    await write(AUTH_DATA, '0000000a0200');
    await answers.expect(READY);
    const ownProof = createHmac('sha256', keys.subarray(16, 32)).update(salt).digest();
    beforeLastStep();
    await writePart(1, ownProof.subarray(0, 18));
    await writePart(2, ownProof.subarray(18));
    await answers.expect(RECEIVED);
    await control.expect('21000000');
}
