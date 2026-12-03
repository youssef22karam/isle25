// The water sheets' material — cheap on purpose. One family for the sea sheet and for the fresh-water sheets.
//
//   vertex    a sum of three sine waves lifts and lowers the sheet: at most SEA_WAVE_AMP (0.15 m) on the sea and
//             FRESH_WAVE_AMP (0.03 m) on lakes, rivers and marshes. Nothing else moves it.
//   fragment  ONE procedural normal wobble (crossed sin/cos ripples, their phase scrambled by a sin hash),
//             ONE Fresnel mix between the water's own deep colour and the sky's colour, and an alpha that the
//             same Fresnel term keeps between SHEET_ALPHA_MIN and SHEET_ALPHA_MAX (0.35 .. 0.55): the bed, the
//             kelp and the plants standing in the water stay visible through it.
//   below     the same sheet seen from under it (its back side) is a bright ceiling: the sky's colour,
//             brightened. The underwater murk (render/MeshShader.js) then fades it with distance like
//             everything else under water.
//
// A sheet is one draw in the scene's one transparent pass. It reads no render target, no depth and no normal
// map. Its only lookup is terrainInland(): the bodies' existing type weights (islands/InlandWater.js), which
// already ride in the terrain's height texture. They say whose water a fragment is, so the sea sheet leaves
// lakes, rivers and marshes to their own sheets (which lie at their own level) instead of lying under them,
// and the fresh sheets take their tint from them: greener for lake and river, browner for swamp and marsh.
import { Material } from '../engine/render/Material.js';
import { ShaderModule } from '../engine/gpu/Shader.js';
import { commonModule } from '../engine/render/wgsl/common.js';
import { Vector2 } from '../engine/math/index.js';
export const SEA_WAVE_AMP = 0.15; // m: the most the three sines can add up to on the sea
export const FRESH_WAVE_AMP = 0.03; // m: the same on a lake, a river or a marsh
export const FRESH_WAVE_STRETCH = 1.6; // fresh water's waves are that much longer (and slower) than the sea's
export const SHEET_ALPHA_MIN = 0.35; // looking straight down into the water
export const SHEET_ALPHA_MAX = 0.55; // at a glancing angle, and from below
// beyond these distances from the eye the sea sheet's mesh is too coarse to carry the waves: they flatten out
const SEA_WAVE_NEAR = 70, SEA_WAVE_FAR = 220;
// The three sines: direction (x, z), wavelength (m) and share of the amplitude. The shares add up to 1, so the
// sum never exceeds the amplitude it is scaled by. Each runs at the speed of a deep-water wave of its length.
const WAVES = [
	{ dx: 0.86, dz: 0.51, length: 31, share: 0.45 },
	{ dx: - 0.37, dz: 0.93, length: 17, share: 0.33 },
	{ dx: 0.64, dz: - 0.77, length: 9.5, share: 0.22 },
].map( ( w ) => {
	const n = Math.hypot( w.dx, w.dz ), k = 2 * Math.PI / w.length;
	return { kx: w.dx / n * k, kz: w.dz / n * k, omega: Math.sqrt( 9.81 * k ), share: w.share };
} );
// The height of the waves at a place and time (m): the CPU's copy of sheetWave() below, term for term, so the
// eye is judged under or over the very surface that is drawn (WaterSheets.update).
export function sheetWave( x, z, t, amp, stretch = 1 ) {
	const px = x / stretch, pz = z / stretch, w = t / Math.sqrt( stretch );
	let h = 0;
	for ( const k of WAVES ) h += k.share * Math.sin( px * k.kx + pz * k.kz + w * k.omega );
	return amp * h;
}
const f = ( x ) => x.toFixed( 6 );
const v3 = ( a ) => `vec3f( ${ a.map( ( x ) => x.toFixed( 4 ) ).join( ', ' ) } )`;
// What the water gives back of the light that falls on it, looking down into it (its "deep" colour):
// blue for the sea, greener for lake and river, browner for swamp and marsh.
export const SHEET_TINT = {
	sea: [ 0.006, 0.032, 0.055 ],
	lake: [ 0.010, 0.050, 0.036 ],
	river: [ 0.022, 0.052, 0.026 ],
	swamp: [ 0.046, 0.038, 0.016 ],
};
const sheetModule = new ShaderModule( {
	name: 'waterSheet',
	deps: [ commonModule ],
	code: /* wgsl */`
const SHEET_ALPHA_MIN: f32 = ${ f( SHEET_ALPHA_MIN ) };
const SHEET_ALPHA_MAX: f32 = ${ f( SHEET_ALPHA_MAX ) };
const SHEET_CEILING: f32 = 1.6; // how much brighter than the sky the sheet is from below
const SHEET_SEA: vec3f = ${ v3( SHEET_TINT.sea ) };
const SHEET_LAKE: vec3f = ${ v3( SHEET_TINT.lake ) };
const SHEET_RIVER: vec3f = ${ v3( SHEET_TINT.river ) };
const SHEET_SWAMP: vec3f = ${ v3( SHEET_TINT.swamp ) };
// The sheet's height (m) at a place and time: three sines whose shares add up to 1, scaled by amp.
// |sheetWave| <= amp. stretch lengthens (and slows) all three.
fn sheetWave( xz: vec2f, t: f32, amp: f32, stretch: f32 ) -> f32 {
	let p = xz / stretch;
	let w = t / sqrt( stretch );
	return amp * (
${ WAVES.map( ( k ) => `\t\t${ f( k.share ) } * sin( dot( p, vec2f( ${ f( k.kx ) }, ${ f( k.kz ) } ) ) + w * ${ f( k.omega ) } )` ).join( ' +\n' ) }
	);
}
// The one procedural normal wobble: two crossed trains of sin/cos ripples, their phases scrambled by a sin
// hash of the place so that no stripes show. Returns how far the normal leans in x and z, about -1 .. 1.
fn sheetWobble( p: vec2f, t: f32 ) -> vec2f {
	let h = sin( dot( p, vec2f( 0.131, 0.173 ) ) + 2.3 * sin( p.y * 0.091 - p.x * 0.067 ) ) * 1.7;
	let a = vec2f( dot( p, vec2f( 0.92, 0.39 ) ), dot( p, vec2f( -0.41, 0.91 ) ) );
	let s1 = sin( a.x * 1.9 + t * 1.3 + h );
	let c1 = cos( a.y * 1.6 - t * 1.1 + h * 0.7 );
	let s2 = sin( a.y * 4.3 + t * 2.1 - h * 1.3 + s1 );
	let c2 = cos( a.x * 3.7 - t * 1.8 + h * 0.5 + c1 );
	return vec2f( 0.6 * s1 + 0.4 * c2, 0.6 * c1 + 0.4 * s2 );
}
`,
} );
// Vertex: the three sines, and nothing else. mat.worldShift is the floating origin, so the waves are a function
// of the true place and do not jump when the origin moves.
const VERTEX = /* wgsl */`
	let wxz = ( v.model * vec4f( v.position, 1.0 ) ).xz;
	let reach = 1.0 - smoothstep( mat.waveNear, mat.waveFar, length( wxz - frame.cameraPos.xz ) );
	v.worldOffset = vec3f( 0.0, sheetWave( wxz + mat.worldShift, frame.time, mat.waveAmp * reach, mat.waveStretch ), 0.0 );
`;
// Fragment: whose water it is, one wobble, one Fresnel mix, alpha 0.35 .. 0.55 — and the ceiling from below.
const OUTPUT = /* wgsl */`
	// whose water is this? the bodies' existing type weights: lake, river, swamp, and their sum (0 .. 1)
	let inl = terrainInland( in.P.xz );
#if SHEET_FRESH
	if ( inl.w <= 0.5 ) { discard; } // no lake, river or marsh here: this water is the sea sheet's
#else
	if ( inl.w > 0.5 ) { discard; } // a lake, river or marsh: its own sheet, at its own level, draws this water
#endif
	let toEye = frame.cameraPos - in.P;
	let dist = length( toEye );
	let V = toEye / max( dist, 1e-4 );
	// the one normal wobble, calmer far away where its ripples are finer than a pixel
	let wob = sheetWobble( in.P.xz + mat.worldShift, frame.time ) * ( mat.wobble * mix( 1.0, 0.12, smoothstep( 12.0, 160.0, dist ) ) );
	let N = normalize( vec3f( wob.x, 1.0, wob.y ) );
	// the one Fresnel term: the water's own colour looking down into it, the sky's at a glance
	let fres = 0.02 + 0.98 * pow5( 1.0 - sat( abs( dot( N, V ) ) ) );
	let sky = frame.horizonColor;
	// the light that falls on the water: sun and sky, as a white card lying on it would show them
	let light = frame.sunColor * ( max( frame.sunDir.y, 0.0 ) * INV_PI ) + frame.skyIrradiance;
#if SHEET_FRESH
	// tinted by the body's own weights: greener for lake and river, browner for swamp and marsh
	let fresh = ( inl.x * SHEET_LAKE + inl.y * SHEET_RIVER + inl.z * SHEET_SWAMP ) / max( inl.x + inl.y + inl.z, 1e-3 );
	let deep = mix( SHEET_SEA, fresh, smoothstep( 0.5, 0.85, inl.w ) );
#else
	let deep = SHEET_SEA;
#endif
	var col = mix( deep * light, sky, fres );
	var alpha = mix( SHEET_ALPHA_MIN, SHEET_ALPHA_MAX, fres );
	if ( frame.cameraPos.y < in.P.y ) {
		// seen from below, the same sheet's back side: a bright ceiling — the sky's colour, brightened
		col = sky * ( SHEET_CEILING * ( 1.0 + 0.5 * ( wob.x + wob.y ) ) );
		alpha = SHEET_ALPHA_MAX;
	}
	r.color = vec4f( col, alpha );
`;
// terrainGPU: the terrain's GPU side (world/TerrainGPU.js) — its module carries terrainInland().
// fresh: false for the sea sheet, true for the lakes', rivers' and marshes' sheets.
export function createSheetMaterial( { terrainGPU, fresh = false } ) {
	return new Material( {
		name: fresh ? 'freshSheet' : 'seaSheet',
		modules: [ terrainGPU.module, sheetModule ],
		lit: false,
		transparent: true, // plain alpha blending, no depth write: one draw in the transparent pass
		side: 'double', // the back side is the ceiling seen from under water
		velocityWeight: 0, // clear water: motion vectors keep what is seen through it
		defines: { SHEET_FRESH: fresh ? 1 : 0 },
		uniforms: {
			waveAmp: [ 'f32', fresh ? FRESH_WAVE_AMP : SEA_WAVE_AMP ],
			waveStretch: [ 'f32', fresh ? FRESH_WAVE_STRETCH : 1 ],
			// fresh sheets are world-fixed and evenly meshed: their waves never need flattening
			waveNear: [ 'f32', fresh ? 1e8 : SEA_WAVE_NEAR ],
			waveFar: [ 'f32', fresh ? 2e8 : SEA_WAVE_FAR ],
			wobble: [ 'f32', fresh ? 0.045 : 0.11 ], // how far the normal leans: calmer on fresh water
			worldShift: [ 'vec2f', new Vector2() ],
		},
		vertex: VERTEX,
		output: OUTPUT,
	} );
}
