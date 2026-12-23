import _default from './_default';
import bthome from './bthome';
import cometBlue from './comet-blue';
import cyclingPower from './cycling-power';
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
import skyrc from './skyrc';
import switchbot from './switchbot';
import eddystone from './eddystone';
import xiaomi from './xiaomi';

export default [
    xiaomi,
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
    skyrc,
    _default,
] as Plugin[];
