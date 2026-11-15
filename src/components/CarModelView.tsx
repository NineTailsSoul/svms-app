import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { PITCH_SIGN, ROLL_SIGN, YAW_SIGN } from '../utils/cube3d';
import { CarView } from './CarView';

// If the car's FRONT is on the wrong side, change this to 0, 90, 180 or 270.
// Reference: the old cube's BLUE face was the front.
const MODEL_YAW_DEG = 90;

// TEMPORARY: true = drag to rotate / pinch to zoom, and the camera values print in the terminal.
const TUNE = false;
// camera: azimuth (deg), elevation (deg), distance (smaller = bigger car)
const CAM = { az: 163.3, el: 16.8, dist: 3.78 };

// Reads car.glb + the three.js scripts from the app's own files (works offline) and caches them.
// Call preloadCarModel() at app start to do this in the background.
type CarAssets = { model: string; three: string; loader: string };
let assetsPromise: Promise<CarAssets> | null = null;
export function preloadCarModel(): Promise<CarAssets> {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const [model, three, loader] = await Asset.loadAsync([
        require('../../assets/models/car.glb'),
                                                           require('../../assets/vendor/three.min.txt'),
                                                           require('../../assets/vendor/GLTFLoader.txt'),
      ]);
      const read = (a: Asset, encoding: FileSystem.EncodingType) =>
      FileSystem.readAsStringAsync(a.localUri ?? a.uri, { encoding });
      const [m, t, l] = await Promise.all([
        read(model, FileSystem.EncodingType.Base64),
                                          read(three, FileSystem.EncodingType.UTF8),
                                          read(loader, FileSystem.EncodingType.UTF8),
      ]);
      return { model: m, three: t, loader: l };
    })();
    assetsPromise.catch(() => {
      assetsPromise = null; // allow a retry next time
    });
  }
  return assetsPromise;
}

const num = (v: number) => (Number.isFinite(v) ? v : 0);

