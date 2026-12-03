// Fresh-water plants, built here from nothing: no models and no textures. (The stones, wood and tufts of the bed
// are sculpted in BedProps.js.)
//
// Every plant is modelled once in a REST POSE - standing straight up from the origin in still water - and
// carries, for each vertex, where along its stem that vertex hangs (aAttach) and how its blade lies (aBlade).
// The vertex shader (WeedMaterial.js) bends that pose along a stem that leans with the current, sways, and lies
// over along the surface where it would rise through it; and it makes the plant as long as each instance says,
// which is how the same few meshes fit whatever depth of water they are planted in:
//
//   kelp      the rest pose is the longest stipe there is (KELP_MAX metres) with a blade on a float every third
//             of a metre. A shorter instance simply ends sooner: the blades above its tip are folded away.
//   ribbons   a tuft of strap leaves one unit long, stretched to the instance's length. Reeds are the same, stiff.
//   lilies    stems one unit long, stretched to exactly the depth of the water, each with a pad on the surface.
//
// aAttach: x = height up the stem this vertex hangs from (metres for kelp, 0..1 for the stretched kinds),
//          y = part (0 stem, 1 blade, 2 float, 3 lily pad), z = the blade's own phase.
// aBlade:  x, z = the level direction a blade grows out in, z = its length, w = how far a strap leaf splays.
// uv:      x along a blade from stalk to tip, y across it from -1 to 1.
import { InstancedBufferGeometry, Float32BufferAttribute, InstancedInterleavedBuffer, InterleavedBufferAttribute } from '../engine/index.js';
export const KELP_MAX = 10; // metres: the longest stipe the rest pose carries
export const RECORD = 16; // floats to an instance: aRoot, aShape, aFlow, aTint (four each)
const add = ( a, b ) => [ a[ 0 ] + b[ 0 ], a[ 1 ] + b[ 1 ], a[ 2 ] + b[ 2 ] ];
const mul = ( a, k ) => [ a[ 0 ] * k, a[ 1 ] * k, a[ 2 ] * k ];
const cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ];
const unit = ( a ) => { const l = Math.hypot( a[ 0 ], a[ 1 ], a[ 2 ] ) || 1; return [ a[ 0 ] / l, a[ 1 ] / l, a[ 2 ] / l ]; };
const sstep = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };
const bezier = ( a, b, c, t ) => add( add( mul( a, ( 1 - t ) * ( 1 - t ) ), mul( b, 2 * t * ( 1 - t ) ) ), mul( c, t * t ) );
// The same numbers every time for the same seed (mulberry32).
export function rng( seed ) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6D2B79F5 | 0;
		let t = Math.imul( a ^ a >>> 15, 1 | a );
		t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t;
		return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296;
	};
}
class Shape {
	constructor() {
		this.position = [];
		this.normal = [];
		this.uv = [];
		this.attach = [];
		this.blade = [];
		this.index = [];
		this.count = 0;
	}
	vert( p, n, u, w, attach, part, phase, bx = 0, bz = 0, bl = 0, bw = 0 ) {
		this.position.push( p[ 0 ], p[ 1 ], p[ 2 ] );
		this.normal.push( n[ 0 ], n[ 1 ], n[ 2 ] );
		this.uv.push( u, w );
		this.attach.push( attach, part, phase, 0 );
		this.blade.push( bx, bz, bl, bw );
		return this.count ++;
	}
	tri( a, b, c ) {
		this.index.push( a, b, c );
	}
	// rows x cols vertices pushed row by row from `first`, joined into a sheet
	grid( first, rows, cols ) {
		for ( let r = 0; r < rows - 1; r ++ ) for ( let c = 0; c < cols - 1; c ++ ) {
			const a = first + r * cols + c, b = a + cols;
			this.index.push( a, b, a + 1, a + 1, b, b + 1 );
		}
	}
	// a tube through points, round in section: `ring( i )` gives the centre, the two directions across it and its radius
	tube( rings, sides, ring, u, attach, part, phase ) {
		const first = this.count;
		for ( let i = 0; i <= rings; i ++ ) {
			const r = ring( i / rings );
			for ( let s = 0; s <= sides; s ++ ) {
				const g = s / sides * Math.PI * 2;
				const n = add( mul( r.a, Math.cos( g ) ), mul( r.b, Math.sin( g ) ) );
				this.vert( add( r.c, mul( n, r.rad ) ), n, u( i / rings ), 0, attach( i / rings, r ), part, phase );
			}
		}
		this.grid( first, rings + 1, sides + 1 );
	}
}
// The per-instance data every plant and stone shares: one interleaved buffer, four attributes of four floats.
export function instanced( fill, capacity ) {
	const geometry = new InstancedBufferGeometry();
	fill( geometry );
	const data = new Float32Array( capacity * RECORD );
	const buffer = new InstancedInterleavedBuffer( data, RECORD );
	[ 'aRoot', 'aShape', 'aFlow', 'aTint' ].forEach( ( name, i ) => geometry.setAttribute( name, new InterleavedBufferAttribute( buffer, 4, i * 4 ) ) );
	geometry.instanceCount = 0;
	return { geometry, data, buffer, capacity };
}
function plant( shape, capacity ) {
	return instanced( ( g ) => {
		g.setAttribute( 'position', new Float32BufferAttribute( shape.position, 3 ) );
		g.setAttribute( 'normal', new Float32BufferAttribute( shape.normal, 3 ) );
		g.setAttribute( 'uv', new Float32BufferAttribute( shape.uv, 2 ) );
		g.setAttribute( 'aAttach', new Float32BufferAttribute( shape.attach, 4 ) );
		g.setAttribute( 'aBlade', new Float32BufferAttribute( shape.blade, 4 ) );
		g.setIndex( shape.index );
	}, capacity );
}
// Giant kelp, as the dive's own forest drew it: a stipe, a ruffled lance of a blade on a gas float at every node,
// round the stipe by the golden angle, and (close to) a tangle of holdfast gripping the bed.
export function buildKelp( fine, capacity ) {
	const S = new Shape();
	const random = rng( fine ? 9173 : 9174 );
	const up = [ 0, 1, 0 ];
	const sides = fine ? 5 : 3, ringStep = fine ? 0.4 : 0.8, girth = fine ? 1 : 1.6;
	S.tube( Math.round( KELP_MAX / ringStep ), sides, ( t ) => {
		const y = t * KELP_MAX;
		return { c: [ 0, y, 0 ], a: [ 1, 0, 0 ], b: [ 0, 0, 1 ], rad: ( 0.018 - 0.008 * Math.min( 1, y / 2.4 ) ) * girth, y };
	}, ( t ) => t, ( t, r ) => r.y, 0, 0 );
	const spacing = fine ? 0.36 : 0.62, along = fine ? 7 : 3, across = fine ? 2 : 1, larger = fine ? 1 : 1.3;
	for ( let h = 0.45, i = 0; h < KELP_MAX - 0.25; h += spacing * ( 0.85 + random() * 0.3 ), i ++ ) {
		const turn = i * 2.39996 + ( random() - 0.5 ) * 0.8;
		const ox = Math.cos( turn ), oz = Math.sin( turn );
		const Lb = ( 0.45 + random() * 0.45 ) * larger, Wb = ( 0.05 + random() * 0.04 ) * larger, phase = random() * 6.2832;
		// out from the stipe, then up: where the float's lift and still water leave it
		const start = unit( [ ox * 0.85, 0.55, oz * 0.85 ] ), borne = unit( [ ox * 0.3, 0.57, oz * 0.3 ] );
		const P1 = mul( start, 0.35 * Lb ), P2 = mul( borne, Lb ), level = [ oz, 0, - ox ];
		const first = S.count;
		for ( let a = 0; a <= along; a ++ ) {
			const u = a / along;
			const c = add( mul( P1, 2 * u * ( 1 - u ) ), mul( P2, u * u ) );
			const T = unit( add( mul( P1, 2 - 4 * u ), mul( P2, 2 * u ) ) );
			let N = unit( cross( T, level ) );
			const A = unit( cross( N, T ) );
			// a slow twist down the blade
			const tw = Math.sin( u * 2.6 + phase ) * 0.7;
			const A2 = add( mul( A, Math.cos( tw ) ), mul( N, Math.sin( tw ) ) );
			N = add( mul( N, Math.cos( tw ) ), mul( A, - Math.sin( tw ) ) );
			// lance-shaped, on a short stalk, its edges ruffled
			const W = Wb * sstep( 0, 0.09, u ) * Math.pow( Math.max( Math.sin( ( u * 0.92 + 0.06 ) * Math.PI ), 0 ), 0.7 );
			for ( let k = 0; k <= across; k ++ ) {
				const w = k / across * 2 - 1;
				const ruffle = W * 0.42 * w * w * Math.sin( u * 16 + phase * 3 );
				S.vert( add( add( [ c[ 0 ], h + c[ 1 ], c[ 2 ] ], mul( A2, w * W ) ), mul( N, ruffle ) ), N, u, w, h, 1, phase, ox, oz, Lb, 0 );
			}
		}
		S.grid( first, along + 1, across + 1 );
		if ( ! fine ) continue;
		// the float: a small bladder where the blade meets the stipe
		const s = Lb * 0.05 + 0.012, third = cross( start, level ), centre = [ start[ 0 ] * s, h + start[ 1 ] * s, start[ 2 ] * s ];
		const f0 = S.count;
		for ( const [ d, k ] of [ [ start, 1.5 ], [ mul( start, - 1 ), 1.5 ], [ level, 1 ], [ mul( level, - 1 ), 1 ], [ third, 1 ], [ mul( third, - 1 ), 1 ] ] ) S.vert( add( centre, mul( d, s * k ) ), d, 0, 0, h, 2, phase, ox, oz, Lb, 0 );
		for ( const [ a, b, c ] of [ [ 0, 2, 4 ], [ 0, 4, 3 ], [ 0, 3, 5 ], [ 0, 5, 2 ], [ 1, 4, 2 ], [ 1, 3, 4 ], [ 1, 5, 3 ], [ 1, 2, 5 ] ] ) S.tri( f0 + a, f0 + b, f0 + c );
	}
	// the holdfast: root-like haptera arching out and down into the bed, thick where they leave the stipe
	if ( fine ) for ( let r = 0; r < 9; r ++ ) {
		const a = random() * Math.PI * 2, high = Math.pow( random(), 1.6 ), reach = 0.1 + random() * 0.12 + high * 0.12;
		const from = [ Math.cos( a ) * ( 0.05 - high * 0.03 ), 0.02 + high * 0.15, Math.sin( a ) * ( 0.05 - high * 0.03 ) ];
		const a2 = a + ( random() - 0.5 ) * 0.5;
		const end = [ from[ 0 ] + Math.cos( a2 ) * reach, - 0.03, from[ 2 ] + Math.sin( a2 ) * reach ];
		const mid = [ ( from[ 0 ] + end[ 0 ] ) * 0.5, from[ 1 ] * 0.6 + 0.02 + random() * 0.025, ( from[ 2 ] + end[ 2 ] ) * 0.5 ];
		const r0 = 0.008 + random() * 0.005, side = [ - Math.sin( a2 ), 0, Math.cos( a2 ) ];
		S.tube( 4, 3, ( t ) => ( { c: bezier( from, mid, end, t ), a: side, b: up, rad: r0 + ( 0.002 - r0 ) * Math.pow( t, 0.8 ) } ), () => 0, () => 0, 0, 0 );
	}
	return plant( S, capacity );
}
// A tuft of strap leaves: ribbon weed and pondweed under water, reeds standing out of it. Each leaf is one unit long
// at most (its own share of that in aAttach.x), leans its own way (aBlade) and keeps its own time (phase).
export function buildRibbons( { blades, segs, across, width, splay, seed, fold = 0.3 }, capacity ) {
	const S = new Shape();
	const random = rng( seed );
	for ( let j = 0; j < blades; j ++ ) {
		const a = ( j + random() * 0.8 ) / blades * Math.PI * 2;
		const dx = Math.cos( a ), dz = Math.sin( a ), px = - dz, pz = dx;
		const share = 0.55 + 0.45 * random(), phase = random() * 6.2832, lean = splay * ( 0.5 + random() );
		const bx = dx * 0.025 * random(), bz = dz * 0.025 * random(), wide = width * ( 0.75 + random() * 0.5 );
		const first = S.count;
		for ( let i = 0; i <= segs; i ++ ) {
			const t = i / segs;
			// narrow where it leaves the root, broadening, drawn to a point at the tip
			const W = wide * ( 0.4 + 0.6 * sstep( 0, 0.22, t ) ) * Math.pow( Math.max( 1 - Math.pow( t, 3.5 ), 0 ), 0.6 );
			for ( let k = 0; k <= across; k ++ ) {
				const w = k / across * 2 - 1;
				// folded a little along its midrib
				const crease = ( 1 - Math.abs( w ) ) * W * fold;
				S.vert( [ bx + px * w * W - dx * crease, t * share, bz + pz * w * W - dz * crease ], [ dx, 0, dz ], t, w, t * share, 1, phase, dx, dz, share, lean );
			}
		}
		S.grid( first, segs + 1, across + 1 );
	}
	return plant( S, capacity );
}
// Water lilies: a few slender stems rising from one root, splaying out as they climb, each ending in a notched
// round pad that floats level on the surface.
export function buildLily( capacity ) {
	const S = new Shape();
	const random = rng( 4421 );
	const pads = 4, rim = 15;
	for ( let k = 0; k < pads; k ++ ) {
		const a = ( k + random() * 0.9 ) / pads * Math.PI * 2, r = 0.12 + random() * 0.42;
		const cx = Math.cos( a ) * r, cz = Math.sin( a ) * r, R = 0.13 + random() * 0.1, phase = random() * 6.2832;
		S.tube( 6, 3, ( t ) => {
			const f = Math.pow( t, 1.6 );
			return { c: [ cx * f, t, cz * f ], a: [ 1, 0, 0 ], b: [ 0, 0, 1 ], rad: 0.006, t };
		}, ( t ) => t, ( t ) => t, 0, phase );
		const centre = S.vert( [ cx, 1, cz ], [ 0, 1, 0 ], 0, 0, 1, 3, phase );
		const notch = 0.35 + random() * 0.25, at = random() * Math.PI * 2;
		for ( let i = 0; i < rim; i ++ ) {
			const g = at + notch / 2 + i / ( rim - 1 ) * ( Math.PI * 2 - notch );
			const rr = R * ( 1 + 0.05 * Math.sin( g * 5 + phase ) );
			S.vert( [ cx + Math.cos( g ) * rr, 1, cz + Math.sin( g ) * rr ], [ 0, 1, 0 ], 1, i / ( rim - 1 ), 1, 3, phase );
			if ( i > 0 ) S.tri( centre, centre + i + 1, centre + i );
		}
	}
	return plant( S, capacity );
}
