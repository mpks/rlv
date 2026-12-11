/**
 * embed/viewer.js
 *
 * Embeddable RLV viewer. Defines the Viewer class:
 *
 *   const V = new Viewer();       // or new Viewer('element-id')
 *   V.set_expt('data.expt');
 *   V.set_refl('data.refl');
 *   V.start();
 *
 * Built into viewer.js + viewer.css by vite.embed.config.js. Third-party
 * libraries are not included; they come from rlv-libs.js
 * (vite.libs.config.js), which must be loaded first.
 *
 * URLs given to set_expt / set_refl come from the host page's code; the
 * viewer never reads URLs from the page address.
 */

import * as THREE from 'three';
import { TrackballControls }
  from 'three/addons/controls/TrackballControls.js';

import { ExptParser } from '../src/io/ExptParser.js';
import { ReflParser } from '../src/io/ReflParser.js';
import { buildRLV } from '../src/io/rlv_io.js';

import './viewer.css';

const VERSION =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

const HINT_START =
  'Choose an .expt and a .refl file. '
  + 'You can select both at once in the file dialog.';

// Usual reflection file for each DIALS experiment file, for the hint.
const REFL_FOR = { imported: 'strong', models: 'strong' };

const isExpt = f => /\.(expt|json)$/i.test(f.name);
const isRefl = f => /\.refl$/i.test(f.name);
const stem = name => name.replace(/\.[^.]*$/, '');

const TEMPLATE = `
  <div class="rlv-top">
    <span class="rlv-title">RLV</span>
    <button class="rlv-btn" data-act="reset"
            title="Fit all spots in the view">Reset view</button>
    <span class="rlv-status" data-ref="status">No data loaded</span>
    <span class="rlv-version">${VERSION}</span>
  </div>
  <div class="rlv-main">
    <div class="rlv-side">
      <div class="rlv-section">Data</div>
      <div class="rlv-file" data-ref="exptRow">
        <div class="rlv-file-label">Experiments (.expt)</div>
        <div class="rlv-file-line">
          <span class="rlv-file-name rlv-empty"
                data-ref="exptName">not selected</span>
          <button class="rlv-btn" data-act="pick">Choose…</button>
        </div>
      </div>
      <div class="rlv-file" data-ref="reflRow">
        <div class="rlv-file-label">Reflections (.refl)</div>
        <div class="rlv-file-line">
          <span class="rlv-file-name rlv-empty"
                data-ref="reflName">not selected</span>
          <button class="rlv-btn" data-act="pick">Choose…</button>
        </div>
      </div>
      <div class="rlv-hint" data-ref="hint">${HINT_START}</div>
      <div class="rlv-info" data-ref="info"></div>
      <input type="file" data-ref="file" multiple
             accept=".expt,.refl,.json" hidden/>
      <div class="rlv-section">Display</div>
      <label class="rlv-row">
        <span>Point size</span>
        <input type="range" min="1" max="15" step="0.5" value="1"
               data-ref="size"/>
        <span class="rlv-num" data-ref="sizeNum">1</span>
      </label>
    </div>
    <div class="rlv-view" data-ref="view"></div>
  </div>
`;

export class Viewer {
  /**
   * @param {HTMLElement|string} [container] element or element id to draw
   *   into. Without one, the viewer fills the page.
   */
  constructor(container) {
    if (typeof container === 'string') {
      container = document.getElementById(container);
      if (!container) throw new Error('RLV: no element with that id');
    }
    if (!container) {
      container = document.createElement('div');
      container.className = 'rlv-fullpage';
      document.body.appendChild(container);
    }

    this._exptUrl = null;
    this._reflUrl = null;
    this._exptFile = null;    // files chosen in the side panel
    this._reflFile = null;
    this._started = false;
    this._points = null;
    this._raf = 0;

    this._root = document.createElement('div');
    this._root.className = 'rlv-embed';
    this._root.innerHTML = TEMPLATE;
    container.appendChild(this._root);

    this._el = {};
    for (const e of this._root.querySelectorAll('[data-ref]')) {
      this._el[e.dataset.ref] = e;
    }

    this._initScene();
    this._initControls();
  }

  // ── Public API ──────────────────────────

  /** URL of the .expt file (absolute or relative to the page). */
  set_expt(url) { this._exptUrl = url; }

  /** URL of the .refl file (absolute or relative to the page). */
  set_refl(url) { this._reflUrl = url; }

