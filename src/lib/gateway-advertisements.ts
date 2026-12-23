import { parseAdvertisementData } from './ad-parser';
import type { PeripheralInfo } from './scanProcessInterface';

/**
 * Advertisements that other adapters and apps received and deliver to this adapter via sendTo, in
 * addition to the Bluetooth source of the settings:
 *
 *   sendTo('ble.0', 'gateway:advertisements', {
 *       gatewayId: 'kitchen-tablet',
 *       items: [{ address: 'a4:c1:38:12:34:56', rssi: -67, data: '<base64>' }],
 *   });
 *
 * `data` is the raw payload as received - the AD structures of the advertisement, optionally followed by
 * those of the scan response - so the sender does not have to know what the plugins read from it.
 * There is no registration: a gateway exists once its first advertisement arrived, identified by the
 * sending instance and its gatewayId, e.g. "web.0:kitchen-tablet". The answer is
 * `{ error: null, result: { accepted, rejected } }`, or `{ error: { code, message } }`.
 *
 * It is the message "gateway:advertisements" of the gateway interface "ble-gateway/1" of ioBroker.ble2,
 * so one sender serves both adapters. The ioBroker.visu app for Android sends it through the socket of
 * the web adapter, and only while it is connected locally.
 *
 * Deprecated, do not extend: this belongs into ble-gateway, from where all adapters get the advertisements
 * (ioBroker/ioBroker.ble-gateway#72). To be removed in a later major version.
 */
export const GATEWAY_ADVERTISEMENTS = 'gateway:advertisements';

/** At most this many items in one message */
export const MAX_ADVERTISEMENTS_PER_MESSAGE = 500;
/** Extended advertisements can be up to 1650 bytes long */
const MAX_DATA_LENGTH = 1650;
const GATEWAY_ID_REGEX = /^[A-Za-z0-9_.-]{1,64}$/;
const MAC_REGEX = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;
/** Canonical base64: groups of four characters, padded */
const BASE64_REGEX = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** The answer to a message that could not be read */
export interface GatewayError {
    error: { code: 'INVALID_PAYLOAD'; message: string };
}

export type GatewayResponse<T> = { error: null; result: T } | GatewayError;

export interface ParsedAdvertisements {
    /** "<sender>:<gatewayId>" */
    gatewayId: string;
    peripherals: PeripheralInfo[];
    /** How many items were skipped because they were invalid */
    rejected: number;
}

function invalid(message: string): GatewayError {
    return { error: { code: 'INVALID_PAYLOAD', message } };
}

/**
 * A MAC address in lower case with colons; "-" and no separators are accepted as well
 *
 * @param address the address as sent
 */
export function normalizeAddress(address: unknown): string | undefined {
    if (typeof address !== 'string') {
        return undefined;
    }
    let ret = address.trim().toLowerCase().replace(/-/g, ':');
    if (/^[0-9a-f]{12}$/.test(ret)) {
        ret = ret.match(/.{2}/g)!.join(':');
    }
    return MAC_REGEX.test(ret) ? ret : undefined;
}

/**
 * Decodes base64 strictly: Buffer.from() alone turns invalid input into a wrong value without complaint
 *
 * @param value the encoded value
 */
export function decodeBase64(value: unknown): Buffer | undefined {
    if (typeof value !== 'string' || !BASE64_REGEX.test(value)) {
        return undefined;
    }
    return Buffer.from(value, 'base64');
}

/**
 * Validates a "gateway:advertisements" message and converts its items into the shape the scan process
 * delivers. Invalid items are counted and skipped; an invalid message as a whole is an error.
 *
 * @param sender the instance that sent it, e.g. "web.0"
 * @param payload the message as received
 */
export function parseGatewayAdvertisements(sender: string, payload: unknown): ParsedAdvertisements | GatewayError {
    if (payload == null || typeof payload !== 'object') {
        return invalid('The message must be an object');
    }
    const { gatewayId, items } = payload as Record<string, unknown>;
    if (typeof gatewayId !== 'string' || !GATEWAY_ID_REGEX.test(gatewayId)) {
        return invalid('"gatewayId" must consist of 1 to 64 letters, digits, "_", "-" or "."');
    }
    if (!Array.isArray(items)) {
        return invalid('"items" must be an array');
    }
    if (items.length > MAX_ADVERTISEMENTS_PER_MESSAGE) {
        return invalid(`"items" must not contain more than ${MAX_ADVERTISEMENTS_PER_MESSAGE} advertisements`);
    }

    const peripherals: PeripheralInfo[] = [];
    let rejected = 0;
    for (const item of items) {
        const peripheral = parseItem(item);
        if (peripheral) {
            peripherals.push(peripheral);
        } else {
            rejected++;
        }
    }
    return { gatewayId: `${sender || 'unknown'}:${gatewayId}`, peripherals, rejected };
}

function parseItem(item: unknown): PeripheralInfo | undefined {
    if (item == null || typeof item !== 'object') {
        return undefined;
    }
    const { address, addressType, rssi, data, connectable } = item as Record<string, unknown>;
    const normalized = normalizeAddress(address);
    if (!normalized || typeof rssi !== 'number' || !Number.isFinite(rssi)) {
        return undefined;
    }
    const payload =
        typeof data === 'string' && data.length <= Math.ceil(MAX_DATA_LENGTH / 3) * 4 ? decodeBase64(data) : undefined;
    if (!payload) {
        return undefined;
    }
    // noble uses the MAC address without colons as id on Linux
    const id = normalized.replace(/:/g, '');
    return {
        id,
        uuid: id,
        address: normalized,
        addressType: (addressType === 'public' || addressType === 'random'
            ? addressType
            : 'unknown') as PeripheralInfo['addressType'],
        connectable: connectable === true,
        advertisement: parseAdvertisementData(payload),
        rssi,
        services: [],
        state: 'disconnected',
    };
}

/**
 * The gateways that delivered advertisements, for the log and for info.connection when the adapter has
 * no source of its own. A gateway counts as active while its last delivery is younger than `quietMs`.
 */
export class PushedGateways {
    private readonly lastSeen = new Map<string, number>();
    private readonly quiet = new Set<string>();

    public constructor(private readonly quietMs = 5 * 60 * 1000) {}

    /**
     * Records a delivery
     *
     * @param gatewayId the full id of the gateway
     * @param now the time of the delivery
     * @returns whether the gateway is new or was quiet until now - worth a line in the log
     */
    public seen(gatewayId: string, now = Date.now()): boolean {
        const fresh = !this.lastSeen.has(gatewayId) || this.quiet.has(gatewayId);
        this.lastSeen.set(gatewayId, now);
        this.quiet.delete(gatewayId);
        return fresh;
    }

    /**
     * Whether any gateway delivered recently
     *
     * @param now the current time
     */
    public active(now = Date.now()): boolean {
        for (const [id, at] of this.lastSeen) {
            if (!this.quiet.has(id) && now - at < this.quietMs) {
                return true;
            }
        }
        return false;
    }

    /**
     * The gateways that went quiet since the last call
     *
     * @param now the current time
     */
    public sweep(now = Date.now()): string[] {
        const gone: string[] = [];
        for (const [id, at] of this.lastSeen) {
            if (!this.quiet.has(id) && now - at >= this.quietMs) {
                this.quiet.add(id);
                gone.push(id);
            }
        }
        return gone;
    }
}
