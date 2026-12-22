import _default from './_default';
import bthome from './bthome';
import cometBlue from './comet-blue';
import cyclingPower from './cycling-power';
import miFlora from './mi-flora';
import type { Plugin } from './plugin';
import qingping from './qingping';
import ruuviTag from './ruuvi-tag';
import mopeka from './mopeka';
import parrot from './parrot';
import govee from './govee';
import atc from './atc';
import magicSwitchBot from './magicswitchbot';
import iGrill from './igrill';
import miScale from './mi-scale';
import switchbot from './switchbot';
import eddystone from './eddystone';
import xiaomi from './xiaomi';

export default [
    xiaomi,
    miFlora,
    ruuviTag,
    mopeka,
    govee,
    atc,
    magicSwitchBot,
    iGrill,
    miScale,
    switchbot,
    eddystone,
    bthome,
    qingping,
    cometBlue,
    cyclingPower,
    parrot,
    _default,
] as Plugin[];