  /**
   * Start drawing, and download and show the files if URLs were set.
   * Returns a Promise that resolves when loading is finished.
   */
  async start() {
    if (!this._started) {
      this._started = true;
      this._loop();
    }
    if (!this._exptUrl && !this._reflUrl) return;
    if (!this._exptUrl || !this._reflUrl) {
      this._status('Need both an .expt and a .refl URL', true);
      return;
    }
    try {
      this._status('Downloading…');
      const [expt, refl] = await Promise.all([
        fetchAsFile(this._exptUrl, '.expt'),
        fetchAsFile(this._reflUrl, '.refl'),
      ]);
      await this.load_files(expt, refl);
    } catch (e) {
      this._status(e.message || String(e), true);
      console.error(e);
    }
  }

  /** Show an .expt and a .refl given as File (or Blob with a name). */
  async load_files(exptFile, reflFile) {
    this._exptFile = exptFile;
    this._reflFile = reflFile;
    this._showFiles();
    this._status('Reading files…');
    try {
      const ep = new ExptParser();
      const rp = new ReflParser();
      await ep.parseExperiment(exptFile);
      await rp.parseReflectionTableFromMsgpackFile(reflFile);
      this._status('Computing reciprocal lattice points…');
      const rlv = buildRLV(ep, rp);
      this._setPoints(rlv.points, rlv.colors);
      const n = rlv.points.length / 3;
      this._el.info.textContent = `${n.toLocaleString()} spots`;
      this._status('Ready');
    } catch (e) {
      this._status(e.message || String(e), true);
      console.error(e);
    }
  }

  /** Remove the viewer from the page and free its GPU memory. */
  destroy() {
    cancelAnimationFrame(this._raf);
    this._resizeObs.disconnect();
    this._controls.dispose();
    if (this._points) {
      this._points.geometry.dispose();
      this._points.material.dispose();
    }
    this._renderer.dispose();
    this._root.remove();
  }

  // ── Scene ───────────────────────────────

  _initScene() {
    const view = this._el.view;
    this._renderer = new THREE.WebGLRenderer({ antialias: true });
    this._renderer.setPixelRatio(window.devicePixelRatio);
    this._renderer.setClearColor(0x0d0d14);
    view.appendChild(this._renderer.domElement);

    this._scene = new THREE.Scene();
    // Orthographic: no perspective, so the spacing of the spots does not
    // depend on how far they are from the viewer. _halfHeight is half the
    // visible height in scene units; _resize() sets the width from it.
    this._halfHeight = 100;
    this._camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1e6);
    this._camera.position.set(0, 0, 500);

    this._controls = new TrackballControls(
      this._camera, this._renderer.domElement);
    this._controls.rotateSpeed = 3;

    // Small axes at the origin, so an empty view is not just black.
    this._scene.add(new THREE.AxesHelper(50));

