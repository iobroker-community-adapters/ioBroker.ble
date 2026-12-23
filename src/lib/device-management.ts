import {
    DeviceManagement,
    type ActionContext,
    type ConfigItemAny,
    type DeviceDetails,
    type DeviceInfo,
    type DeviceLoadContext,
    type DeviceRefreshResponse,
    type InstanceDetails,
    type InstanceRefreshResponse,
} from '@iobroker/dm-utils';
import type { AdapterInstance } from '@iobroker/adapter-core';
import { DEFAULT_PRESENCE_RULE, parsePresenceRule } from './device-presence';
import { join, t } from './i18n';
import { staleDevices } from './stale-devices';
import { parseBindkey } from '../plugins/lib/bindkeys';
import { manufacturerText, serviceText, type NearbyDevice } from './nearby';

/** What the device manager needs from the adapter */
export interface BleDeviceApi {
    /** Whether the adapter is shutting down: the databases may be closed already */
    isUnloading(): boolean;
    /**
     * Why a scan cannot run now
     *
     * @returns 'notReady' without Bluetooth, 'busy' while another scan runs, otherwise null
     */
    scanBlocker(): 'notReady' | 'busy' | null;
    /**
     * Receives the advertisements of all devices in range for a while, not only the monitored ones
     *
     * @param durationMs how long
     * @param onProgress called every second
     */
    scanNearby(durationMs: number, onProgress: (elapsedMs: number, found: number) => void): Promise<NearbyDevice[]>;
    /**
     * Creates the objects of the devices and extends the settings, so that they are recorded from now on.
     * A change of the settings restarts the adapter.
     *
     * @param devices the devices
     */
    addDevices(devices: NearbyDevice[]): Promise<{
        /** The new value of the setting "monitored services", if it changed */
        services?: string;
        /** The plugins that were switched on */
        plugins: string[];
        /** Whether all services are monitored now, because a device sends no service UUID */
        allBecauseNoUuid: boolean;
    }>;
}

const DEFAULT_SCAN_SECONDS = 10;
const DEFAULT_STALE_DAYS = 30;
/** The card shows so many values, the details show all */
const CARD_VALUES = 4;

