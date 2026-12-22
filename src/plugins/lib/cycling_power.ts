import type { BleGattConnection } from '../../lib/ble-gateway-client';

/** Cycling Power Measurement */
const MEASUREMENT = '2a63';
/** A connection without measurements for this long is closed: the sensor sleeps or nobody pedals */
const IDLE_MS = 10_000;
const RETRY_MS = 15_000;

/** The part of a GATT connection that is needed */
export type PowerConnection = Pick<BleGattConnection, 'subscribe' | 'disconnect' | 'onDisconnect'>;

export interface PowerHost {
    connect(deviceId: string): Promise<PowerConnection>;
    /** Stores the instantaneous power in watts */
    write(deviceId: string, watts: number): void;
    warn(message: string): void;
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(timer: any): void;
}

interface Sensor {
    retryAt: number;
    /** Ends the running session */
    end?: () => void;
    running: boolean;
}

/** Keeps a connection to the enabled power sensors while they send measurements */
export class CyclingPower {
    private readonly sensors = new Map<string, Sensor>();

    public constructor(
        private readonly host: PowerHost,
        private readonly now: () => number = Date.now,
    ) {}

    /**
     * Switches the measuring of a device on or off
     *
     * @param deviceId the ID of the device
     * @param enabled whether to measure
     */
    public configure(deviceId: string, enabled: boolean): void {
        const sensor = this.sensors.get(deviceId);
        if (!enabled) {
            this.sensors.delete(deviceId);
            sensor?.end?.();
        } else if (!sensor) {
            this.sensors.set(deviceId, { retryAt: 0, running: false });
        }
    }

    /**
     * The device was received, so it can be connected now
     *
     * @param deviceId the ID of the device
     */
    public observe(deviceId: string): void {
        const sensor = this.sensors.get(deviceId);
        if (!sensor || sensor.running || this.now() < sensor.retryAt) {
            return;
        }
        sensor.running = true;
        void this.listen(deviceId, sensor)
            .catch((e: unknown) => this.host.warn(`Cycling power of ${deviceId}: ${(e as Error).message}`))
            .finally(() => {
                sensor.running = false;
                sensor.retryAt = this.now() + RETRY_MS;
            });
    }

    /** Ends all sessions */
    public stop(): void {
        for (const id of [...this.sensors.keys()]) {
            this.configure(id, false);
        }
    }

    private async listen(deviceId: string, sensor: Sensor): Promise<void> {
        const connection = await this.host.connect(deviceId);
        let timer: unknown;
        try {
            // switched off while connecting
            if (this.sensors.get(deviceId) !== sensor) {
                return;
            }
            let end!: () => void;
            const ended = new Promise<void>(resolve => (end = resolve));
            sensor.end = end;
            connection.onDisconnect(end);
            const restartIdleTimer = (): void => {
                this.host.clearTimeout(timer);
                timer = this.host.setTimeout(end, IDLE_MS);
            };
            restartIdleTimer();
            await connection.subscribe(MEASUREMENT, data => {
                // two bytes of flags, then the power as signed 16-bit value
                if (data.length >= 4 && this.sensors.get(deviceId) === sensor) {
                    restartIdleTimer();
                    this.host.write(deviceId, data.readInt16LE(2));
                }
            });
            await ended;
        } finally {
            sensor.end = undefined;
            this.host.clearTimeout(timer);
            await connection.disconnect().catch(() => undefined);
        }
    }
}