    // Follow the size of the view element, not the window: the host page
    // decides how big the viewer is.
    this._resizeObs = new ResizeObserver(() => this._resize());
    this._resizeObs.observe(view);
    this._resize();
  }

  _resize() {
    const view = this._el.view;
    const w = view.clientWidth || 1;
    const h = view.clientHeight || 1;
    this._renderer.setSize(w, h);
    this._setFrustum(w / h);
    this._controls.handleResize();
  }

  _setFrustum(aspect) {
    const hh = this._halfHeight;
    this._camera.left = -hh * aspect;
    this._camera.right = hh * aspect;
    this._camera.top = hh;
    this._camera.bottom = -hh;
    this._camera.updateProjectionMatrix();
  }

  _loop() {
    this._raf = requestAnimationFrame(() => this._loop());
    this._controls.update();
    this._renderer.render(this._scene, this._camera);
  }

  _setPoints(positions, colors) {
    if (this._points) {
      this._scene.remove(this._points);
      this._points.geometry.dispose();
      this._points.material.dispose();
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position',
      new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color',
      new THREE.BufferAttribute(colors, 3));
    geom.computeBoundingSphere();
    const mat = new THREE.PointsMaterial({
      size: Number(this._el.size.value),
      sizeAttenuation: false,   // size in screen pixels
      vertexColors: true,
    });
    this._points = new THREE.Points(geom, mat);
    this._scene.add(this._points);
    this._fit();
  }

  _fit() {
    const s = this._points?.geometry.boundingSphere;
    const r = s && s.radius > 0 ? s.radius : 100;
    const c = s ? s.center : new THREE.Vector3();
    // Show the whole bounding sphere with a small margin. The camera
    // distance only has to keep all spots between the near and far planes.
    const dist = r * 4;
    this._halfHeight = r * 1.1;
    this._camera.zoom = 1;
    this._camera.position.copy(c).add(new THREE.Vector3(0, 0, dist));
    this._camera.up.set(0, 1, 0);
    this._camera.near = dist - 2 * r;
    this._camera.far = dist + 2 * r;
    const v = this._el.view;
    this._setFrustum((v.clientWidth || 1) / (v.clientHeight || 1));
    this._controls.target.copy(c);
    this._controls.update();
  }

  // ── Controls ────────────────────────────

  _initControls() {
    const act = a => this._root.querySelector(`[data-act="${a}"]`);
    act('reset').addEventListener('click', () => this._fit());
    // Both Choose… buttons open the same dialog. The chosen files are
    // sorted by extension, so either button takes one file or both.
    for (const b of this._root.querySelectorAll('[data-act="pick"]')) {
      b.addEventListener('click', () => this._el.file.click());
    }
    this._el.file.addEventListener('change', () => {
      const files = [...this._el.file.files];
      this._el.file.value = '';     // allow picking the same files again
      this._takeFiles(files);
    });

    this._el.size.addEventListener('input', () => {
      const v = Number(this._el.size.value);
      this._el.sizeNum.textContent = v;
      if (this._points) this._points.material.size = v;
    });
  }

  /** Sort chosen files into the .expt / .refl slots; load when both set. */
  _takeFiles(files) {
    const expts = files.filter(isExpt);
    const refls = files.filter(isRefl);
    if (!expts.length && !refls.length) {
      this._status('Choose .expt and .refl files', true);
      return;
    }
    // Several of each: prefer a pair with the same name (indexed.expt +
    // indexed.refl).
    let expt = expts[0] ?? null;
    let refl = refls[0] ?? null;
    for (const e of expts) {
      const r = refls.find(r => stem(r.name) === stem(e.name));
      if (r) { expt = e; refl = r; break; }
    }
    if (expt) this._exptFile = expt;
    if (refl) this._reflFile = refl;

    if (this._exptFile && this._reflFile) {
      if (!this._started) { this._started = true; this._loop(); }
      this.load_files(this._exptFile, this._reflFile);
    } else {
      this._showFiles();
    }
  }

  /** Show the chosen file names and what is still missing. */
  _showFiles() {
    const show = (el, file) => {
      el.textContent = file ? file.name : 'not selected';
      el.title = file ? file.name : '';
      el.classList.toggle('rlv-empty', !file);
    };
    show(this._el.exptName, this._exptFile);
    show(this._el.reflName, this._reflFile);

    const e = this._exptFile, r = this._reflFile;
    this._el.exptRow.classList.toggle('rlv-next', !e && !!r);
    this._el.reflRow.classList.toggle('rlv-next', !!e && !r);
    let hint = '';
    if (e && !r) {
      const s = stem(e.name);
      hint = `Now choose the reflections, usually ${REFL_FOR[s] ?? s}.refl`;
    } else if (r && !e) {
      hint = `Now choose the experiments, usually ${stem(r.name)}.expt`;
    } else if (!e && !r) {
      hint = HINT_START;
    }
    this._el.hint.textContent = hint;
    this._el.hint.hidden = !hint;
  }

  _status(msg, isError = false) {
    this._el.status.textContent = msg;
    this._el.status.classList.toggle('rlv-error', isError);
  }
}

/** Download a URL and return it as a File with the right extension. */
async function fetchAsFile(url, ext) {
  const u = new URL(url, window.location.href);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error(`Only http(s) URLs are supported: ${url}`);
  }
  let resp;
  try {
    resp = await fetch(u);
  } catch {
    throw new Error(`Could not download ${u.href} (network error)`);
  }
  if (!resp.ok) {
    throw new Error(
      `Could not download ${u.href} (HTTP ${resp.status})`);
  }
  const blob = await resp.blob();
  let name = decodeURIComponent(u.pathname.split('/').pop() || '');
  if (!name.toLowerCase().endsWith(ext)) name = (name || 'data') + ext;
  return new File([blob], name);
}

// Global for pages that load viewer.js with a plain <script> tag.
window.Viewer = Viewer;
