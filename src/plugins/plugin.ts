import type { PeripheralInfo } from '../lib/scanProcessInterface';
import type { AdapterTimers } from '../lib/timers';

export type DeviceObjectDefinition = Partial<Pick<ioBroker.DeviceObject, 'common' | 'native'>>;
export type ChannelObjectDefinition = Partial<Pick<ioBroker.ChannelObject, 'common' | 'native'>> & { id: string };
export type StateObjectDefinition = Partial<Pick<ioBroker.StateObject, 'common' | 'native'>> & { id: string };

/**
 * Defines the object structure for a handled peripheral.
 * RSSI is created by default
 */
export interface PeripheralObjectStructure {
    /**
     * How the device object should look like.
     */
    device: DeviceObjectDefinition;
    /**
     * Which channels to create.
     * May be undefined if the plugin knows that the objects exist or none should be created.
     */
    channels: ChannelObjectDefinition[] | undefined;
    /**
     * Which states to create.
     */
    states: StateObjectDefinition[];
}

/** An open GATT connection to a device, held by the ble-gateway adapter */
export interface PluginGattConnection {
    /** The characteristics of the device: UUIDs in the short form if they have one, properties e.g. "write" */
    readonly characteristics?: readonly { serviceUuid: string; uuid: string; properties: string[] }[];
    /** Calls onData for every notification of the characteristic */
    subscribe(characteristic: string, onData: (data: Buffer) => void, service?: string): Promise<void>;
    /** Writes to the characteristic, with response unless withoutResponse is true */
    write(characteristic: string, data: Buffer, withoutResponse?: boolean, service?: string): Promise<void>;
    /** Reads the value of the characteristic */
    read(characteristic: string, service?: string): Promise<Buffer>;
    disconnect(): Promise<void>;
}

/** What the adapter gives a plugin command */
export interface PluginCommandContext {
    /** Connects to the device through the ble-gateway adapter */
    connect(address: string): Promise<PluginGattConnection>;
    /** The timers of the adapter, to be used instead of the global ones: js-controller clears them when it stops */
    timers: AdapterTimers;
}

/**
 * A command that can be sent to the adapter with sendTo. The answer is sent back to the caller,
 * a thrown error as { error: message }.
 */
export type PluginCommand = (message: Record<string, unknown>, context: PluginCommandContext) => Promise<unknown>;

/** Defines the interface a plugin has to expose */
export interface Plugin<TContext = any> {
    /** Name of the plugin */
    name: string;
    /** Description of the plugin */
    description: string;
    /** A list of services to include in the scan */
    advertisedServices: string[];
    /** Bluetooth company identifiers whose manufacturer data is wanted even if no monitored service is advertised */
    manufacturerIds?: number[];
    /**
     * Whether the local scan must report advertisements and scan responses separately. noble otherwise merges
     * them, and the manufacturer data of the scan response replaces the one of the advertisement.
     */
    separateScanResponses?: boolean;
    /** Commands of the plugin that control devices, by the name used with sendTo */
    commands?: Record<string, PluginCommand>;

    /** Determines whether this plugin is handling a peripheral or not */
    isHandling: (peripheral: PeripheralInfo) => boolean;
    /** Creates an object used by {@link defineObjects} and {@link getValues} to create their return values */
    createContext: (peripheral: PeripheralInfo) => TContext | undefined;
    /** Defines the object structure for a handled peripheral. */
    defineObjects: (context: TContext) => PeripheralObjectStructure | undefined;
    /** Returns the values extracted from the peripheral */
    getValues: (context: TContext) => Record<string, any> | undefined;
}

export function getServiceData(peripheral: PeripheralInfo, uuid: string): Buffer | undefined {
    for (const entry of peripheral.advertisement?.serviceData ?? []) {
        if (entry.uuid === uuid) {
            return entry.data;
        }
    }
}
