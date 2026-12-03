// How fresh water moves what grows in it: the kelp forest's own water (kelp3: water.ts `flow` and `swayAt`,
// chains.ts), worked out in the vertex stage so that it serves every plant the island grows, however many.
//
// The water does three things at once, the same three the forest's did:
//
//   the swell     a wave a few metres long travelling across the bed. Every bit of water swings to and fro along
//                 the way it travels, a little less the deeper it lies. It is ONE wave for the whole water: plants
//                 a metre apart are almost in step and the sway is seen to pass through a stand, where before each
//                 plant waved to a clock of its own.
//   the current   steady, always the same way: it leans everything over to one side. A river is mostly this.
//   eddies        small and slow, different from place to place, quicker where the water runs.
//
// How a stem answers the swell is what the forest's chains did, solved rather than stepped. A point s metres up
// a buoyant stem is dragged along with the water and drawn back upright by its floats, the sooner the nearer it
// is to the root: x' = u - x / T, with T = s / rise (rise: how fast a slack stem straightens, m/s). Under a swell
// of reach A and rate w that settles to
//
//       x( s ) = A q ( cos p - q sin p ) / ( 1 + q^2 ),      q = w s / rise,    p the swell's phase
//
// which says everything the eye expects of kelp: low on the stem ( q small ) it leans WITH the water's speed and
// only a little; high on it ( q large ) it simply goes where the water goes, a quarter of a swing behind; and the
// bend between the two travels up the stem as the swell passes. The stem's slope is that formula's derivative,
// and the water still streaming past each point - what a blade trails in - is what is left of the swell's speed
// once the stem's own is taken from it: all of it at the root, almost none at the tip.
//
// In a current a long leaf also ripples like a flag: waves run down it across the stream, faster and larger the
// harder the water runs. Reeds stand in the air and are moved by gusts crossing the reed bed instead.
import { Vector2 } from '../engine/index.js';
import { UniformBlock } from '../engine/webgpu.js';
// The swell of inland water (the forest's was half a metre every nine seconds, drawn out to seven metres long).
export const SWELL = {
	period: 8.5, // seconds from one surge to the next
	length: 7.5, // metres from crest to crest as it crosses the bed
	reach: 0.32, // metres the water swings each way at the surface
	rise: 0.38, // metres a second a slack stem straightens at
	fall: 0.09, // how fast the swing dies away with depth, per metre
};
// How much of that swell each water has (lake, river, wetland): a river's water runs rather than swings, and a
// marsh is too choked and too shallow to carry one.
export const SWELL_SHARE = [ 1, 0.3, 0.34 ];
export const WEED_WGSL = /* wgsl */`
struct WeedSpine { p: vec3f, t: vec3f };
// The swell where something is rooted: the cosine and sine of its phase there and how far it carries the water.
struct WeedWave { c: f32, s: f32, amp: f32 };
// at: where it is rooted. share: how much of the swell its water has. own: its own number, which puts it a
// little out of step with its neighbours (never far: it is the same water). Places are the window's own; adding
// its origin makes them the world's, so nothing twitches when the window is moved under the swimmer.
fn weedWave( at: vec2f, share: f32, own: f32 ) -> WeedWave {
	let ph = dot( at + weed.origin, weed.swellDir ) * weed.swellK - weed.swellPhase + ( fract( own * 0.1592 ) - 0.5 ) * 1.3;
	return WeedWave( cos( ph ), sin( ph ), weed.swellAmp * share );
}
// what is left of the swell this far below the surface
fn weedDeep( below: f32 ) -> f32 { return exp( - weed.swellFall * max( below, 0.0 ) ); }
// How far the swell has carried a point s metres up a stem, along the way the swell travels (metres).
fn weedCarried( wv: WeedWave, s: f32, below: f32 ) -> f32 {
	let q = s * weed.swellRate;
	return wv.amp * weedDeep( below ) * q * ( wv.c - q * wv.s ) / ( 1.0 + q * q );
}
// The slope that gives the stem there: the derivative of weedCarried up the stem.
fn weedSlope( wv: WeedWave, s: f32, below: f32 ) -> f32 {
	let q = s * weed.swellRate;
	let q2 = 1.0 + q * q;
	return wv.amp * weedDeep( below ) * weed.swellRate * ( wv.c * ( 1.0 - q * q ) - 2.0 * q * wv.s ) / ( q2 * q2 );
}
// How fast the water still goes past that point (m/s): the swell's speed less the stem's own. A blade is never
// quite at rest in it, so a quarter of the swell is kept for the blades of the tip, a little behind.
fn weedPast( wv: WeedWave, s: f32, below: f32 ) -> f32 {
	let q = s * weed.swellRate;
	return wv.amp * weed.swellOmega * weedDeep( below ) * ( ( wv.c - q * wv.s ) / ( 1.0 + q * q ) * 0.75 + ( wv.c * 0.62 - wv.s * 0.78 ) * 0.25 );
}
// Eddies at a place h metres above the bed: unit strength, slow, quicker where the water runs (run).
fn weedEddy( at: vec2f, h: f32, own: f32, run: f32 ) -> vec2f {
	let t = frame.time * ( 0.8 + run * 1.5 ) + own * 3.0;
	let w = at + weed.origin;
	return vec2f( sin( 0.61 * w.y + 0.9 * h + t * 0.73 ) * cos( 0.37 * w.x - t * 0.41 ), cos( 0.53 * w.x + 0.7 * h - t * 0.66 ) * sin( 0.41 * w.y + t * 0.38 ) );
}
// How a stem leans s metres up it, as a slope: its direction there is ( tilt.x, 1, tilt.y ) made unit.
// below: metres of water over that point. at: where the plant is rooted. flow: the current past it. lean: its own bent.
fn weedTilt( s: f32, L: f32, below: f32, at: vec2f, flow: vec2f, lean: vec2f, own: f32, wv: WeedWave ) -> vec2f {
	let t = s / L;
	let run = length( flow );
	// the steady pull of the current takes hold a little way up; the plant's own bent grows toward its tip
	var tilt = lean * ( 0.3 + 0.7 * t ) + flow * ( ( 1.0 - exp( - s * 1.4 ) ) * 2.4 );
	// the swell passing over
	tilt += weed.swellDir * weedSlope( wv, s, below );
	// eddies
	tilt += weedEddy( at, s, own, run ) * ( ( 0.05 + 0.1 * run + weed.surge ) * smoothstep( 0.0, 0.3, t ) );
	// in a current a long stem ripples like a flag: waves run down it, across the stream
	tilt += vec2f( - flow.y, flow.x ) * ( sin( t * 7.8 - frame.time * ( 1.0 + 4.5 * run ) + own ) * 0.42 * t * smoothstep( 0.1, 0.5, run ) );
	// the slow heave of the whole water
	return tilt + weed.swell * t;
}
// Where the stem has got to s metres along it, and the way it points there. cap: the surface, above the root.
fn weedSpine( s: f32, L: f32, cap: f32, at: vec2f, flow: vec2f, lean: vec2f, own: f32, stiff: f32, wv: WeedWave ) -> WeedSpine {
	var p = vec3f( 0.0 );
	var d = vec3f( 0.0, 1.0, 0.0 );
	let ds = s / 6.0;
	let down = normalize( flow + lean * 0.5 + vec2f( 0.0003, 0.0001 ) );
	for ( var i = 0; i < 6; i++ ) {
		let tilt = weedTilt( ( f32( i ) + 0.5 ) * ds, L, cap - p.y, at, flow, lean, own, wv ) * stiff;
		d = normalize( vec3f( tilt.x, 1.0, tilt.y ) );
		// the canopy: what would rise through the surface lies along it instead, trailing down the current
		let room = cap - 0.02 - p.y;
		let rise = d.y * ds;
		if ( rise > room ) {
			let k = clamp( room / max( rise, 1e-5 ), 0.0, 1.0 );
			let lie = normalize( down + tilt * 0.35 + vec2f( 0.001, 0.0 ) );
			d = normalize( vec3f( lie.x * ( 1.0 - k ) + d.x * k, d.y * k + 1e-4, lie.y * ( 1.0 - k ) + d.z * k ) );
		}
		p += d * ds;
	}
	return WeedSpine( p, d );
}
// The shortest turn that takes straight up onto T, applied to x: how the rest pose follows the stem.
fn weedTurn( x: vec3f, T: vec3f ) -> vec3f {
	let a = vec3f( T.z, 0.0, - T.x );
	return x * T.y + cross( a, x ) + a * ( dot( a, x ) / ( 1.0 + T.y ) );
}
`;
// Each instance is a root on the bed, a length, the height of the water over it, the way the water runs past it,
// a colour, and (aTint.a) how much of the swell its water has. The vertex stage walks up the stem in six steps
// (weedSpine) and hangs the rest pose (WeedGeometry.js) on it, turned to follow it.
export const PLANT_VERTEX = /* wgsl */`
	let species = draw.params.y;                 // 0 kelp, 1 ribbon weed, 2 lily, 3 reed
	let stretch = species > 0.5;
	let root = v.aRoot.xyz;
	let cap = v.aShape.z;
	let size = v.aShape.w;
	let part = v.aAttach.y;
	// grown out of the bed as the eye comes near, so nothing appears all at once at the edge of what is planted
	let away = distance( root.xz, frame.cameraPos.xz );
	let L = v.aRoot.w * ( 1.0 - smoothstep( weed.fadeNear, weed.fadeFar, away ) );
	// the rest pose, turned about the stem
	let cy = cos( v.aShape.x );
	let sy = sin( v.aShape.x );
	let rp = vec3f( v.position.x * cy + v.position.z * sy, v.position.y, v.position.z * cy - v.position.x * sy );
	let rn = vec3f( v.normal.x * cy + v.normal.z * sy, v.normal.y, v.normal.z * cy - v.normal.x * sy );
	let bd = vec2f( v.aBlade.x * cy + v.aBlade.y * sy, v.aBlade.y * cy - v.aBlade.x * sy );
	let own = v.aShape.y;
	let phase = own + v.aAttach.z;
	let h = v.aAttach.x;
	var s = min( h, L );
	var ofs = vec3f( rp.x, rp.y - h, rp.z ) * size;
	var live = L > 0.03;
	if ( stretch ) {
		// one unit of rest pose, drawn out to the length this water asks for
		s = h * L;
		ofs = vec3f( rp.x, 0.0, rp.z ) * size;
	} else if ( part > 0.5 ) {
		// blades above where this stipe ends are folded away; the last few under its tip are young and small
		if ( h > L - 0.1 ) { live = false; }
		ofs *= mix( 0.4, 1.0, smoothstep( 0.0, 1.5, L - h ) );
	} else if ( h > L ) {
		ofs = vec3f( 0.0 );
	}
	var world = root;
	var wn = vec3f( 0.0, 1.0, 0.0 );
	if ( live ) {
		let reed = species > 2.5;
		let stiff = select( 1.0, 0.14, reed );
		let flow = v.aFlow.xy;
		let run = length( flow );
		// the swell where this plant stands (one wave for the whole water)
		let wv = weedWave( root.xz, v.aTint.a, own );
		var lean = v.aFlow.zw + select( vec2f( 0.0 ), bd * v.aBlade.w, stretch );
		if ( reed ) {
			// out in the air: gusts cross the reed bed as waves, and each stem shivers in them
			let wdir = flow / max( run, 1e-4 );
			let g = dot( root.xz, wdir );
			let gust = ( 0.5 + 0.5 * sin( g * 0.21 - frame.time * 0.8 ) ) * ( 0.55 + 0.45 * sin( g * 0.9 - frame.time * 2.1 + own ) );
			lean += wdir * ( gust * 1.7 ) + vec2f( sin( frame.time * 5.3 + phase * 3.0 ), cos( frame.time * 4.7 + phase * 2.0 ) ) * 0.12;
		}
		let len = max( L, 0.05 );
		let sp = weedSpine( s, len, cap, root.xz, flow, lean, own, stiff, wv );
		let level = ofs;
		ofs = weedTurn( ofs, sp.t );
		wn = weedTurn( rn, sp.t );
		let u = v.uv.x;
		if ( ! stretch && part > 0.5 && part < 1.5 ) {
			// a kelp blade trails in the water going past it: down the current, and to and fro with whatever of
			// the swell its stipe does not ride; eddies turn it a little; it flutters from stalk to tip
			let Lb = v.aBlade.z * size;
			let past = weed.swellDir * ( weedPast( wv, s, cap - sp.p.y ) * 4.5 );
			let cur = flow * 2.2 + past + weedEddy( root.xz + sp.p.xz, s, phase, run ) * 0.22;
			let still = normalize( vec3f( bd.x * 0.3, 0.57, bd.y * 0.3 ) );
			let borne = normalize( vec3f( bd.x * 0.3 + cur.x, 0.57, bd.y * 0.3 + cur.y ) );
			ofs += ( borne - still ) * ( Lb * u * u );
			ofs += wn * ( sin( frame.time * ( 1.3 + 2.6 * run ) + phase - u * 6.0 ) * Lb * ( 0.035 + 0.03 * min( length( cur ), 1.0 ) ) * u );
		} else if ( stretch && part > 0.5 && part < 1.5 ) {
			// a strap leaf ripples along its length, faster and harder the faster the water runs
			ofs += wn * ( sin( frame.time * ( 1.4 + 4.0 * run ) + phase - u * ( 5.0 + 4.0 * run ) ) * ( 0.012 + 0.03 * run ) * u * min( L, 1.5 ) * stiff );
		}
		world = root + sp.p + ofs;
		// never up through the surface: the canopy lies along it
		world.y = min( world.y, root.y + cap - 0.015 );
		if ( part > 2.5 ) {
			// a lily pad floats level on the water whatever its stem does, lifting a little as ripples pass
			world = root + vec3f( sp.p.x + level.x, cap + 0.012 + sin( frame.time * 0.9 + phase ) * 0.003, sp.p.z + level.z );
			wn = vec3f( 0.0, 1.0, 0.0 );
		}
	}
	v.useWorld = true;
	v.worldPos = world;
	v.worldNormal = wn;
	o.vPart = part;
	o.vKind = species;
	o.vTone = v.aTint.rgb;
	// darker down among the stems and the holdfast, where less of the sky is seen
	o.vShade = mix( 0.45, 1.0, smoothstep( 0.0, 0.8, world.y - root.y ) );
`;
const TAU = Math.PI * 2;
export function createWeedParams() {
	const w = TAU / SWELL.period;
	return new UniformBlock( 'WeedParams', {
		swell: [ 'vec2f', new Vector2() ], // the slow heave of the whole water, as a slope
		swellDir: [ 'vec2f', new Vector2( 0.9439, 0.3304 ) ], // the way the swell travels (unit): the forest's own ( 1, 0.35 )
		origin: [ 'vec2f', new Vector2() ], // where the window's own origin lies in the world
		// plants shrink into the bed between these distances from the eye (metres)
		fadeNear: [ 'f32', 30 ],
		fadeFar: [ 'f32', 36 ],
		surge: [ 'f32', 0 ],
		swellK: [ 'f32', TAU / SWELL.length ], // its wavenumber across the bed, radians a metre
		swellPhase: [ 'f32', 0 ], // how far through its swing it is, radians
		swellAmp: [ 'f32', SWELL.reach ],
		swellOmega: [ 'f32', w ], // radians a second
		swellRate: [ 'f32', w / SWELL.rise ], // q for each metre up a stem
		swellFall: [ 'f32', SWELL.fall ],
	}, { label: 'weeds' } );
}
// Every frame: moves the swell on. data: the terrain window (offsetX / offsetZ: where its origin lies in the world).
export function updateWeedParams( params, time, dt, data ) {
	const F = params.fields;
	F.swell.value.set( Math.sin( time * 0.31 ) * 0.05, Math.cos( time * 0.23 ) * 0.04 );
	if ( data ) F.origin.value.set( data.offsetX || 0, data.offsetZ || 0 );
	// kept whole within one turn, so its sine never loses its footing however long the island has run
	F.swellPhase.value = ( F.swellPhase.value + F.swellOmega.value * Math.max( 0, Math.min( dt, 0.1 ) ) ) % TAU;
}
