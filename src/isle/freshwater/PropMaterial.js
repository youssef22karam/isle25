// How the furniture of the bed is drawn (BedProps.js): stone, wood and shell in one material, the tufts that
// sway in another. Both are lit by the scene's own lighting, so they take the caustics, the colour of their own
// water and the sun's shadows exactly as the bed beside them does.
//
// Stone is the kelp forest's rock (kelp3: procedural.ts `rockTexture`, floor.tsx `Rocks`). There the look was
// baked into a texture and laid on from three sides; here the same recipe is worked out where it is seen, in the
// stone's own space, so it needs no texture, has no seam and stays on the stone:
//
//   body     slow noise at two scales, between the stone's dark and its own colour: each stone its own rock
//            (grey, tan, the odd pale quartzite, the odd ironstone);
//   ridges   ridged noise, raised; cracks, thin and dark, cut in; grain and pale specks seen only close to;
//   relief   the same heights tip the light (a bump from the height's screen-space slope), which is what makes a
//            sculpted stone read as stone rather than as a smooth shape;
//   crust    what grows on whatever faces up, in patches, of two kinds mixed by slower noise - in the forest pink
//            coralline and green weed; here the algae, moss and silt of the water the stone lies in (its film).
//
// Each prop is sixteen floats (WeedGeometry.RECORD):
//   aRoot   x y z + size
//   aShape  turn | how tall for its size | its own number | how long for its size
//   aFlow   tip about x, tip about z | how wide for its size | where the bed meets it, in its own height
//   aTint   the film of its water (rgb) and how much of it
// and each tuft:
//   aRoot   x y z + size
//   aShape  turn | how tall for its spread | its own number | metres of water over it
//   aFlow   the current past it (x, z) | how easily it bends | (free)
//   aTint   its colour and how much of the swell its water has
import { Material } from '../engine/webgpu.js';
const PROP_VERTEX = /* wgsl */`
	let root = v.aRoot.xyz;
	let away = distance( root.xz, frame.cameraPos.xz );
	let sc = v.aRoot.w * ( 1.0 - smoothstep( weed.fadeNear, weed.fadeFar, away ) );
	// drawn out and squashed to its own proportions, tipped the way it lies, then turned
	let form = vec3f( v.aFlow.z, v.aShape.y, v.aShape.w );
	let p0 = v.position * form;
	let n0 = normalize( v.normal / form );
	let cx = cos( v.aFlow.x );
	let sx = sin( v.aFlow.x );
	let p1 = vec3f( p0.x, p0.y * cx - p0.z * sx, p0.y * sx + p0.z * cx );
	let n1 = vec3f( n0.x, n0.y * cx - n0.z * sx, n0.y * sx + n0.z * cx );
	let cz = cos( v.aFlow.y );
	let sz = sin( v.aFlow.y );
	let p2 = vec3f( p1.x * cz - p1.y * sz, p1.x * sz + p1.y * cz, p1.z ) * sc;
	let n2 = vec3f( n1.x * cz - n1.y * sz, n1.x * sz + n1.y * cz, n1.z );
	let cy = cos( v.aShape.x );
	let sy = sin( v.aShape.x );
	v.useWorld = true;
	v.worldPos = root + vec3f( p2.x * cy + p2.z * sy, p2.y, p2.z * cy - p2.x * sy );
	v.worldNormal = vec3f( n2.x * cy + n2.z * sy, n2.y, n2.z * cy - n2.x * sy );
	// its own space, in its own proportions: what is drawn on it is not stretched with it
	o.vLocal = p0;
	o.vSeed = v.aShape.z;
	o.vFilm = v.aTint;
	o.vOcc = v.ao;
	o.vSize = v.aRoot.w;
	// where the crust grows, and which kind, change over tens of centimetres: worked out at the points
	let cp = p0 * v.aRoot.w + vec3f( v.aShape.z * 61.0, v.aShape.z * 23.0, v.aShape.z * 47.0 );
	o.vCrust = vec3f( smoothstep( -0.15, 0.25, perlin3( cp * 1.7 ) ), smoothstep( -0.2, 0.2, perlin3( cp * 0.6 + vec3f( 9.0 ) ) ), v.aFlow.w );
`;
const PROP_SURFACE = /* wgsl */`
	let lp = in.vs.vLocal;
	let seed = in.vs.vSeed;
	let film = in.vs.vFilm;                      // what settles and grows on it in this water, and how much
	let size = in.vs.vSize;
	let kind = draw.params.y;                    // 0 stone, 1 wood, 2 shell
	let pm = lp * size;                          // metres, in its own space
	let so = vec3f( seed * 37.0, seed * 91.0, seed * 53.0 );
	let close = 1.0 - smoothstep( 5.0, 14.0, distance( in.P, frame.cameraPos ) );
	var albedo = vec3f( 0.0 );
	var rough = 0.86;
	var relief = 0.0;
	var grows = 1.0;
	if ( kind < 0.5 ) {
		// ---- stone
		let q = lp * 2.4 + so;
		let body = perlin3( q ) * 0.5 + perlin3( q * 2.3 + vec3f( 5.0 ) ) * 0.25 + 0.5;
		let ridge = 1.0 - abs( perlin3( q * 1.7 + vec3f( 7.0 ) ) );
		let ridged = ridge * ridge;
		// cracks: thin lines where a slow noise passes through nothing
		let crack = 1.0 - smoothstep( 0.0, 0.035, abs( perlin3( q * 1.3 + vec3f( 13.0 ) ) ) );
		// each stone its own rock
		let pick = fract( seed * 7.31 );
		var base = mix( vec3f( 0.36, 0.345, 0.31 ), vec3f( 0.46, 0.4, 0.31 ), smoothstep( 0.25, 0.6, pick ) );
		base = mix( base, vec3f( 0.58, 0.56, 0.52 ), step( 0.87, pick ) );
		base = mix( base, vec3f( 0.31, 0.19, 0.13 ), step( pick, 0.09 ) );
		albedo = mix( base * vec3f( 0.42, 0.44, 0.48 ), base, sat( body * 0.8 + ridged * 0.4 - 0.1 ) );
		// bands of another colour through some of them, as stone is laid down
		let band = sin( dot( lp, normalize( so + vec3f( 0.3, 1.0, 0.2 ) ) ) * 17.0 + perlin3( q * 0.8 ) * 2.5 );
		albedo *= 1.0 + band * 0.09 * step( 0.55, fract( seed * 3.17 ) );
		let grain = perlin3( pm * 31.0 + so );
		albedo *= 1.0 + grain * 0.14 * close;
		let speck = step( 0.965, hash31( floor( pm * 140.0 ) + so ) ) * close;
		albedo = mix( albedo, vec3f( 0.8, 0.78, 0.72 ), speck * 0.6 );
		albedo *= 1.0 - crack * 0.6;
		relief = ( ridged * 0.55 + body * 0.35 - crack * 0.5 ) * 0.02 * clamp( size, 0.1, 1.4 ) + grain * 0.0012 * close;
	} else if ( kind < 1.5 ) {
		// ---- waterlogged wood: bark in long furrows that wander and fork, plates between them; pale smooth
		// wood where the bark has sloughed away, grained along its length
		let fq = vec3f( lp.x * 5.0, lp.y * 5.0, lp.z * 0.55 ) + so;
		let furrow = smoothstep( 0.55, 0.95, 1.0 - abs( perlin3( fq ) ) );
		let plates = perlin3( fq * vec3f( 2.1, 2.1, 3.0 ) + vec3f( 3.0 ) ) * 0.5 + 0.5;
		let bare = smoothstep( 0.1, 0.35, perlin3( vec3f( lp.x * 0.9, lp.y * 0.9, lp.z * 0.22 ) + so * 0.7 ) );
		let bark = mix( vec3f( 0.1, 0.07, 0.045 ), vec3f( 0.03, 0.022, 0.016 ), furrow ) * ( 0.7 + 0.6 * plates );
		let streak = sin( ( lp.x * 3.0 + lp.y * 2.0 ) * 9.0 + perlin3( fq * 0.7 ) * 4.0 ) * 0.5 + 0.5;
		let wood = mix( vec3f( 0.21, 0.155, 0.095 ), vec3f( 0.12, 0.09, 0.06 ), streak );
		albedo = mix( bark, wood, bare * 0.85 );
		relief = ( plates * 0.004 - furrow * 0.014 ) * ( 1.0 - bare * 0.8 ) * min( size * 4.0, 1.0 ) + streak * 0.001 * bare;
		rough = mix( 0.92, 0.7, bare );
		grows = 0.85;
	} else {
		// ---- a mussel: horn-brown, ringed with the lines it grew by, worn through to pale shell at its beak
		let d = length( vec2f( lp.x * 1.3, lp.z + 1.4 ) );
		let rings = sin( d * 30.0 + perlin3( lp * 3.0 + so ) * 1.5 ) * 0.5 + 0.5;
		albedo = mix( vec3f( 0.06, 0.047, 0.026 ), vec3f( 0.17, 0.13, 0.06 ), rings * 0.6 + 0.4 * fract( seed * 5.3 ) );
		albedo = mix( albedo, vec3f( 0.5, 0.48, 0.42 ), ( 1.0 - smoothstep( 0.25, 0.8, d ) ) * 0.8 );
		relief = rings * 0.0012;
		rough = 0.5;
		grows = 0.45;
	}
	// what grows and settles on whatever faces up, in patches, of two kinds
	let top = smoothstep( 0.2, 0.75, in.N.y );
	let crust = in.vs.vCrust;
	let growth = mix( film.rgb, film.rgb * vec3f( 0.6, 1.12, 0.48 ) + vec3f( 0.0, 0.012, 0.0 ), crust.y );
	let fuzz = 0.75 + 0.6 * luminance( albedo );
	let grown = sat( top * mix( 0.22, 1.0, crust.x ) * film.a * grows );
	albedo = mix( albedo * 0.9, growth * fuzz * 1.6, grown );
	// and a dark line of it round the foot, just above where the bed meets it
	let foot = 1.0 - smoothstep( 0.0, 0.14, lp.y - crust.z + ( in.vs.vOcc - 0.5 ) * 0.1 );
	albedo = mix( albedo, film.rgb * 0.6, foot * film.a * 0.6 );
	s.albedo = albedo;
	s.roughness = mix( rough, 0.95, grown * 0.6 );
	s.normal = perturbNormalByHeight( in.P, in.N, dpdx( relief ), dpdy( relief ), 1.0 - grown * 0.5 );
	s.ao = in.vs.vOcc;
`;
// Tufts (kelp3's `grower`): each point carried aside by the water at its root, by the square of how far up its
// blade it is, a flutter running up the blade; bent over rather than stretched - the further a point is carried
// aside the lower it comes, keeping the blade its length.
const TUFT_VERTEX = /* wgsl */`
	let root = v.aRoot.xyz;
	let away = distance( root.xz, frame.cameraPos.xz );
	// small things: let go a little sooner than the stones they grow among
	let sc = v.aRoot.w * ( 1.0 - smoothstep( weed.fadeNear * 0.62, weed.fadeNear * 0.8, away ) );
	let cy = cos( v.aShape.x );
	let sy = sin( v.aShape.x );
	let lp = v.position * vec3f( 1.0, v.aShape.y, 1.0 );
	let rest = vec3f( lp.x * cy + lp.z * sy, lp.y, lp.z * cy - lp.x * sy ) * sc;
	let rn = vec3f( v.normal.x * cy + v.normal.z * sy, v.normal.y, v.normal.z * cy - v.normal.x * sy );
	let high = v.ao;
	let own = v.aShape.z * 6.2832;
	let run = length( v.aFlow.xy );
	let wv = weedWave( root.xz, v.aTint.a, own );
	// where the water has carried things here: the swell, an eddy, and the steady lean of the current
	let sway = weed.swellDir * ( - wv.s * wv.amp * weedDeep( v.aShape.w ) ) + weedEddy( root.xz, 0.0, own, run ) * 0.05 + v.aFlow.xy * 2.2;
	let flutter = sin( frame.time * ( 1.7 + 2.0 * run ) + own * 7.0 + lp.y * 9.0 ) * 0.15;
	let hgt = max( rest.y, 0.0 );
	// (never carried further aside than it is tall: a hard current lays a blade flat, it does not draw it out)
	let want = sway * ( high * high * v.aFlow.z * sc * ( 1.0 + flutter ) );
	let off = want * min( 1.0, 0.95 * hgt / max( length( want ), 1e-4 ) );
	let drop = hgt - sqrt( max( hgt * hgt - dot( off, off ), hgt * hgt * 0.08 ) );
	v.useWorld = true;
	v.worldPos = root + rest + vec3f( off.x, - drop, off.y );
	v.worldNormal = normalize( rn + vec3f( off.x, 0.0, off.y ) * ( 0.7 / max( hgt, 0.04 ) ) );
	o.vHigh = high;
	o.vTone = v.aTint.rgb;
	o.vSeed = v.aShape.z;
`;
const TUFT_SURFACE = /* wgsl */`
	let high = in.vs.vHigh;
	// dark at the root, paler toward the tip; each tuft a little its own shade
	let albedo = in.vs.vTone * mix( 0.5, 1.25, smoothstep( 0.0, 0.85, high ) ) * ( 0.88 + 0.24 * fract( in.vs.vSeed * 13.7 ) );
	s.albedo = albedo;
	s.roughness = 0.7;
	// light through a blade comes out warmer
	s.translucency = albedo * vec3f( 1.1, 1.05, 0.6 ) * 0.25;
	s.ao = mix( 0.45, 1.0, smoothstep( 0.0, 0.5, high ) );
`;
// module: the weeds' shader module (WeedMotion.js: the water's motion, and the fade with distance).
// instance: the four attributes every instance carries.
export function createPropMaterials( module, instance ) {
	const props = new Material( {
		name: 'FreshwaterBedProps',
		color: [ 0.2, 0.2, 0.17 ],
		roughness: 0.86,
		modules: [ module ],
		attributes: { ao: 'f32', ...instance },
		varyings: { vLocal: 'vec3f', vSeed: 'f32', vFilm: 'vec4f', vOcc: 'f32', vSize: 'f32', vCrust: 'vec3f' },
		vertex: PROP_VERTEX,
		surface: PROP_SURFACE,
	} );
	const tufts = new Material( {
		name: 'FreshwaterBedTufts',
		side: 'double',
		color: [ 0.1, 0.14, 0.05 ],
		roughness: 0.7,
		modules: [ module ],
		attributes: { ao: 'f32', ...instance },
		varyings: { vHigh: 'f32', vTone: 'vec3f', vSeed: 'f32' },
		vertex: TUFT_VERTEX,
		surface: TUFT_SURFACE,
	} );
	return { props, tufts };
}