function buildHtml(w: number, h: number, three: string, loader: string) {
  const inline = (code: string) => code.replace(/<\/script/gi, '<\\/script');
  const cfg = JSON.stringify({ w, h, cam: CAM, tune: TUNE, yaw: MODEL_YAW_DEG, ps: PITCH_SIGN, rs: ROLL_SIGN, ys: YAW_SIGN });
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
  <style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}canvas{display:block;touch-action:none}</style></head><body>
  <script>${inline(three)}</script>
  <script>${inline(loader)}</script>
  <script>
  var CFG = ${cfg};
  function post(m){ try{ window.ReactNativeWebView.postMessage(m); }catch(e){} }
  function log(m){ /* debug: post('log:' + m); */ }
  window.onerror = function(m){ post('error:' + m); };
  try {
    var W = window.innerWidth || CFG.w, H = window.innerHeight || CFG.h;
    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.8;
    document.body.appendChild(renderer.domElement);
    log('webgl ok, page size ' + W + 'x' + H + ', three ' + THREE.REVISION);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);
    var cam = { az: CFG.cam.az, el: CFG.cam.el, d: CFG.cam.dist };
    var dirty = true;
    function placeCamera(){
      var a = cam.az * Math.PI / 180, e = cam.el * Math.PI / 180;
      camera.position.set(cam.d * Math.cos(e) * Math.cos(a), cam.d * Math.sin(e), -cam.d * Math.cos(e) * Math.sin(a));
      camera.lookAt(0, 0, 0);
      dirty = true;
    }
    placeCamera();

    if (CFG.tune) {
      var lastP = null, lastD = 0;
      var onePt = function(e){ return e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; };
      var twoDist = function(e){ return e.touches.length >= 2 ? Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) : 0; };
      document.addEventListener('touchstart', function(e){ post('touch:1'); lastP = onePt(e); lastD = twoDist(e); }, { passive: false });
      document.addEventListener('touchmove', function(e){
        e.preventDefault();
        var p = onePt(e), pd = twoDist(e);
        if (p && lastP) {
          cam.az -= (p[0] - lastP[0]) * 0.4;
          cam.el = Math.max(-10, Math.min(85, cam.el + (p[1] - lastP[1]) * 0.4));
        }
        if (pd && lastD) cam.d = Math.max(3, Math.min(20, cam.d * lastD / pd));
        lastP = p; lastD = pd;
        placeCamera();
      }, { passive: false });
      document.addEventListener('touchend', function(e){
        lastP = onePt(e); lastD = twoDist(e);
        if (e.touches.length === 0) {
          post('touch:0');
          log('CAMERA az=' + cam.az.toFixed(1) + ' el=' + cam.el.toFixed(1) + ' dist=' + cam.d.toFixed(2));
        }
      }, { passive: false });
    }

    // lights ride on the camera, so the car is always lit from the viewer's side
    scene.add(camera);
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2d33, 0.3));
    var key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(-3, 4, 3);
    camera.add(key);
    var rim = new THREE.DirectionalLight(0x9db8ff, 0.5);
    rim.position.set(4, 2, -4);
    camera.add(rim);
    // small studio-style environment: gives the paint and glass real reflections (no extra files)
    try {
      var envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ color: 0x1c1f25, side: THREE.BackSide })));
      var panel = function(w, h, x, y, z, k){
        var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
        m.material.color.setRGB(k, k, k);
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        envScene.add(m);
      };
      panel(8, 8, 0, 9, 0, 1.4);
      panel(4, 6, -8, 3, 4, 1.1);
      panel(4, 6, 8, 3, -4, 0.9);
      panel(6, 2, 0, 0.5, -9, 0.7);
      var pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    } catch (e) { log('env failed ' + e.message); }

    var grid = new THREE.GridHelper(6, 8, 0x3a3f47, 0x2a2e35);
    grid.position.y = -0.9;
    scene.add(grid);

    // world frame used by the app: X = front, Y = right, Z = up
    var world = new THREE.Group();
    world.rotation.x = -Math.PI / 2;
    scene.add(world);
    var body = new THREE.Group();
    body.rotation.order = 'ZYX';
    world.add(body);
    var orient = new THREE.Group();
    orient.rotation.z = CFG.yaw * Math.PI / 180;
    body.add(orient);
    var fix = new THREE.Group();
    fix.rotation.x = Math.PI / 2;
    orient.add(fix);

    var tgt = { p: 0, r: 0, y: 0 }, cur = { p: 0, r: 0, y: 0 };
    window.setAngles = function(p, r, y){ tgt.p = p; tgt.r = r; tgt.y = y; };

    function frame(){
      requestAnimationFrame(frame);
      var nw = window.innerWidth || CFG.w, nh = window.innerHeight || CFG.h;
      if (nw !== W || nh !== H) {
        W = nw; H = nh;
        renderer.setSize(W, H);
        camera.aspect = W / H;
        camera.updateProjectionMatrix();
        dirty = true;
        log('resized to ' + W + 'x' + H);
      }
      var dy = tgt.y - cur.y; dy -= 360 * Math.round(dy / 360);
      var dp = tgt.p - cur.p, dr = tgt.r - cur.r;
      if (Math.abs(dp) > 0.05 || Math.abs(dr) > 0.05 || Math.abs(dy) > 0.05) {
        cur.p += dp * 0.2; cur.r += dr * 0.2; cur.y += dy * 0.2; dirty = true;
      }
      if (!dirty) return;
      dirty = false;
      var k = Math.PI / 180;
      body.rotation.set(-cur.r * k * CFG.rs, -cur.p * k * CFG.ps, -cur.y * k * CFG.ys);
      renderer.render(scene, camera);
      if (rc < 4) { rc++; log('render ' + rc + ' triangles=' + renderer.info.render.triangles + ' canvas=' + renderer.domElement.width + 'x' + renderer.domElement.height); }
    }
    var rc = 0;

    window.loadModel = function(b64){
      try {
        var bin = atob(b64), n = bin.length, buf = new Uint8Array(n);
        for (var i = 0; i < n; i++) buf[i] = bin.charCodeAt(i);
        new THREE.GLTFLoader().parse(buf.buffer, '', function(g){
          var m = g.scene;
          var box = new THREE.Box3().setFromObject(m);
          var size = new THREE.Vector3(), c = new THREE.Vector3();
          box.getSize(size); box.getCenter(c);
          var meshes = 0; m.traverse(function(o){ if (o.isMesh) meshes++; });
          log('parsed: meshes=' + meshes + ' size=' + size.x.toFixed(2) + ',' + size.y.toFixed(2) + ',' + size.z.toFixed(2) + ' center=' + c.x.toFixed(2) + ',' + c.y.toFixed(2) + ',' + c.z.toFixed(2));
          var s = 3 / Math.max(size.x, size.y, size.z);
          m.scale.setScalar(s);
          m.position.set(-c.x * s, -c.y * s, -c.z * s);
          fix.add(m);
          dirty = true;
          post('loaded');
        }, function(e){ post('error:' + ((e && e.message) || e)); });
      } catch (e) { post('error:' + e.message); }
    };

    window.forceRender = function(){ dirty = true; };
    window.addEventListener('resize', function(){ dirty = true; });
    document.addEventListener('visibilitychange', function(){ dirty = true; });

    post('ready');
    frame();
  } catch (e) { post('error:' + e.message); }
  </script></body></html>`;
}

export function CarModelView({ pitch, roll, yaw, size = 280, onTouching }: { pitch: number; roll: number; yaw: number; size?: number; onTouching?: (touching: boolean) => void }) {
  const height = Math.round(size * 0.8);
  const wv = useRef<WebView>(null);
  const sent = useRef(false);
  const [assets, setAssets] = useState<CarAssets | null>(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const source = useMemo(() => (assets ? { html: buildHtml(size, height, assets.three, assets.loader) } : null), [assets, size, height]);

  // read the model file (cached after the first time)
  useEffect(() => {
    let on = true;
    preloadCarModel()
    .then((d) => {
      if (on) setAssets(d);
    })
    .catch((e) => console.warn('car model read failed', e));
    return () => {
      on = false;
    };
  }, []);

  // page is ready + file is read -> hand the model to the page once
  useEffect(() => {
    if (ready && assets && !sent.current) {
      sent.current = true;
      wv.current?.injectJavaScript(`window.loadModel("${assets.model}");true;`);
    }
  }, [ready, assets]);

  // when the tab is shown again, make the page redraw (a hidden tab may not have painted)
  useFocusEffect(
    useCallback(() => {
      const js = 'window.forceRender&&window.forceRender();true;';
      wv.current?.injectJavaScript(js);
      const t = setTimeout(() => wv.current?.injectJavaScript(js), 200);
      return () => clearTimeout(t);
    }, [])
  );

  // send the latest angles; the page does the smoothing
  useEffect(() => {
    if (loaded) wv.current?.injectJavaScript(`window.setAngles(${num(pitch)},${num(roll)},${num(yaw)});true;`);
  }, [loaded, pitch, roll, yaw]);

  const onMessage = (e: { nativeEvent: { data: string } }) => {
    const m = e.nativeEvent.data;
    if (m === 'ready') setReady(true);
    else if (m === 'loaded') setLoaded(true);
    else if (m === 'touch:1') onTouching?.(true);
    else if (m === 'touch:0') onTouching?.(false);
    else if (m.startsWith('error')) console.warn('car view:', m); // the cube stays visible
  };

    return (
      <View style={{ width: size, height }}>
      {!loaded && <CarView pitch={pitch} roll={roll} yaw={yaw} size={size} />}
      {source && (
        <WebView
        ref={wv}
        source={source}
        originWhitelist={['*']}
        javaScriptEnabled
        onMessage={onMessage}
        onError={(e) => console.warn('car webview error', e.nativeEvent.description)}
        onHttpError={(e) => console.warn('car webview http error', e.nativeEvent.statusCode)}
        scrollEnabled={false}
        pointerEvents={TUNE ? 'auto' : 'none'}
        style={[styles.web, { opacity: loaded ? 1 : 0 }]}
        />
      )}
      </View>
    );
}

const styles = StyleSheet.create({
  web: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'transparent' },
});
