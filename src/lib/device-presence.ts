/** Presence of single devices: a score that rises with every packet and decays while nothing is received */

/** The setting of a device, stored as native.presence of its device object */
export interface PresenceRule {
    /** Packets needed until the device counts as present */
    packets: number;
    /** Time in which a full score decays to zero */
    absenceSeconds: number;
}

export const DEFAULT_PRESENCE_RULE: PresenceRule = { packets: 3, absenceSeconds: 60 };

/**
 * The valid rule of a value, or undefined
 *
 * @param value e.g. native.presence of a device object
 */
export function parsePresenceRule(value: unknown): PresenceRule | undefined {
    const { packets, absenceSeconds } = (value ?? {}) as Record<string, unknown>;
    const inRange = (n: unknown, max: number): n is number =>
        Number.isInteger(n) && (n as number) >= 1 && (n as number) <= max;
    if (inRange(packets, 20) && inRange(absenceSeconds, 86400)) {
        return { packets, absenceSeconds };
    }
}

interface TrackedDevice {
    rule: PresenceRule;
    lastPacket: number;
    score: number;
    present: boolean;
    timer?: unknown;
    /** The writes of the state, one after the other */
    pending: Promise<void>;
}

/** What the tracking needs from the adapter */
export interface PresenceHost {
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(timer: any): void;
    /** Creates the state "present" of the device if necessary and sets it */
    write(deviceId: string, present: boolean): Promise<void>;
    warn(message: string): void;
}

export class DevicePresence {
    private readonly devices = new Map<string, TrackedDevice>();

    public constructor(
        private readonly host: PresenceHost,
        private readonly now: () => number = Date.now,
    ) {}

    /**
     * Sets or removes the rule of a device. Nothing happens if it did not change.
     *
     * @param deviceId the ID of the device
     * @param rule the new rule, undefined to stop tracking
     */
    public configure(deviceId: string, rule: PresenceRule | undefined): Promise<void> {
        const previous = this.devices.get(deviceId);
        if (previous?.rule.packets === rule?.packets && previous?.rule.absenceSeconds === rule?.absenceSeconds) {
            return previous?.pending ?? Promise.resolve();
        }
        this.clearTimer(previous);
        const device: TrackedDevice = {
            rule: rule ?? previous!.rule,
            lastPacket: 0,
            score: 0,
            present: false,
            pending: previous?.pending ?? Promise.resolve(),
        };
        if (rule) {
            this.devices.set(deviceId, device);
        } else {
            this.devices.delete(deviceId);
        }
        this.write(deviceId, device, false);
        return device.pending;
    }

    /**
     * A packet of a device was received
     *
     * @param deviceId the ID of the device
     */
    public observe(deviceId: string): void {
        const device = this.devices.get(deviceId);
        if (!device) {
            return;
        }
        const { packets } = device.rule;
        const step = this.step(device.rule);
        const now = this.now();
        const remaining = Math.max(0, device.score - Math.floor(Math.max(0, now - device.lastPacket) / step));
        device.score = Math.min(packets, remaining + 1);
        device.lastPacket = now;
        const present = device.score >= packets || (device.present && remaining > 0);
        this.clearTimer(device);
        if (present) {
            device.timer = this.host.setTimeout(() => this.expire(deviceId, device), device.score * step);
        }
        this.update(deviceId, device, present);
    }

    /**
     * The device was deleted: stop tracking without writing anything
     *
     * @param deviceId the ID of the device
     */
    public remove(deviceId: string): void {
        this.clearTimer(this.devices.get(deviceId));
        this.devices.delete(deviceId);
    }

    /** Cancels all timers */
    public stop(): void {
        for (const device of this.devices.values()) {
            this.clearTimer(device);
        }
        this.devices.clear();
    }

    /** The time in which the score drops by one */
    private step(rule: PresenceRule): number {
        return Math.ceil((rule.absenceSeconds * 1000) / rule.packets);
    }

    private expire(deviceId: string, device: TrackedDevice): void {
        device.timer = undefined;
        device.score = 0;
        this.update(deviceId, device, false);
    }

    private clearTimer(device: TrackedDevice | undefined): void {
        if (device?.timer !== undefined) {
            this.host.clearTimeout(device.timer);
            device.timer = undefined;
        }
    }

    private update(deviceId: string, device: TrackedDevice, present: boolean): void {
        if (device.present !== present) {
            device.present = present;
            this.write(deviceId, device, present);
        }
    }

    private write(deviceId: string, device: TrackedDevice, present: boolean): void {
        device.pending = device.pending
            .then(() => this.host.write(deviceId, present))
            .catch((e: unknown) => this.host.warn(`Could not set the presence of ${deviceId}: ${String(e)}`));
    }
}
