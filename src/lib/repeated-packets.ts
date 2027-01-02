import type { PeripheralInfo } from './scanProcessInterface';

/** The same content of a device is handled once within this time */
export const SAME_CONTENT_MS = 1000;
/** Most packets that are remembered per device: receivers can deliver several packets one after another */
const MAX_PACKETS = 16;

/**
 * Recognizes packets with the same bytes. Devices send each packet several times, and several receivers can deliver it.
 * Devices without a counter in their packets that keep sending unchanged values are handled at most once per second.
 */
export class RepeatedPackets {
    /** The packets of each device that were handled lately, oldest first */
    private readonly devices = new Map<string, { content: string; at: number }[]>();
    private lastCleanup = 0;

    /**
     * Whether the same content was handled within the last second. It is remembered if not.
     *
     * @param peripheral the advertisement
     * @param now the current time
     */
    public isRepeated(peripheral: PeripheralInfo, now = Date.now()): boolean {
        if (now - this.lastCleanup > 60000) {
            this.lastCleanup = now;
            for (const [address, packets] of this.devices) {
                if (now - packets[packets.length - 1].at >= SAME_CONTENT_MS) {
                    this.devices.delete(address);
                }
            }
        }
        const content = contentOf(peripheral);
        const packets = (this.devices.get(peripheral.address) ?? []).filter(({ at }) => now - at < SAME_CONTENT_MS);
        if (packets.some(packet => packet.content === content)) {
            return true;
        }
        packets.push({ content, at: now });
        this.devices.set(peripheral.address, packets.slice(-MAX_PACKETS));
        return false;
    }
}

function contentOf({ advertisement }: PeripheralInfo): string {
    const { serviceData, manufacturerData } = advertisement;
    return [
        ...(serviceData ?? []).map(({ uuid, data }) => `${uuid}=${data.toString('hex')}`),
        `m=${manufacturerData?.toString('hex') ?? ''}`,
    ].join('|');
}