function svgIcon(path: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="${path}"/></svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const ICON_BLUETOOTH = svgIcon(
    'M17.71 7.71 12 2h-1v7.59L6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 11 14.41V22h1l5.71-5.71-4.3-4.29zM13 5.83l1.88 1.88L13 9.59zm1.88 10.46L13 18.17v-3.76z',
);

/** Relative ID of a state without the device, e.g. "temperature" or "services.fe95" */
function stateName(deviceId: string, relId: string): string {
    return relId.slice(deviceId.length + 1);
}

export class BleDeviceManagement extends DeviceManagement<AdapterInstance> {
    private readonly api: BleDeviceApi;

    public constructor(adapter: AdapterInstance, api: BleDeviceApi) {
        super(adapter);
        this.api = api;
    }

    private full(relId: string): string {
        return `${this.adapter.namespace}.${relId}`;
    }

    /** The device objects of the instance and their state objects, keyed by the MAC address */
    private async readDevices(): Promise<Map<string, { device: ioBroker.Object; states: ioBroker.Object[] }>> {
        const result = new Map<string, { device: ioBroker.Object; states: ioBroker.Object[] }>();
        // The admin may still ask for the list while the instance stops
        if (this.api.isUnloading()) {
            return result;
        }
        const ns = this.adapter.namespace;
        const range = { startkey: `${ns}.`, endkey: `${ns}.香` };
        const devices = await this.adapter.getObjectViewAsync('system', 'device', range);
        const states = await this.adapter.getObjectViewAsync('system', 'state', range);
        for (const row of devices.rows) {
            if (row.value) {
                result.set(row.id.slice(ns.length + 1), { device: row.value, states: [] });
            }
        }
        for (const row of states.rows) {
            const relId = row.id.slice(ns.length + 1);
            // The MAC address contains no dots, so it is the first part of the ID
            const entry = result.get(relId.split('.')[0]);
            if (entry && row.value) {
                entry.states.push(row.value);
            }
        }
        for (const entry of result.values()) {
            entry.states.sort((a, b) => a._id.localeCompare(b._id));
        }
        return result;
    }

    protected override getInstanceInfo(): InstanceDetails {
        return {
            apiVersion: 'v3',
            identifierLabel: 'MAC',
            actions: [
                {
                    id: 'scan',
                    icon: 'search',
                    title: t('Scan for devices'),
                    description: t('Scan for devices'),
                    inputBefore: {
                        label: t('Scan duration (s)', DEFAULT_SCAN_SECONDS),
                        type: 'number',
                        // Admin does not fill in the default of instance actions yet: an empty field means the default
                        defaultValue: DEFAULT_SCAN_SECONDS,
                        allowEmptyValue: true,
                        min: 3,
                        max: 120,
                        step: 1,
                    },
                    handler: (
                        context: ActionContext,
                        options?: Record<string, any>,
                    ): Promise<InstanceRefreshResponse> => this.onScan(context, options?.value),
                },
                {
                    id: 'deleteStale',
                    icon: 'delete',
                    title: t('Delete old devices'),
                    description: t('Delete old devices'),
                    inputBefore: {
                        label: t('Not received for (days), empty: %s', DEFAULT_STALE_DAYS),
                        type: 'number',
                        defaultValue: DEFAULT_STALE_DAYS,
                        allowEmptyValue: true,
                        min: 1,
                        max: 3650,
                        step: 1,
                    },
                    handler: (
                        context: ActionContext,
                        options?: Record<string, any>,
                    ): Promise<InstanceRefreshResponse> => this.onDeleteStale(context, options?.value),
                },
            ],
        };
    }

    /** The devices that have not been received for so many days and that the user does not use */
    private async findStale(days: number): Promise<string[]> {
        const devices = await this.readDevices();
        const rssi = await this.adapter.getStatesAsync('*.rssi');
        const enums = await this.adapter.getForeignObjectsAsync('enum.*', 'enum');
        // the devices that are, or have something that is, in a room, function or other enum
        const inEnum = new Set(
            Object.values(enums)
                .flatMap(e => e.common.members ?? [])
                .filter(id => id.startsWith(this.full('')))
                .map(id => id.slice(this.full('').length).split('.')[0]),
        );
        return staleDevices(
            [...devices].map(([id, { states }]) => ({
                id,
                lastSeen: rssi[this.full(`${id}.rssi`)]?.ts,
                // e.g. a state that is recorded by a history adapter
                used: inEnum.has(id) || states.some(s => Object.keys(s.common.custom ?? {}).length > 0),
            })),
            days,
        );
    }

    private async onDeleteStale(context: ActionContext, value: unknown): Promise<InstanceRefreshResponse> {
        const days = Math.max(1, Math.floor(Number(value) || DEFAULT_STALE_DAYS));
        const found = await this.findStale(days);
        if (!found.length) {
            await context.showMessage(t('No old devices found'));
            return { refresh: false };
        }
        if (!(await context.showConfirmation(t('Delete %s devices not received for %s days?', found.length, days)))) {
            return { refresh: false };
        }
        // some may have been received while the question was open
        const stillOld = new Set(await this.findStale(days));
        const ids = found.filter(id => stillOld.has(id));
        const progress = await context.openProgress(t('Delete old devices'), { indeterminate: false, value: 0 });
        let deleted = 0;
        try {
            for (const id of ids) {
                if (this.api.isUnloading()) {
                    break;
                }
                await this.adapter.delObjectAsync(id, { recursive: true });
                deleted++;
                await progress.update({ value: Math.round((deleted / ids.length) * 100) });
            }
        } finally {
            await progress.close();
        }
        await context.showMessage(t('Devices deleted: %s', deleted));
        return { refresh: true };
    }

    protected override async loadDevices(context: DeviceLoadContext<string>): Promise<void> {
        const devices = await this.readDevices();
        context.setTotalDevices(devices.size);
        const sorted = [...devices.entries()].sort(([a, da], [b, db]) =>
            this.nameOf(a, da.device).localeCompare(this.nameOf(b, db.device), undefined, { numeric: true }),
        );
        for (const [id, { device, states }] of sorted) {
            context.addDevice(this.deviceInfo(id, device, states));
        }
    }

    private nameOf(id: string, device: ioBroker.Object): string {
        const name = device.common?.name;
        if (typeof name === 'string' && name.trim()) {
            return name;
        }
        if (name && typeof name === 'object') {
            return name.en || Object.values(name)[0] || id;
        }
        return id.toUpperCase();
    }

    /** The states that carry values: all but the signal strength */
    private valueStates(id: string, states: ioBroker.Object[]): ioBroker.Object[] {
        return states.filter(s => s._id !== this.full(`${id}.rssi`));
    }

    private stateItem(id: string, state: ioBroker.Object, wide = false): ConfigItemAny {
        const relId = state._id.slice(this.adapter.namespace.length + 1);
        const common = state.common as ioBroker.StateCommon;
        const name = typeof common.name === 'string' && common.name !== relId ? common.name : stateName(id, relId);
        return {
            type: 'state',
            oid: state._id,
            foreign: true,
            label: name,
            unit: common.unit,
            xs: 12,
            sm: wide ? 12 : 6,
        };
    }

    private deviceInfo(id: string, device: ioBroker.Object, states: ioBroker.Object[]): DeviceInfo<string> {
        const cardItems: Record<string, ConfigItemAny> = {};
        this.valueStates(id, states)
            .slice(0, CARD_VALUES)
            .forEach((state, i) => {
                cardItems[`v${i}`] = this.stateItem(id, state, true);
            });
        return {
            id,
            identifier: id.toUpperCase(),
            name: this.nameOf(id, device),
            icon: ICON_BLUETOOTH,
            connectionType: 'bluetooth',
            status: { rssi: { stateId: this.full(`${id}.rssi`) } },
            hasDetails: true,
            customInfo: Object.keys(cardItems).length ? { id, schema: { type: 'panel', items: cardItems } } : undefined,
            actions: [
                {
                    id: 'rename',
                    icon: 'edit',
                    description: t('Rename'),
                    inputBefore: {
                        label: t('Name'),
                        type: 'text',
                        defaultValue: this.nameOf(id, device),
                    },
                    handler: (deviceId: string, _context: ActionContext, options?: Record<string, any>) =>
                        this.onRename(deviceId, options?.value),
                },
                {
                    id: 'settings',
                    icon: 'settings',
                    description: t('Device settings'),
                    handler: (deviceId: string, context: ActionContext) => this.onSettings(deviceId, context),
                },
                {
                    id: 'delete',
                    icon: 'delete',
                    description: t('Delete device'),
                    confirmation: t('Delete device confirmation'),
                    handler: (deviceId: string) => this.onDelete(deviceId),
                },
            ],
        };
    }

    protected override async getDeviceDetails(id: string): Promise<DeviceDetails<string> | null | { error: string }> {
        const entry = (await this.readDevices()).get(id);
        if (!entry) {
            return { error: `Unknown device ${id}` };
        }
        const native = (entry.device.native || {}) as Record<string, unknown>;
        const items: Record<string, ConfigItemAny> = {
            _values: { type: 'header', text: t('Values'), size: 4, xs: 12 },
        };
        this.valueStates(id, entry.states).forEach((state, i) => {
            items[`v${i}`] = this.stateItem(id, state);
        });
        const rssi = await this.adapter.getStateAsync(`${id}.rssi`);
        Object.assign(items, {
            _device: { type: 'header', text: t('Device'), size: 4, newLine: true, xs: 12 },
            mac: { type: 'staticInfo', label: 'MAC', data: id.toUpperCase(), xs: 12, sm: 6 },
            rssi: {
                type: 'state',
                oid: this.full(`${id}.rssi`),
                foreign: true,
                label: t('Signal strength'),
                unit: 'dBm',
                xs: 12,
                sm: 6,
            },
            addressType: {
                type: 'staticInfo',
                label: t('Address type'),
                data: typeof native.addressType === 'string' ? native.addressType : '—',
                xs: 12,
                sm: 6,
            },
            connectable: {
                type: 'staticInfo',
                label: t('Connectable'),
                data: native.connectable === undefined ? '—' : native.connectable ? '✓' : '✗',
                xs: 12,
                sm: 6,
            },
            lastSeen: {
                type: 'staticInfo',
                label: t('Last seen'),
                data: rssi?.ts ? new Date(rssi.ts).toLocaleString() : '—',
                xs: 12,
                sm: 6,
            },
        } as Record<string, ConfigItemAny>);
        return { id, schema: { type: 'panel', items } };
    }

    // ---------------------------------------------------------------------------------------------
    // Actions

    private async onRename(id: string, value: unknown): Promise<DeviceRefreshResponse<string>> {
        const name = typeof value === 'string' ? value.trim() : '';
        if (!name) {
            return { refresh: 'none' };
        }
        await this.adapter.extendObjectAsync(id, { common: { name } });
        return { refresh: 'devices' };
    }

    private async onSettings(id: string, context: ActionContext): Promise<DeviceRefreshResponse<string>> {
        const object = await this.adapter.getObjectAsync(id);
        const rule = parsePresenceRule(object?.native?.presence);
        // Plant sensors do not advertise their battery: it can be read through a connection
        const states = (await this.readDevices()).get(id)?.states ?? [];
        const isPlantSensor = states.some(s => s._id === this.full(`${id}.fertility`));
        const battery: Record<string, ConfigItemAny> = isPlantSensor
            ? {
                  readBattery: {
                      type: 'checkbox',
                      label: t('Read battery once a day'),
                      help: t('Read battery help'),
                      newLine: true,
                      xs: 12,
                  },
              }
            : {};
        const isPowerSensor = object?.native?.sensor === 'cycling-power';
        const power: Record<string, ConfigItemAny> = isPowerSensor
            ? {
                  measurePower: {
                      type: 'checkbox',
                      label: t('Measure cycling power'),
                      help: t('Measure power help'),
                      newLine: true,
                      xs: 12,
                  },
              }
            : {};
        const isFlowerPower = object?.native?.sensor === 'flower-power';
        const flowerPower: Record<string, ConfigItemAny> = isFlowerPower
            ? {
                  readValues: {
                      type: 'checkbox',
                      label: t('Read values every 15 minutes'),
                      help: t('Read values help'),
                      newLine: true,
                      xs: 12,
                  },
              }
            : {};
        const isPvvx = object?.native?.sensor === 'pvvx';
        const isClock = isPvvx || object?.native?.sensor === 'lywsd02';
        const clock: Record<string, ConfigItemAny> = isClock
            ? {
                  syncClock: {
                      type: 'checkbox',
                      label: t('Set the clock automatically'),
                      help: t(isPvvx ? 'Set pvvx clock help' : 'Set clock help'),
                      newLine: true,
                      xs: 12,
                  },
              }
            : {};
        const stored: unknown = object?.native?.bindkey;
        const bindkey = typeof stored === 'string' && stored ? this.adapter.decrypt(stored) : '';
        const form = await context.showForm(
            {
                type: 'panel',
                items: {
                    enabled: {
                        type: 'checkbox',
                        label: t('Presence detection'),
                        help: t('Presence help'),
                        xs: 12,
                    },
                    packets: {
                        type: 'number',
                        label: t('Packets until present'),
                        min: 1,
                        max: 20,
                        step: 1,
                        disabled: '!data.enabled',
                        xs: 12,
                    },
                    absenceSeconds: {
                        type: 'number',
                        label: t('Time until absent (s)'),
                        min: 1,
                        max: 86400,
                        step: 1,
                        disabled: '!data.enabled',
                        xs: 12,
                    },
                    ...battery,
                    ...power,
                    ...flowerPower,
                    ...clock,
                    bindkey: {
                        type: 'password',
                        label: t('Bindkey'),
                        help: t('Bindkey help'),
                        newLine: true,
                        xs: 12,
                    },
                },
            },
            {
                data: {
                    enabled: !!rule,
                    ...(rule ?? DEFAULT_PRESENCE_RULE),
                    readBattery: object?.native?.readBattery === true,
                    measurePower: object?.native?.measurePower === true,
                    readValues: object?.native?.readValues === true,
                    syncClock: object?.native?.syncClock === true,
                    bindkey,
                },
                title: t('Device settings'),
            },
        );
        if (!form) {
            return { refresh: 'none' };
        }
        const next = form.enabled ? parsePresenceRule(form) : null;
        const input = String(form.bindkey ?? '').trim();
        const nextKey = input ? parseBindkey(input) : '';
        if (next === undefined) {
            await context.showMessage(t('Invalid presence values'));
        } else if (nextKey === undefined) {
            await context.showMessage(t('Invalid bindkey'));
        } else {
            // the adapter follows the changes of the device objects
            await this.adapter.extendObjectAsync(id, {
                native: {
                    presence: next,
                    ...(isPlantSensor ? { readBattery: !!form.readBattery } : {}),
                    ...(isPowerSensor ? { measurePower: !!form.measurePower } : {}),
                    ...(isFlowerPower ? { readValues: !!form.readValues } : {}),
                    ...(isClock ? { syncClock: !!form.syncClock } : {}),
                    // only a change: an empty value switches off a key of the old settings table
                    ...(nextKey !== bindkey ? { bindkey: nextKey && this.adapter.encrypt(nextKey) } : {}),
                },
            });
        }
        return { refresh: 'none' };
    }

    private async onDelete(id: string): Promise<DeviceRefreshResponse<string>> {
        await this.adapter.delObjectAsync(id, { recursive: true });
        return { refresh: 'devices' };
    }

    private async onScan(context: ActionContext, seconds: unknown): Promise<InstanceRefreshResponse> {
        const blocker = this.api.scanBlocker();
        if (blocker) {
            await context.showMessage(
                blocker === 'busy' ? t('A scan is already running') : t('Bluetooth is not ready'),
            );
            return { refresh: false };
        }
        const durationMs = Math.max(3, Math.min(120, Number(seconds) || DEFAULT_SCAN_SECONDS)) * 1000;
        const progress = await context.openProgress(t('Scanning'), { value: 0, label: t('Devices found: %s', 0) });
        // dm-utils answers one GUI request at a time: an update sent before the last one was answered
        // arrives late and opens the progress dialog again over the following form
        let pendingUpdate: Promise<void> | undefined;
        const closeProgress = async (): Promise<void> => {
            await pendingUpdate;
            await progress.close();
        };
        let found: NearbyDevice[];
        try {
            found = await this.api.scanNearby(durationMs, (elapsedMs, count) => {
                if (pendingUpdate) {
                    return;
                }
                pendingUpdate = progress
                    .update({
                        value: Math.min(100, Math.round((elapsedMs / durationMs) * 100)),
                        label: t('Devices found: %s', count),
                    })
                    .catch(() => undefined)
                    .finally(() => {
                        pendingUpdate = undefined;
                    });
            });
        } catch (e) {
            await closeProgress();
            await context.showMessage((e as Error).message);
            return { refresh: false };
        }
        await closeProgress();

        const known = new Set([...(await this.readDevices()).keys()].map(id => id.toLowerCase()));
        const fresh = found.filter(d => !known.has(d.address.toLowerCase()));
        if (!fresh.length) {
            await context.showMessage(t('No new devices found'));
            return { refresh: false };
        }

        const items: Record<string, ConfigItemAny> = {
            _info: { type: 'staticText', text: t('Select the devices to add'), xs: 12 },
        };
        const data: Record<string, boolean> = {};
        fresh.forEach((device, i) => {
            const facts: (ioBroker.Translated | string)[] = [
                device.plugin ? t('Plugin: %s', device.plugin) : t('Raw data only'),
            ];
            if (device.serviceUuids.length) {
                facts.push(t('Services: %s', device.serviceUuids.map(serviceText).join(', ')));
            }
            if (device.manufacturerId !== undefined) {
                facts.push(t('Manufacturer: %s', manufacturerText(device.manufacturerId)));
            }
            items[`add_${i}`] = {
                type: 'checkbox',
                label: `${device.name || '—'} · ${device.address.toUpperCase()} · ${device.rssi} dBm`,
                noTranslation: true,
                newLine: true,
                xs: 12,
            };
            items[`info_${i}`] = {
                type: 'staticText',
                text: join(' · ', facts),
                xs: 12,
                style: { fontSize: 'smaller', opacity: 0.7, marginTop: -8, paddingLeft: 32 },
            };
            // Preselect the devices a plugin understands; the others send mostly unrelated data (phones, TVs, ...)
            data[`add_${i}`] = !!device.plugin;
        });

        const result = await context.showForm(
            { type: 'panel', items },
            {
                data,
                title: t('Nearby devices'),
                buttons: ['apply', 'cancel'],
                maxWidth: 'md',
                ignoreApplyDisabled: true,
            },
        );
        const selected = result ? fresh.filter((_d, i) => !!result[`add_${i}`]) : [];
        if (!selected.length) {
            return { refresh: false };
        }

        const changes = await this.api.addDevices(selected);
        const settings: ioBroker.Translated[] = [];
        if (changes.allBecauseNoUuid) {
            settings.push(t('monitored services: %s', t('all services')));
        } else if (changes.services) {
            settings.push(t('monitored services: %s', changes.services));
        }
        if (changes.plugins.length) {
            settings.push(t('plugins: %s', changes.plugins.join(', ')));
        }
        await context.showMessage(
            settings.length
                ? join(' ', [t('Devices added: %s', selected.length), t('Settings extended: %s', join('; ', settings))])
                : t('Devices added: %s', selected.length),
        );
        return { refresh: true };
    }
}
