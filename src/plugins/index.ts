import _default from './_default';
import bthome from './bthome';
import miFlora from './mi-flora';
import type { Plugin } from './plugin';
import qingping from './qingping';
import ruuviTag from './ruuvi-tag';
import xiaomi from './xiaomi';

export default [xiaomi, miFlora, ruuviTag, bthome, qingping, _default] as Plugin[];
