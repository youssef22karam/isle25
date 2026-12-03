// ============================================================================
// seakelp2 WGSL Shaders Adapted to isle19's Endless Archipelago & Heightfield
// ============================================================================

export function createSeakelpShaders( { LV = 0, SHADOW = 2048 } = {} ) {

	const W_NOISE = /* wgsl */`
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
fn h31(p: vec3f) -> f32 { var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn h33(p: vec3f) -> vec3f { var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn vn(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3f(1., 0., 0.)), u.x), mix(h31(i + vec3f(0., 1., 0.)), h31(i + vec3f(1., 1., 0.)), u.x), u.y),
             mix(mix(h31(i + vec3f(0., 0., 1.)), h31(i + vec3f(1., 0., 1.)), u.x), mix(h31(i + vec3f(0., 1., 1.)), h31(i + vec3f(1., 1., 1.)), u.x), u.y), u.z);
}
fn fbm(p: vec3f, n: i32) -> f32 {
  var a = .5; var s = 0.; var q = p;
  for (var i = 0; i < n; i++) { s += a * vn(q); q = q * 2.03 + vec3f(17.1, 31.7, 5.3); a *= .5; }
  return s / (1. - 2. * a);
}
fn wor(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); var d = 9.;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) {
    let o = vec3f(f32(x), f32(y), f32(z)); let r = o + h33(i + o) - f; d = min(d, dot(r, r));
  } } }
  return sqrt(d);
}
fn seaFloorBase(x: f32, z: f32) -> f32 {
  let u = sin(x * .0045 + cos(z * .0038) * 1.5) * .5 + cos(z * .0041 - sin(x * .0033) * 1.5) * .5;
  let v = sin(x * .013 - z * .011 + 1.7) * .5 + cos(x * .009 + z * .015 - .8) * .5;
  let w = sin(x * .029 + sin(z * .025)) * .5 + cos(z * .027 - cos(x * .021)) * .5;
  let tr = max(0., 1. - abs(sin(x * .0027 + z * .0021 + sin(x * .0045) * .8)) * 4.2);
  let trench = tr * tr * -68.;
  let pk = max(0., u * .6 + v * .4 - .15);
  let peak = pk * pk * 48.;
  let raw = -62. + u * 64. + v * 28. + w * 11. + trench + peak;
  if (raw <= -18.) { return raw; }
  return -6. - 12. * exp(-(raw + 18.) / 12.);
}
`;

	// ---------------------------------------------------------------- terrain density (compute, per streaming chunk, driven by engine heightfield H)
	const W_DENS = W_NOISE + /* wgsl */`
struct U { n: vec4u, o: vec4f, c: vec4u, misc: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> D: array<f32>;
@group(0) @binding(2) var<storage, read> P: array<vec4f>;
@group(0) @binding(3) var<storage, read> H: array<vec2f>;
fn smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
fn smin(a: f32, b: f32, k: f32) -> f32 { return -smax(-a, -b, k); }
fn seg2(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.); return length(pa - ba * h); }
fn seg3(p: vec3f, a: vec3f, b: vec3f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.); return length(pa - ba * h); }
fn dens(p: vec3f, baseY: f32, seaMask: f32, seaLevel: f32) -> f32 {
  let depth = max(seaLevel - baseY, 0.);
  let relief = ss(1.7, 9.5, depth) * seaMask;
  if (relief <= .001) {
    return baseY - p.y;
  }
  let pr = vec3f(p.x, p.y - baseY - 45.5, p.z);
  let w = vec3f(fbm(pr * .04 + 11., 3), fbm(pr * .04 + 47., 3), fbm(pr * .04 + 83., 3)) - .5;
  let q = p + w * vec3f(15., 6., 15.) * relief;
  let g0 = baseY + relief * (7. * (fbm(vec3f(q.xz * .011, 3.), 4) - .5) + 1.6 * (fbm(vec3f(q.xz * .07, 9.), 3) - .5));
  let tn = 3. * relief * (fbm(vec3f(q.xz * .09, 2.), 3) - .5);
  let maxRise = max(depth - 2.3, 0.) * relief;
  var dm = -1e3; var de = 1e3;
  var k = 0u;
  for (var i = 0u; i < u.c.x; i++) {
    let a = P[k]; let b = P[k + 1u]; k += 2u;
    let topY = baseY + min(b.y * relief, maxRise);
    let yr = clamp((p.y - g0) / max(topY - g0, 4.), 0., 1.3);
    var e = seg2(q.xz, a.xy, a.zw) - b.x;
    e -= (b.z * ss(.3, .92, yr) + 3. * (1. - yr) * (1. - yr) - b.w * ss(.0, .5, yr) * (1. - ss(.5, 1., yr))) * relief;
    dm = smax(dm, smin(-e, topY + tn - p.y, 3.), 2.5);
    de = min(de, e);
  }
  var clr = 0.;
  let kc = (u.c.x + u.c.y + u.c.z) * 2u;
  for (var i = 0u; i < u.c.w; i++) {
    let a = P[kc + i * 2u]; let b = P[kc + i * 2u + 1u];
    clr = max(clr, 1. - ss(0., b.y, seg2(q.xz, a.xy, a.zw) - b.x));
  }
  let n = fbm(vec3f(q.xz * .0125, 1.7), 4);
  let plat = ss(.50, .565, n) * (1. - clr);
  let th = g0 + plat * min((24. + 17. * fbm(vec3f(q.xz * .03, 5.), 2)) * relief, maxRise);
  var d = smax(g0 + 4.5 * relief * ss(10., 0., de) - p.y, mix(-1e3, dm, ss(.08, .35, relief)), 3. * relief + .2);
  d = smax(d, (th - p.y) * .7, 3. * relief + .2);
  k = u.c.x * 2u;
  if (relief > .35) {
    for (var i = 0u; i < u.c.y; i++) {
      let a = P[k]; let b = P[k + 1u]; k += 2u;
      let archY = min(a.y * relief, max(maxRise - b.y * 1.4, 0.));
      let archCenter = vec3f(a.x, baseY + archY, a.z);
      var r = p + w * 3. * relief - archCenter;
      let cs = cos(a.w); let sn = sin(a.w);
      r = vec3f(cs * r.x + sn * r.z, r.y / b.z, -sn * r.x + cs * r.z);
      d = smax(d, (b.y * relief - length(vec2f(length(r.xy) - b.x, r.z))), 1.5);
    }
  } else {
    k += u.c.y * 2u;
  }
  let hg = p.y - g0;
  let rk = mix(.25, 1., ss(.5, 5., hg)) * relief;
  d += rk * ((.5 - wor(pr * .17 + w * 2.)) * 3.4 + (.5 - wor(pr * .41 + 7.)) * 1.3 + (fbm(pr * .3, 3) - .5) * 2.2);
  d += rk * 2.2 * (abs(fract(pr.y * .21 + w.y * 2.2) - .5) - .25);
  if (relief > .25) {
    for (var i = 0u; i < u.c.z; i++) {
      let a = P[k]; let b = P[k + 1u]; k += 2u;
      let pa = vec3f(a.x, baseY + a.y * relief, a.z);
      let pb = vec3f(b.x, baseY + b.y * relief, b.z);
      d = smin(d, seg3(p + w * 2. * relief, pa, pb) - a.w * relief, 2.);
    }
  }
  // Guarantee all submerged seakelp terrain stays safely below ocean wave troughs
  d = smin(d, (seaLevel - 1.55) - p.y, 1.8 * relief + .1);
  return d;
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= u.n.xyz)) { return; }
  let wx = u.o.x + f32(id.x) * u.o.w;
  let wz = u.o.z + f32(id.z) * u.o.w;
  let hm = H[id.x + u.n.x * id.z];
  let baseY = hm.x;
  let seaMask = hm.y;
  let wy = baseY + u.o.y + f32(id.y) * u.o.w;
  var d = dens(vec3f(wx, wy, wz), baseY, seaMask, u.misc.x);
  if (id.y == u.n.y - 1u) { d = -1.; }
  if (id.y == 0u) { d = max(d, 1.); }
  D[id.x + u.n.x * (id.y + u.n.y * id.z)] = d;
}
`;

	const W_FS = /* wgsl */`
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0., 1.); }
`;

	// rock detail texture (tileable): rg = slope, b = height, a = mottling
	const W_DETAIL = W_NOISE + W_FS + /* wgsl */`
fn hp(p: vec2f, per: f32) -> f32 { return h31(vec3f(p - per * floor(p / per), per)); }
fn tn(p: vec2f, per: f32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(hp(i, per), hp(i + vec2f(1., 0.), per), u.x), mix(hp(i + vec2f(0., 1.), per), hp(i + vec2f(1., 1.), per), u.x), u.y);
}
fn tf(uv: vec2f, per: f32, n: i32) -> f32 { var a = .5; var s = 0.; var pr = per; for (var i = 0; i < n; i++) { s += a * tn(uv * pr + f32(i) * 7.3, pr); pr *= 2.; a *= .5; } return s / (1. - 2. * a); }
fn tw(p: vec2f, per: f32) -> vec3f {
  let i = floor(p); let f = fract(p); var d = vec2f(9.); var id = 0.;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) {
    let o = vec2f(f32(x), f32(y)); let c = i + o; let cw = c - per * floor(c / per);
    let hh = h33(vec3f(cw, per)); let r = o + hh.xy - f; let l = dot(r, r);
    if (l < d.x) { d.y = d.x; d.x = l; id = hh.z; } else if (l < d.y) { d.y = l; }
  } }
  return vec3f(sqrt(d), id);
}
fn H(uv: vec2f) -> f32 {
  let wq = uv + .11 * (vec2f(tf(uv, 3., 4), tf(uv + .5, 3., 4)) - .5);
  let f = tf(wq, 3., 8);
  let r1 = 1. - abs(tf(wq + 1.7, 5., 6) * 2. - 1.);
  let cr = min(abs(tf(wq + 4.1, 4., 5) * 2. - 1.) * 7., 1.);
  let cr2 = min(abs(tf(wq.yx + 2.3, 9., 4) * 2. - 1.) * 9., 1.);
  let pt = tw(wq * 29., 29.);
  let pit = (1. - ss(.0, .34, pt.x)) * step(.62, pt.z);
  return f * .50 + r1 * r1 * .24 + cr * cr2 * .26 - pit * .07;
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / 1024.; let e = 1. / 1024.;
  let h = H(uv);
  let gx = H(uv + vec2f(e, 0.)) - H(uv - vec2f(e, 0.)); let gy = H(uv + vec2f(0., e)) - H(uv - vec2f(0., e));
  let s = clamp(vec2f(gx, gy) * 1024. * .5 * .075, vec2f(-1.), vec2f(1.));
  return vec4f(-s * .5 + .5, h, tf(uv + 3.7, 3., 5));
}
`;

	const W_MIP = W_FS + /* wgsl */`
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@fragment fn fsMip(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  return textureSampleLevel(t, s, fc.xy * 2. / vec2f(textureDimensions(t)), 0.);
}
`;

	// ---------------------------------------------------------------- shared scene lighting & multi-depth clear underwater optics
	const S_G = /* wgsl */`
struct G { vp: mat4x4f, sm: mat4x4f, cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, sun: vec4f, res: vec4f, mis: vec4f, fogc: vec4f, fogp: vec4f };
const SUNC = vec3f(1.85, 1.72, 1.55);
const TAU = 6.2831853;
const LOW = ${ LV > 1 };
fn sat(x: f32) -> f32 { return clamp(x, 0., 1.); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
fn hs(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn fin(c: vec3f) -> vec4f { return vec4f(min(max(c, vec3f(0.)), vec3f(40.)), 1.); }
fn h21(p: vec2f) -> f32 { var q = fract(p * vec2f(.1031, .1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
fn vn2(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2f(1., 0.)), u.x), mix(h21(i + vec2f(0., 1.)), h21(i + vec2f(1., 1.)), u.x), u.y);
}
fn fbm2(p: vec2f) -> f32 {
  return .533 * vn2(p) + .267 * vn2(p * 2.03 + 17.1) + .133 * vn2(p * 4.11 + 31.7) + .067 * vn2(p * 8.2 + 5.3);
}
fn seaFloorBase(x: f32, z: f32) -> f32 {
  let u = sin(x * .0045 + cos(z * .0038) * 1.5) * .5 + cos(z * .0041 - sin(x * .0033) * 1.5) * .5;
  let v = sin(x * .013 - z * .011 + 1.7) * .5 + cos(x * .009 + z * .015 - .8) * .5;
  let w = sin(x * .029 + sin(z * .025)) * .5 + cos(z * .027 - cos(x * .021)) * .5;
  let tr = max(0., 1. - abs(sin(x * .0027 + z * .0021 + sin(x * .0045) * .8)) * 4.2);
  let trench = tr * tr * -68.;
  let pk = max(0., u * .6 + v * .4 - .15);
  let peak = pk * pk * 48.;
  let raw = -62. + u * 64. + v * 28. + w * 11. + trench + peak;
  if (raw <= -18.) { return raw; }
  return -6. - 12. * exp(-(raw + 18.) / 12.);
}
`;

	const S_B = S_G + /* wgsl */`
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var sR: sampler;
@group(0) @binding(2) var sC: sampler;
@group(0) @binding(3) var sS: sampler_comparison;
@group(0) @binding(4) var tSh: texture_depth_2d;
@group(0) @binding(5) var tD: texture_2d<f32>;
@group(0) @binding(6) var tH: texture_2d<f32>;
@group(1) @binding(0) var<uniform> chU: vec4f;

fn engineBaseY(wp: vec3f, vp: vec3f) -> f32 {
  if (all(abs(wp.xz) < vec2f(1016.))) {
    return textureSampleLevel(tH, sC, (wp.xz + 1024.) / 2048., 0.).r;
  }
  return seaFloorBase(vp.x, vp.z);
}

fn shUV(p: vec3f) -> vec3f { let s = g.sm * vec4f(p, 1.); return vec3f(s.x * .5 + .5, .5 - s.y * .5, s.z - .0007); }
fn shFade(s: vec3f) -> f32 {
  let m = max(max(abs(s.x - .5), abs(s.y - .5)) * 2., abs(s.z - .5) * 2.);
  return ss(1.0, 0.84, m);
}
fn shadow1(p: vec3f) -> f32 {
  let s = shUV(p); let f = shFade(s);
  if (f <= 0.) { return 1.; }
  return mix(1., textureSampleCompareLevel(tSh, sS, clamp(s.xy, vec2f(.002), vec2f(.998)), clamp(s.z, .001, .999)), f);
}
fn shadow4(p: vec3f) -> f32 {
  let s = shUV(p); let f = shFade(s);
  if (f <= 0.) { return 1.; }
  let e = 1.8 / ${ SHADOW }.;
  let uv = clamp(s.xy, vec2f(.003), vec2f(.997)); let sz = clamp(s.z, .001, .999);
  let raw = (textureSampleCompareLevel(tSh, sS, uv + vec2f(-e, -e), sz) + textureSampleCompareLevel(tSh, sS, uv + vec2f(e, -e), sz)
           + textureSampleCompareLevel(tSh, sS, uv + vec2f(-e, e), sz) + textureSampleCompareLevel(tSh, sS, uv + vec2f(e, e), sz)) * .25;
  return mix(1., raw, f);
}
fn shadow9(p: vec3f) -> f32 {
  if (LOW) { return shadow1(p); }
  let s = shUV(p); let f = shFade(s);
  if (f <= 0.) { return 1.; }
  let e = 2.1 / ${ SHADOW }.; var a = 0.;
  let uv = clamp(s.xy, vec2f(.004), vec2f(.996)); let sz = clamp(s.z, .001, .999);
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { a += textureSampleCompareLevel(tSh, sS, uv + vec2f(f32(x), f32(y)) * e, sz); } }
  return mix(1., a / 9., f);
}

// Crisp animated sunlight caustic net across whale flukes, corals, sponges, canyons & kelp
fn causticNet(e: vec2f, t: f32) -> f32 {
  let w = e + vec2f(sin(e.y * .85 + t * .9), cos(e.x * .75 - t * .8)) * .75;
  let a = 1. - abs(sin(w.x * 1.15 + t * .65));
  let b = 1. - abs(sin(w.y * 1.28 - t * .55 + sin(w.x * .52) * 1.2));
  return (a * a * a * a + b * b * b * b) * .62;
}
fn caus(vp: vec3f, d: f32) -> vec3f {
  let depth = max(g.mis.w - vp.y, 0.);
  let fade = ss(115., 12., d) * ss(95., 2., depth);
  if (fade <= .005) { return vec3f(.35); }
  let L = g.sun.xyz;
  let uv = (vp.xz - L.xz * (depth / max(L.y, .25))) * .60;
  let t = g.cam.w * .72;
  let r = causticNet(uv + vec2f(.035, .01), t);
  let gc = causticNet(uv, t);
  let b = causticNet(uv - vec2f(.035, .018), t);
  return vec3f(.33) + vec3f(r, gc, b) * fade * .68;
}
fn caus2(vp: vec3f, d: f32) -> f32 {
  let depth = max(g.mis.w - vp.y, 0.);
  let fade = ss(95., 10., d) * ss(85., 2., depth);
  if (fade <= .005) { return .35; }
  let L = g.sun.xyz;
  let uv = (vp.xz - L.xz * (depth / max(L.y, .25))) * .60;
  return .33 + causticNet(uv, g.cam.w * .72) * fade * .64;
}

fn depthTint(y: f32) -> vec3f {
  let shallow = ss(-35., -5., y);
  let deep = ss(-70., -165., y);
  return mix(mix(vec3f(.96, 1.06, 1.08), vec3f(1.08, 1.09, .98), shallow), vec3f(.86, 1.02, 1.22), deep);
}
fn zone(p: vec3f) -> f32 {
  let infZ = ss(.58, .73, fbm2(p.xz * .0055 + 3.1));
  let depthZ = ss(-85., -155., p.y) * .45;
  return sat(infZ + depthZ);
}
fn gmSample(p: vec3f) -> vec4f {
  let m0 = ss(.50, .65, fbm2(p.xz * .028 + 7.0));
  let m1 = ss(.30, .55, fbm2(p.xz * .15 + 1.3) + m0 * .25);
  let z = zone(p);
  let mag = sat(m0 * m1 + z * .38);
  let sand = ss(.42, .60, fbm2(p.xz * .04 + 3.0));
  return vec4f(mag, 0., z, sand);
}
fn sunE(y: f32, z: f32) -> vec3f {
  return SUNC * vec3f(.34, .58, .66) * depthTint(y) * g.mis.y * mix(vec3f(1.), vec3f(.95, .90, 1.15), z);
}
fn vol(wp: vec3f, vp: vec3f) -> vec4f {
  let by = engineBaseY(wp, vp);
  let h = wp.y - by;
  let open = sat(.56 + .44 * ss(-3., 22., h));
  let sky = sat(.65 + .35 * ss(-6., 32., h));
  return vec4f(open, sky, 0., 1.);
}
fn amb(p: vec3f, n: vec3f, sky: f32, z: f32) -> vec3f {
  let up = n.y * .5 + .5;
  let base = mix(vec3f(.13, .39, .53), vec3f(.22, .32, .56), z) * depthTint(p.y) * g.mis.y;
  return base * (.36 + .64 * sky) * (.28 + .72 * up * up) + vec3f(.009, .022, .032) * g.mis.y;
}
fn side(p: vec3f, n: vec3f, open: f32, z: f32) -> vec3f {
  return mix(vec3f(.08, .28, .42), vec3f(.22, .26, .49), z) * depthTint(p.y) * g.mis.y * open * (1. - abs(n.y)) * .48;
}
fn bgCol(rd: vec3f, z: f32) -> vec3f {
  let up = sat(rd.y * .5 + .5);
  let horizon = mix(vec3f(.026, .115, .175), vec3f(.042, .068, .165), z) * g.mis.y;
  let zenith = mix(vec3f(.065, .245, .340), vec3f(.095, .145, .30), z) * g.mis.y;
  let nadir = horizon * .48;
  return mix(nadir, mix(horizon, zenith, pow(up, 1.25)), ss(0., .45, up));
}
fn fog(c: vec3f, wp: vec3f, z: f32) -> vec3f {
  // Above water: nothing changes, the air stays clear
  if (g.res.y < .5) { return c * 1.45; }
  // Underwater murk: the same per-fragment distance mix as every engine material (murk*() in the engine's
  // wgsl/common.js), with the frame's own colour (g.fogc) and distances (g.fogp: start, end, surface level).
  // Clear to 20 m, all murk 15 m inside the kelp radius (SeakelpMath.KELP_RADIUS): the field's edge is unseen.
  let v = wp - g.cam.xyz; let d = length(v);
  let wet = select(1., clamp((g.fogp.z - g.cam.y) / max(v.y, 1e-4), 0., 1.), wp.y > g.fogp.z);
  let t = clamp((d * wet - g.fogp.x) / max(g.fogp.y - g.fogp.x, 1e-3), 0., 1.);
  return mix(c, g.fogc.rgb, t * (2. - t));
}
// what the murk lets through over a distance d: for the additive glints, which have no colour to mix (1 in the air)
fn murkT(d: f32) -> f32 {
  if (g.res.y < .5) { return 1.; }
  let t = clamp((d - g.fogp.x) / max(g.fogp.y - g.fogp.x, 1e-3), 0., 1.);
  return 1. - t * (2. - t);
}
fn qrot(q: vec4f, v: vec3f) -> vec3f { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;

	// ---------------------------------------------------------------- solid meshes (terrain, rocks, set pieces, sponges, coral)
	const W_SOLID = S_B + /* wgsl */`
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) b: vec4f, @location(4) c: vec4f };
struct VO {
  @builtin(position) cp: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) op: vec3f,
  @location(3) on: vec3f,
  @location(4) @interpolate(flat) m: vec4f,
  @location(5) @interpolate(flat) q: vec4f,
  @location(6) ao: f32,
  @location(7) vw: vec3f,
};
@vertex fn vs(i: VI) -> VO {
  var o: VO;
  var sc = i.a.w;
  let localRoot = i.a.xyz + vec3f(chU.x, 0., chU.y);
  if (i.c.x < 1.5 && i.c.z > 1.5 && g.res.x > 0.) { sc *= 1. - ss(i.c.z * .7, i.c.z, distance(localRoot, g.cam.xyz) / g.mis.z); }
  let disp = qrot(i.b, i.p * sc);
  let bobY = sin(g.cam.w * .3 + i.c.y * 40.) * i.c.w;
  let w = localRoot + disp + vec3f(0., bobY, 0.);
  let vw = i.a.xyz + vec3f(chU.z, 0., chU.w) + disp + vec3f(0., bobY, 0.);
  o.cp = g.vp * vec4f(w, 1.);
  o.wp = w;
  o.vw = vw;
  o.n = qrot(i.b, i.n.xyz);
  o.op = select(i.p * i.a.w + i.c.y * 37., vw, i.c.x < .5);
  o.on = i.n.xyz;
  o.m = i.c;
  o.q = i.b;
  o.ao = i.n.w;
  return o;
}
struct TP { h: f32, c: f32, n: vec3f };
fn tri(p: vec3f, n: vec3f, s: f32) -> TP {
  var w = pow(abs(n), vec3f(4.)); w /= (w.x + w.y + w.z);
  let x = textureSample(tD, sR, p.zy * s); let y = textureSample(tD, sR, p.xz * s); let z = textureSample(tD, sR, p.xy * s);
  var o: TP;
  o.h = x.b * w.x + y.b * w.y + z.b * w.z;
  o.c = x.a * w.x + y.a * w.y + z.a * w.z;
  let a = x.rg * 2. - 1.; let b = y.rg * 2. - 1.; let c = z.rg * 2. - 1.;
  o.n = vec3f(0., a.y, a.x) * w.x + vec3f(b.x, 0., b.y) * w.y + vec3f(c.x, c.y, 0.) * w.z;
  return o;
}
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let mat = i32(i.m.x + .5); let sd = i.m.y; let fl_ = select(-1., 1., ff);
  let on = normalize(i.on) * fl_; let n0 = normalize(i.n) * fl_;
  let dist = length(i.wp - g.cam.xyz);
  let ts = select(1., i.m.z, mat >= 2);
  let A = tri(i.op, on, .1 * ts); let B = tri(i.op, on, .43 * ts); let C = tri(i.op, on, 1.9 * ts); let F = tri(i.op, on, 6.7 * ts); let fk = ss(10., 1.5, dist) * f32(mat <= 1);
  let Wd = textureSample(tD, sR, vec2f(i.op.x * .06, (i.op.y + i.op.z) * .7));
  let big = textureSample(tD, sR, i.op.xz * .013 + i.op.y * .021).a;
  let big2 = textureSample(tD, sR, i.op.zx * .031 + i.op.y * .043 + .37).a;
  var sgro = 0.;
  let sk = textureSample(tD, sR, vec2f((i.op.x + i.op.z) * .33, i.op.y * .035));
  let sk2 = textureSample(tD, sR, vec2f((i.op.x - i.op.z) * 1.1, i.op.y * .11));
  let gm = gmSample(i.vw);
  let ca = caus(i.vw, dist);
  let hgt = A.h * .5 + B.h * .35 + C.h * .15;
  var bump = 1.7; var gloss = .1; var alb = vec3f(0.); var emi = vec3f(0.); var vao = clamp(abs(i.ao), .35, 1.); var flu = 0.;
  let flt = ss(.72, .93, n0.y);
  let localH = i.wp.y - engineBaseY(i.wp, i.vw);
  if (mat <= 1) {
    let st = localH * .55 + A.h * 1.6 + big * 5. + big2 * 3.;
    let bed = hs(floor(st)); let sf = fract(st);
    alb = mix(vec3f(.12, .16, .18), vec3f(.32, .34, .31), sat(A.c * 1.5 - .25));
    alb = mix(alb, mix(vec3f(.24, .22, .14), vec3f(.16, .26, .22), bed), ss(.42, .66, big) * .7);
    alb *= mix(.72, 1.15, bed) * (1. - .45 * ss(.12, .0, sf) * (1. - abs(on.y)));
    let enc = ss(.46, .6, big2 * .6 + B.c * .5) * ss(.3, .6, hgt);
    alb = mix(alb, mix(vec3f(.34, .07, .10), vec3f(.40, .25, .07), ss(.45, .6, A.c)) * (.5 + .8 * B.h), enc * .75);
    alb = mix(alb, vec3f(.46, .52, .50) * (.5 + .7 * C.h), ss(.60, .70, B.c * .6 + C.c * .5) * .5);
    let alg = ss(-.1, .6, n0.y) * ss(.3, .52, B.c * .55 + big * .5);
    alb = mix(alb, vec3f(.04, .17, .13), alg * .8);
    alb *= (.22 + 1.3 * hgt) * mix(1., .62 + .76 * F.h, fk);
    sgro = -ss(.14, .0, sf) * (1. - abs(on.y)) * 1.2;
    if (mat == 0) {
      // Cyan-teal rippled seabed sand & glowing magenta patches
      alb = mix(alb, vec3f(.15, .24, .25) * (.58 + .62 * B.h), flt * gm.a * .78);
      let mg = flt * sat(gm.r * 1.5 - .45 + (B.c - .5) * 1.6) * ss(.35, .6, A.h) * ss(14., 4., localH);
      alb = mix(alb, vec3f(.20, .02, .12) * (.4 + .9 * B.h), mg * .8);
      flu = mg * .35;
      alb = mix(alb, alb * vec3f(.85, .8, 1.4) + vec3f(.015, .0, .05), gm.b * .8);
    }
  } else if (mat == 2) {
    // whale fluke: smooth pale stone with dark streaks running along its length
    alb = mix(vec3f(.46, .54, .56), vec3f(.11, .16, .19), ss(.40, .62, sk.a * .6 + sk2.b * .5)) * (.78 + .3 * B.h);
    alb = mix(alb, vec3f(.62, .68, .67), ss(.62, .75, sk2.a) * .5);
    gloss = .9; bump = .3;
  } else if (mat == 3) {
    alb = mix(vec3f(.13, .085, .05), vec3f(.36, .25, .14), Wd.b) * (.6 + .5 * B.h);
    let pk = fract(atan2(i.op.z, 2. - i.op.y) * 7.);
    alb *= .35 + .65 * ss(0., .12, min(pk, 1. - pk));
    alb = mix(alb, vec3f(.08, .22, .16), ss(.5, .7, A.c) * .6);
    gloss = .2; bump = .7;
  } else if (mat == 4) {
    let hue = fract(sd * 7.31);
    alb = mix(vec3f(.60, .17, .08), vec3f(.64, .35, .10), fract(hue * 3.));
    if (hue > .75) { alb = vec3f(.44, .18, .42); }
    alb *= (.45 + .75 * B.h) * (.7 + .3 * C.h);
    vao = i.ao * i.ao; gloss = .2; bump = 1.4; flu = .55;
  } else {
    let hue = fract(sd * 5.73);
    alb = mix(vec3f(.80, .08, .10), vec3f(.90, .22, .40), fract(hue * 4.));
    if (hue > .7) { alb = vec3f(.88, .42, .10); }
    if (hue > .9) { alb = vec3f(.55, .22, .75); }
    alb *= (.4 + .8 * B.h) * (.5 + .9 * i.ao * i.ao);
    alb = mix(alb, vec3f(1., .75, .6), ss(.8, 1., i.ao) * .35);
    emi = alb * .015 * g.mis.y; flu = .75; gloss = .25; bump = 1.5;
  }
  let rip = select(0., flt * gm.a * cos((i.vw.x * .8 + i.vw.z * .35) * 5. + A.c * 9.) * .65, mat == 0);
  let N = normalize(qrot(i.q, normalize(on + (A.n * .85 + B.n * .65 + C.n * .45 * ss(60., 12., dist) + F.n * .5 * fk) * bump + vec3f(.8, sgro, .35) * vec3f(rip, 1., rip))));
  let L = g.sun.xyz; let V = normalize(g.cam.xyz - i.wp);
  let v1 = vol(i.wp + n0 * 1.5, i.vw + n0 * 1.5); let v2 = vol(i.wp + n0 * 4.5, i.vw + n0 * 4.5);
  let ao = (sat((v1.r - .35) * 2.2) * .55 + sat((v2.r - .35) * 1.8) * .45) * vao * ss(.12, .6, hgt);
  let z = gm.b;
  let E = sunE(i.vw.y, z) * shadow9(i.wp + n0 * .35);
  let ndl = sat(dot(N, L));
  let am = (amb(i.vw, N, v1.g, z) + side(i.vw, N, sat((v2.r - .35) * 1.8), z)) * ao;
  let dl = E * ndl * (.10 + mix(vec3f(.33), ca, ss(.1, .45, dot(n0, L))) * 2.5);
  var c = alb * (dl + am) + emi + alb * flu * dot(dl + am, vec3f(.1, .5, .5));
  let H = normalize(V + L);
  c += E * (.25 + ca) * pow(sat(dot(N, H)), mix(10., 70., gloss)) * gloss * ndl * 1.8;
  c += (amb(i.vw, reflect(-V, N), v1.g, z) + side(i.vw, reflect(-V, N), sat((v2.r - .35) * 1.8), z)) * ao * (.08 + gloss) * .6 * pow(1. - sat(dot(N, V)), 2.5);
  return fin(fog(c, i.wp, z));
}
`;

	// ---------------------------------------------------------------- leaves (kelp, grasses, ground cover, glints)
	const W_LEAF = S_B + /* wgsl */`
