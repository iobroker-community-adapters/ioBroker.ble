import { expect } from 'chai';
import { enabledPluginNames, migratePluginSettings, pluginNames, withPlugins } from './plugin-settings';

describe('plugin settings', () => {
    it('reads the names of a text or a list', () => {
        expect(pluginNames(' Xiaomi, bthome ,, xiaomi')).to.deep.equal(['xiaomi', 'bthome']);
        expect(pluginNames(['BTHome', 'ruuvi-tag'])).to.deep.equal(['bthome', 'ruuvi-tag']);
        expect(pluginNames(undefined)).to.deep.equal([]);
        expect(pluginNames(0)).to.deep.equal([]);
    });

    it('switches on the plugins of the list and of older settings', () => {
        expect(enabledPluginNames(['bthome'], 'mi-flora, Xiaomi')).to.deep.equal(['bthome', 'xiaomi']);
        // settings of older versions have no list
        expect(enabledPluginNames(undefined, 'bthome, no-such-plugin')).to.deep.equal(['bthome']);
    });

    it('puts added plugins into the list', () => {
        expect(withPlugins(['xiaomi'], ['BTHome'])).to.deep.equal({ pluginList: ['bthome', 'xiaomi'], plugins: '' });
    });

    it('moves the plugins of older settings into the list', () => {
        expect(migratePluginSettings(undefined, 'mi-flora, bthome, my-plugin')).to.deep.equal({
            pluginList: ['bthome', 'xiaomi'],
            plugins: '',
        });
        expect(migratePluginSettings(['xiaomi'], '')).to.be.undefined;
    });
});
