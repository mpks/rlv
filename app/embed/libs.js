/**
 * embed/libs.js
 *
 * Third-party libraries used by the embeddable viewer, built into
 * rlv-libs.js by vite.libs.config.js. Loaded as a plain <script> before
 * viewer.js, it defines these globals:
 *
 *   RLV_THREE     three.js + TrackballControls
 *   RLV_HDF5      jsfive (HDF5 .refl files)
 *   RLV_MSGPACK   @ygoe/msgpack (msgpack .refl files)
 *   RLV_LZ4       lz4js (compressed data in .expt files)
 *
 * The RLV_ prefix keeps them from clashing with copies of the same
 * libraries that the host page may load.
 *
 * When the viewer starts importing another library (or three.js add-on),
 * add it here and to LIBRARY_GLOBALS in vite.embed.config.js.
 */

import * as three from 'three';
import { TrackballControls }
  from 'three/addons/controls/TrackballControls.js';
import * as hdf5 from 'jsfive';
import msgpack from '@ygoe/msgpack';
import LZ4 from 'lz4js';

window.RLV_THREE = { ...three, TrackballControls };
window.RLV_HDF5 = hdf5;
window.RLV_MSGPACK = msgpack;
window.RLV_LZ4 = LZ4;
