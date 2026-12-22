/**
 * The bindkeys of encrypted devices. They are set per device in the Device Manager (native.bindkey of the
 * device object). The tables in the instance settings of earlier versions count until they are taken over.
 */

/** The keys of the device objects by MAC address; an empty string: removed by the user */
const deviceKeys = new Map<string, string>();
const tables = new Map<string, Map<string, string>>();

/**
 * The MAC address as 12 hex digits in lower case
 *
 * @param address the address with or without separators
 */
function toMac(address: unknown): string | undefined {
    if (typeof address !== 'string') {
        return;
    }
    const mac = address.trim().replace(/[:-]/g, '').toLowerCase();
    return /^[0-9a-f]{12}$/.test(mac) ? mac : undefined;
}

/**
 * A bindkey as 24 or 32 hex digits, also from the UUID notation of BTHome tools
 *
 * @param value the input
 */
export function parseBindkey(value: unknown): string | undefined {
    if (typeof value !== 'string') {
        return;
    }
    const key = value.trim().replace(/-/g, '').toLowerCase();
    return /^(?:[0-9a-f]{24}|[0-9a-f]{32})$/.test(key) ? key : undefined;
}

/**
 * The valid entries of a table of the instance settings
 *
 * @param config JSON list of { address, key }
 */
function parseTable(config: string): Map<string, string> {
    let table = tables.get(config);
    if (!table) {
        table = new Map();
        const rows: unknown = JSON.parse(config || '[]');
        if (Array.isArray(rows)) {
            for (const row of rows) {
                const mac = toMac(row?.address);
                const key = parseBindkey(row?.key);
                if (mac && key && !table.has(mac)) {
                    table.set(mac, key);
                }
            }
        }
        tables.set(config, table);
    }
    return table;
}

/**
 * Takes over the setting of a device object
 *
 * @param address the Bluetooth address of the device
 * @param key the bindkey, an empty string if it was removed, undefined if the device has no setting
 */
export function setDeviceBindkey(address: string, key: string | undefined): void {
    const mac = toMac(address);
    if (!mac) {
        return;
    }
    if (key === undefined) {
        deviceKeys.delete(mac);
    } else {
        deviceKeys.set(mac, key);
    }
}

/**
 * The bindkey of a device
 *
 * @param address the Bluetooth address of the device
 * @param config the table of the instance settings
 * @returns 24 or 32 hex digits
 */
export function getBindkey(address: string, config?: string): string | undefined {
    const mac = toMac(address);
    if (!mac) {
        return;
    }
    const own = deviceKeys.get(mac);
    if (own !== undefined) {
        return parseBindkey(own);
    }
    return config ? parseTable(config).get(mac) : undefined;
}

/**
 * Removes the entries of the devices that have their own setting now
 *
 * @param config the table of the instance settings
 * @param done whether the device of a MAC address has its own setting
 * @returns the remaining table, undefined if nothing was removed
 */
export function remainingTable(config: string, done: (mac: string) => boolean): string | undefined {
    const rows: unknown = JSON.parse(config || '[]');
    if (!Array.isArray(rows)) {
        return;
    }
    const remaining = rows.filter(row => {
        const mac = toMac(row?.address);
        return !mac || !done(mac);
    });
    return remaining.length < rows.length ? JSON.stringify(remaining) : undefined;
}
