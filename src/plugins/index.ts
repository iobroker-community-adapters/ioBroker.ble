import _default from './_default';
import bthome from './bthome';
import miFlora from './mi-flora';
import type { Plugin } from './plugin';
import qingping from './qingping';
import ruuviTag from './ruuvi-tag';
import miScale from './mi-scale';
import xiaomi from './xiaomi';

export default [xiaomi, miFlora, ruuviTag, miScale, bthome, qingping, _default] as Plugin[];