override ROWS: f32 = 7.;
override FAR: f32 = 150.;
struct LI { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
struct LO {
  @builtin(position) cp: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) col: vec3f,
  @location(4) @interpolate(flat) pr: vec4f,
  @location(5) @interpolate(flat) sd: vec2f,
  @location(6) @interpolate(flat) spc: vec3f,
  @location(7) vw: vec3f,
};
fn sway(p: vec2f, h: f32, t: f32) -> vec2f {
  let ph = dot(p, vec2f(.031, .017));
  let a = .024 * pow(max(h, 0.), 1.25);
  return a * (vec2f(sin(t * .5 + ph + h * .09), cos(t * .37 + ph * 1.3 + h * .07)) + .35 * vec2f(sin(t * 1.3 + ph * 3. + h * .3), cos(t * 1.1 + ph * 2. + h * .23)));
}
fn shape2(v: f32) -> f32 { return sin(3.14159 * sat(v)); }
fn pal(h: f32) -> vec3f {
  if (h < .3) { return vec3f(1., .62, .08); }
  if (h < .6) { return vec3f(.12, 1., .22); }
  if (h < .8) { return vec3f(.2, .85, 1.); }
  return vec3f(1., .3, .8);
}
@vertex fn vs(@builtin(vertex_index) vi: u32, i: LI) -> LO {
  var o: LO;
  let u = f32(vi & 1u) * 2. - 1.; let v = sin(f32(vi >> 1u) / (ROWS - 1.) * 1.5708);
  let ty = i32(i.c.x * 255. + .5); let s1 = i.c.y; let s2 = i.c.z;
  let t = g.cam.w;
  let len = i.a.w; let hA = i.b.w;
  let localAnchor = i.a.xyz + vec3f(chU.x, 0., chU.y);
  let virtXZ = i.a.xz + chU.zw;
  let cy = cos(i.b.x); let sy = sin(i.b.x); let ct = cos(i.b.y); let st = sin(i.b.y);
  let d = vec3f(st * cy, ct, st * sy); let pe = vec3f(ct * cy, -st, ct * sy); let sd = vec3f(-sy, 0., cy);
  var col = vec3f(0.); var pr = vec4f(0.); var spc = vec3f(0.); var shp = vec2f(.75, .7); var wav = 1.; var fls = 1.;
  let hsel = hs(s1 * 13.7 + s2 * 71.3);
  switch ty {
    case 0 { col = mix(vec3f(.11, .125, .022), vec3f(.04, .10, .04), s1); col = mix(col, vec3f(.25, .17, .025), step(.72, s2)); pr = vec4f(.24, .9, 0., 0.); spc = pal(hsel * .72); shp = vec2f(.5, .32); wav = 1.9; }
    case 1 { col = vec3f(.10, .11, .035); pr = vec4f(0., .2, 0., 0.); shp = vec2f(.05, .1); wav = .3; fls = .3; }
    case 2 { col = mix(vec3f(.05, .20, .16), vec3f(.12, .26, .22), s1); col = mix(col, vec3f(.30, .14, .24), step(.85, s2)); pr = vec4f(.05, 1.0, .25, 0.); spc = vec3f(.6, 1., .9); shp = vec2f(.45, .35); wav = 2.2; }
    case 3 { col = mix(vec3f(.02, .05, .065), vec3f(.05, .03, .08), s1); col = mix(col, vec3f(.09, .03, .09), step(.8, s2)); pr = vec4f(.2, .85, .55, .03); spc = mix(vec3f(.5, .35, 1.), vec3f(.2, 1., .7), step(.6, hsel)); shp = vec2f(.7, .6); wav = 2.4; }
    case 4 { col = mix(vec3f(.30, .15, .02), vec3f(.42, .25, .04), s1); pr = vec4f(.2, 1., .1, 0.); spc = vec3f(1., .85, .5); shp = vec2f(.5, .4); wav = 1.8; }
    case 5 { col = mix(vec3f(.85, .05, .40), vec3f(.60, .10, .80), step(.7, s1)); col = mix(col, vec3f(.95, .25, .55), step(.75, s2)); pr = vec4f(.22, .8, 0., .30); spc = vec3f(1., .35, .8); shp = vec2f(.6, .6); fls = 2.; }
    case 6 { col = mix(vec3f(.80, .16, .16), vec3f(.92, .36, .42), s1); pr = vec4f(.06, 1., 0., .10); spc = vec3f(1., .5, .5); shp = vec2f(.4, .3); wav = 2.; }
    default { col = mix(vec3f(.05, .40, .36), vec3f(.10, .52, .58), s1); pr = vec4f(.1, .9, .2, .04); spc = vec3f(.3, 1., .9); shp = vec2f(.6, .5); }
  }
  pr.x = step(hs(s1 * 91.7 + s2 * 37.1 + i.b.x), pr.x);
  let k = (i.c.w - .3) * 2.0 + sin(t * (.8 + s1) * fls + s2 * 40. + hA * .25) * .10 * fls;
  let wph = v * (3. + 5. * s2) + s1 * 30. + t * 1.1;
  let wv = sin(wph) * .12 * wav;
  let kq = k * 1.7; let ka = select(kq, .06, abs(kq) < .06);
  let sK = sin(ka * v); let cK = cos(ka * v);
  let c = localAnchor + len * (d * (sK / ka) + pe * ((1. - cK) / ka + wv * v));
  let sl = sK + wv + cos(wph) * .10 * wav * v * (3. + 5. * s2);
  let N = normalize(pe * cK - d * sl); let T0 = normalize(d * cK + pe * sl);
  let tw = (s1 - .5) * 2.4 * v + sin(t * .9 + s2 * 20.) * .25 * v;
  let S = sd * cos(tw) + N * sin(tw); let N2 = N * cos(tw) - sd * sin(tw);
  let shape = pow(max(sin(3.14159 * pow(v, shp.x)), 0.), shp.y);
  let shp_ = g.res.x == 0.;
  let cd = distance(localAnchor, g.cam.xyz); let far = FAR * g.mis.z;
  let nearK = select(1. - ss(26., 40., cd), 0., shp_);
  let farK = select((1. - ss(far * .8, far, cd)) * ss(.6, 2.2, distance(c, g.cam.xyz)) * ss(len * 1.1 + .5, len * 2.2 + 1.2, distance(localAnchor + d * (len * .5), g.cam.xyz)), 1., shp_);
  let ruf = sin(v * 10. + s2 * 30. + t * .6) * i.b.z * .36 * u * shape2(v) * nearK;
  var p = c + S * (u * farK * select(i.b.z * .5 * shape, select(max(i.b.z * .5, .09) * shape, 0., ty == 1), shp_));
  p += N2 * ruf;
  let sw = sway(virtXZ, hA + (p.y - localAnchor.y), t);
  p.x += sw.x; p.z += sw.y;
  // Keep swaying top crowns gently below sea surface
  p.y = min(p.y, g.mis.w - .18);
  o.cp = g.vp * vec4f(p, 1.);
  o.wp = p;
  o.vw = p + vec3f(chU.z - chU.x, 0., chU.w - chU.y);
  o.n = normalize(N2 + S * u * .55 - T0 * cos(v * 10. + s2 * 30. + t * .6) * u * .7 * nearK);
  o.uv = vec2f(u, v);
  o.col = col; o.pr = pr; o.sd = vec2f(s1, s2); o.spc = spc;
  return o;
}
