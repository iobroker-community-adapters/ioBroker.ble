/** Finds the devices that have not been received for a long time */

export interface DeviceCandidate {
    id: string;
    /** When the RSSI was written last, undefined if unknown */
    lastSeen: number | undefined;
    /** Whether the user works with the device: assigned to a room or function, or a state has custom settings */
    used: boolean;
}

/**
 * The devices that can be deleted. A device of unknown age or in use is kept.
 *
 * @param devices all devices
 * @param days minimum time since the device was received
 * @param now the current time
 */
export function staleDevices(devices: DeviceCandidate[], days: number, now = Date.now()): string[] {
    const limit = now - days * 24 * 3600_000;
    return devices.filter(d => !d.used && d.lastSeen !== undefined && d.lastSeen < limit).map(d => d.id);
}
