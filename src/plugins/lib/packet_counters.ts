/** Copies of one packet arrive within this time */
export const REPEAT_WINDOW_MS = 4000;
/** Most devices whose last counter is remembered */
const MAX_DEVICES = 4096;
const RANGE = 256;
/** A counter up to this far ahead is newer, everything else is older */
const MAX_STEP = RANGE / 4 - 1;

/**
 * - new: a packet that was not received before
 * - same: the last accepted packet again after some time. Its values are current, but its events are not new
 * - ignore: a copy or an older packet
 */
export type PacketKind = 'new' | 'same' | 'ignore';

/**
 * Recognizes repeated and older packets by the 8-bit counter of the protocol (BTHome packet ID, MiBeacon frame
 * counter). Devices send each packet several times, and several receivers can deliver it, some of them late.
 *
 * The rules are those of Home Assistant (bthome-ble, _skip_old_or_duplicated_advertisement): shortly after an
 * accepted packet only a newer counter is accepted, later any counter, as a restarted device begins again.
 * Some devices keep sending their last packet, so the same counter is not a new event later either.
 */
export class PacketCounters {
    /** The last accepted packet of each device, the least recent first */
    private readonly devices = new Map<string, { counter: number; at: number }>();

    /**
     * Tells copies and older packets from new ones, and remembers the packet unless it is to be ignored.
     *
     * @param address the Bluetooth address of the device
     * @param counter the counter of the packet
     * @param now the current time
     */
    public check(address: string, counter: number, now = Date.now()): PacketKind {
        const device = address.toLowerCase();
        const last = this.devices.get(device);
        if (last && now - last.at <= REPEAT_WINDOW_MS) {
            const step = (counter - last.counter + RANGE) % RANGE;
            if (step === 0 || step > MAX_STEP) {
                return 'ignore';
            }
        }
        this.devices.delete(device);
        this.devices.set(device, { counter, at: now });
        if (this.devices.size > MAX_DEVICES) {
            this.devices.delete(this.devices.keys().next().value!);
        }
        return last?.counter === counter ? 'same' : 'new';
    }
}
