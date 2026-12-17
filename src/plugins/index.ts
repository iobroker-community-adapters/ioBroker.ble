import _default from './_default';
import bthome from './bthome';
import miFlora from './mi-flora';
import type { Plugin } from './plugin';
import qingping from './qingping';
import ruuviTag from './ruuvi-tag';
import atc from './atc';
import iGrill from './igrill';
import miScale from './mi-scale';
import switchbot from './switchbot';
import eddystone from './eddystone';
import xiaomi from './xiaomi';

export default [xiaomi, miFlora, ruuviTag, atc, miScale, switchbot, eddystone, bthome, qingping, _default] as Plugin[];
export default [
    xiaomi,
    miFlora,
    ruuviTag,
    iGrill,
    miScale,
    switchbot,
    eddystone,
    bthome,
    qingping,
    _default,
] as Plugin[];
