/**
 * The plugins in the settings are the ones of the list (pluginList). Older settings name them in a text field
 * (plugins), which the settings page does not show anymore: its content is moved into the list once.
 */

/** The plugins the settings offer in the list, in lower case as the settings store them */
export const SELECTABLE_PLUGINS: readonly string[] = [
    'xiaomi',
    'ruuvi-tag',
    'bthome',
    'qingping',
    'comet-blue',
    'skyrc',
    'mopeka',
    'govee',
    'atc',
    'magicswitchbot',
    'igrill',
    'cycling-power',
    'parrot',
    'mi-scale',
    'switchbot',
    'eddystone',
];

/**
 * Lower case plugin names of a setting
 *
 * @param value comma separated names, or a list of names
 */
export function pluginNames(value: unknown): string[] {
    const names = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
    return names
        .filter((name): name is string => typeof name === 'string')
        .map(name => name.trim().toLowerCase())
        .filter((name, i, all) => name !== '' && all.indexOf(name) === i);
}

/** Former names that are not offered anymore */
const ALIASES: Readonly<Record<string, string>> = { 'mi-flora': 'xiaomi' };

/**
 * The plugins of the settings that exist
 *
 * @param names lower case plugin names
 */
function selectable(names: string[]): string[] {
    return pluginNames(names.map(name => ALIASES[name] ?? name)).filter(name => SELECTABLE_PLUGINS.includes(name));
}

/**
 * The plugins switched on in the settings
 *
 * @param pluginList the setting pluginList: the plugins selected in the list
 * @param plugins the setting plugins of older versions, comma separated
 */
export function enabledPluginNames(pluginList: unknown, plugins: unknown): string[] {
    return selectable([...pluginNames(pluginList), ...pluginNames(plugins)]);
}

/**
 * The settings with more plugins in the list
 *
 * @param pluginList the setting pluginList
 * @param added the names of the plugins to switch on
 */
export function withPlugins(pluginList: unknown, added: string[]): { pluginList: string[]; plugins: string } {
    return { pluginList: enabledPluginNames(pluginList, added).sort(), plugins: '' };
}

/**
 * Older settings name the plugins in the text field: they move into the list, unknown names are dropped
 *
 * @param pluginList the setting pluginList
 * @param plugins the setting plugins
 * @returns the changed settings, or undefined when the text field is empty
 */
export function migratePluginSettings(
    pluginList: unknown,
    plugins: unknown,
): { pluginList: string[]; plugins: string } | undefined {
    const names = pluginNames(plugins);
    return names.length ? withPlugins(pluginList, names) : undefined;
}
