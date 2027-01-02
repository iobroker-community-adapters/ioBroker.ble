/** Copies of one packet arrive within this time */
export const REPEAT_WINDOW_MS = 4000;
/** Most devices whose last packet is remembered */
const MAX_DEVICES = 4096;
const RANGE = 256;
/** A counter up to this far ahead is newer, everything else is older */
const MAX_STEP = RANGE / 4 - 1;

/**
 * Recognizes repeated and older packets by the 8-bit counter of the protocol (BTHome packet ID, MiBeacon frame
 * counter). Devices send each packet several times, and several receivers can deliver it, some of them late.
 *
 * Shortly after an accepted packet only a newer counter is accepted, later any counter, as a restarted device begins
 * again (the rules of Home Assistant: bthome-ble, _skip_old_or_duplicated_advertisement). Some devices keep sending
 * their last packet, so the same counter with the same content is the same packet, no matter how late it comes.
 */
export class PacketCounters {
    /** The last accepted packet of each device, the least recent first */
    private readonly devices = new Map<string, { counter: number; content: string; at: number }>();

    /**
     * Whether the packet is a copy of an accepted one or older. It is remembered if not.
     *
     * @param address the Bluetooth address of the device
     * @param counter the counter of the packet
     * @param content the content of the packet, to compare it
     * @param now the current time
     */
    public isOldOrRepeated(address: string, counter: number, content: string, now = Date.now()): boolean {
        const device = address.toLowerCase();
        const last = this.devices.get(device);
        if (last) {
            const step = (counter - last.counter + RANGE) % RANGE;
            if (step === 0 && content === last.content) {
                return true;
            }
            if (now - last.at <= REPEAT_WINDOW_MS && (step === 0 || step > MAX_STEP)) {
                return true;
            }
        }
        this.devices.delete(device);
        this.devices.set(device, { counter, content, at: now });
        if (this.devices.size > MAX_DEVICES) {
            this.devices.delete(this.devices.keys().next().value!);
        }
        return false;
    }
}
