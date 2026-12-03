// What lies on one square of bed, and what grows among it: the floor of the kelp forest (kelp3: floor.tsx
// `placeStones`, `Pebbles` and `Growth`) laid out square by square round the eye instead of once round a fixed
// spot, and in the manner of whichever water lies over it.
//
//   outcrops   rocks heaped together, the largest toward the middle of the heap; now and then a ledge instead -
//              slabs lying over one another. A river is full of them, a lake has them where its bed is rocky,
//              a marsh hardly at all. No rock is taller than the water can nearly cover.
//   stones     loose ones lying everywhere between.
//   pebbles    by the thousand, thick where the bed is gravel and all along a lake's wave-washed margin.
//   mussels    in beds, half sunk, beak down: lakes and rivers only.
//   wood       sunken trunks (in a river lying the way the water left them) and snagged branches: marsh mostly.
//   tufts      moss and turf round the foot of every rock and on the crowns of the big ones; weed tufts over
//              the open bed, thicker in patches; fine grass round the foot of every kelp.
//
// Records are WeedGeometry.RECORD floats each, as PropMaterial.js reads them.
import { ROCK_KINDS, ROCK_BIG, ROCK_SLABS, STONE_KINDS, LOG_REST } from './BedProps.js';
import { SWELL_SHARE } from './WeedMotion.js';
const TAU = Math.PI * 2;
const sstep = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };
// what grows and settles on a stone or a log in each water (lake: algae and silt; river: a thin slick on scoured
// stone; wetland: peat), and how much of it
const FILM = [ [ 0.1, 0.13, 0.055, 0.85 ], [ 0.15, 0.15, 0.085, 0.45 ], [ 0.05, 0.045, 0.025, 0.8 ] ];
// the colours of what grows on the bed in each water
const TUFT = [
	[ [ 0.085, 0.135, 0.035 ], [ 0.12, 0.15, 0.04 ], [ 0.13, 0.1, 0.04 ], [ 0.06, 0.1, 0.03 ] ],
	[ [ 0.07, 0.16, 0.03 ], [ 0.1, 0.155, 0.035 ], [ 0.055, 0.115, 0.03 ] ],
	[ [ 0.065, 0.08, 0.025 ], [ 0.12, 0.075, 0.03 ], [ 0.085, 0.1, 0.03 ] ],
];
export const ROCK_KEYS = Array.from( { length: ROCK_KINDS }, ( _, k ) => 'rock' + k );
export const STONE_KEYS = STONE_KINDS.map( ( _, i ) => 'stone' + i );
export const TUFT_KEYS = [ 'tuftBroad', 'tuftFine', 'tuftMoss' ];
export const PROP_KEYS = [ ...ROCK_KEYS, ...STONE_KEYS, 'pebble', 'shell', 'log', 'snag', ...TUFT_KEYS ];
// out: a list for each of PROP_KEYS. rand: the square's own numbers. scatter( pitch, visit ): places tried on a
// jittered lattice, each given its water, its place in the square, the bed under it and the water over it.
// at( x, z ): the water and the bed at any place by the square. noise( vx, vz, across, salt ): slow noise of the
// world, 0..1. flowOf( env ): the current. thick: how thickly this quality plants. tops: how high each kind of
// rock stands at its middle. stands: where kelp is rooted (x, z, bed, water, depth to each).
export function furnishCell( { out, rand, scatter, at, noise, flowOf, thick, tops, stands } ) {
	const q = 0.5 + 0.5 * thick;
	const clear = ( x, z, r ) => {
		for ( let i = 0; i < stands.length; i += 5 ) if ( Math.hypot( stands[ i ] - x, stands[ i + 1 ] - z ) < r ) return false;
		return true;
	};
	const film = ( env, depth, k = 1 ) => {
		const f = FILM[ env ];
		return [ f[ 0 ], f[ 1 ], f[ 2 ], f[ 3 ] * k * ( 0.5 + 0.5 * sstep( 0.15, 1.4, depth ) ) ];
	};
	// ground: where the bed meets it, in its own height (a rock stands on 0 and is bedded in; a pebble and a log are
	// made about their middles)
	const set = ( list, x, y, z, size, turn, tall, long, wide, tipX, tipZ, ground, f ) => list.push( x, y, z, size, turn, tall, rand(), long, tipX, tipZ, wide, ground, f[ 0 ], f[ 1 ], f[ 2 ], f[ 3 ] );
	const tuft = ( list, env, x, y, z, size, tall, bend, depth ) => {
		const c = TUFT[ env ][ Math.floor( rand() * TUFT[ env ].length ) ], t = 0.8 + rand() * 0.4, flow = flowOf( env );
		list.push( x, y - 0.01, z, size, rand() * TAU, tall, rand(), depth, flow[ 0 ], flow[ 1 ], bend, 0, c[ 0 ] * t, c[ 1 ] * t, c[ 2 ] * t, SWELL_SHARE[ env ] );
	};
	const rocks = []; // what stands here, for moss to grow round and on
	// ---- outcrops
	scatter( 4, ( env, rx, rz, h, depth, vx, vz ) => {
		const rocky = noise( vx, vz, 13, 41 );
		const p = env === 1 ? sstep( 0.33, 0.6, rocky ) * 0.75 : env === 0 ? 0.03 + sstep( 0.52, 0.74, rocky ) * 0.6 : 0.035;
		if ( rand() > p ) return;
		const spread = 0.9 + rand() * 1.9, ledge = rand() < [ 0.16, 0.26, 0.1 ][ env ];
		// (a ledge is a few broad slabs; a heap is many stones)
		const n = Math.round( ( ledge ? 3 + rand() * 2.5 : 4 + rand() * 4 ) * q );
		for ( let i = 0; i < n; i ++ ) {
			const a = rand() * TAU, r = Math.sqrt( rand() ) * spread, x = rx + Math.cos( a ) * r, z = rz + Math.sin( a ) * r;
			let size = ( 0.35 + Math.pow( rand(), 1.5 ) * 1.7 ) * ( 1 - r / spread * 0.5 ) * [ 1, 0.8, 0.7 ][ env ];
			const turn = rand() * TAU, pick = rand(), tipX = ( rand() - 0.5 ) * 0.24, tipZ = ( rand() - 0.5 ) * 0.24;
			const w = at( x, z );
			if ( w.env < 0 || w.h > - 0.05 || ! clear( x, z, 0.45 ) ) continue;
			size = Math.min( size, - w.h * 1.5 + 0.45 );
			if ( size < 0.16 ) continue;
			let kind, y;
			if ( ledge ) {
				// slabs lying over one another, broader than they are thick
				kind = ROCK_SLABS[ pick < 0.5 ? 0 : 1 ];
				size *= 1.35;
				y = w.h - size * 0.03 + i * size * 0.02;
			} else {
				// the heaviest shape only for the big ones, where its detail shows
				kind = size > 1 ? Math.floor( pick * ( ROCK_BIG + 1 ) ) : Math.floor( pick * ROCK_BIG );
				y = w.h - size * 0.18;
			}
			set( out[ ROCK_KEYS[ kind ] ], x, y, z, size, turn, 1, 1.2, 1.3, tipX, tipZ, ( w.h - y ) / size, film( w.env, - w.h ) );
			rocks.push( { x, z, y, size, top: tops[ kind ], env: w.env } );
		}
	} );
	// ---- loose stones lying everywhere between
	scatter( 2, ( env, rx, rz, h, depth, vx, vz ) => {
		if ( depth < 0.05 ) return;
		const rocky = noise( vx, vz, 13, 41 );
		const p = env === 1 ? 0.22 + 0.4 * rocky : env === 0 ? 0.1 + 0.4 * sstep( 0.35, 0.7, rocky ) : 0.05;
		if ( rand() > p * q || ! clear( rx, rz, 0.3 ) ) return;
		const size = 0.12 + rand() * rand() * 0.35, y = h - size * 0.18;
		set( out[ STONE_KEYS[ Math.floor( rand() * STONE_KEYS.length ) ] ], rx, y, rz, size, rand() * TAU, 1, 1.2, 1.3, ( rand() - 0.5 ) * 0.3, ( rand() - 0.5 ) * 0.3, 0.18, film( env, depth ) );
		if ( size > 0.3 ) rocks.push( { x: rx, z: rz, y, size, top: 0.44, env } );
	} );
	// ---- pebbles and cobbles: thick where the bed is gravel, and all along a lake's wave-washed margin
	scatter( thick < 0.8 ? 0.62 : 0.5, ( env, rx, rz, h, depth, vx, vz ) => {
		if ( depth < 0.03 ) return;
		const gravel = noise( vx, vz, 9, 43 );
		const p = env === 1 ? 0.06 + sstep( 0.3, 0.6, gravel ) * 0.5 : env === 0 ? 0.03 + sstep( 0.45, 0.7, gravel ) * 0.42 + ( 1 - sstep( 0.3, 0.9, depth ) ) * 0.3 : 0.02;
		if ( rand() > p ) return;
		const s = 0.025 + Math.pow( rand(), 2.5 ) * 0.13;
		set( out.pebble, rx, h - s * 0.25, rz, s, rand() * TAU, 1, 0.8 + rand() * 0.6, 0.8 + rand() * 0.6, ( rand() - 0.5 ) * 0.5, ( rand() - 0.5 ) * 0.5, 0.25, film( env, depth, 0.6 ) );
	} );
	// ---- mussels: in beds, half sunk, beak down
	scatter( 0.7, ( env, rx, rz, h, depth, vx, vz ) => {
		if ( env === 2 || depth < 0.4 || depth > 5 ) return;
		if ( noise( vx, vz, 5, 47 ) < 0.64 || rand() > 0.4 ) return;
		const s = 0.02 + rand() * 0.02;
		set( out.shell, rx, h + s * 0.25, rz, s, rand() * TAU, 0.55, 1.9, 1, 0.35 + rand() * 0.6, ( rand() - 0.5 ) * 0.4, - 0.25, film( env, depth ) );
	} );
	// ---- sunken wood
	scatter( 4, ( env, rx, rz, h, depth ) => {
		if ( depth < 0.25 || depth > 6 ) return;
		const pick = rand(), spin = rand(), f = film( env, depth );
		if ( pick < [ 0.1, 0.06, 0.3 ][ env ] ) {
			const across = 0.12 + rand() * 0.2, long = across * ( 7 + rand() * 7 ), flow = flowOf( env );
			// in a river a trunk lies along the water that left it there
			const turn = env === 1 ? Math.atan2( flow[ 0 ], flow[ 1 ] ) + ( spin - 0.5 ) * 0.9 : spin * TAU;
			set( out.log, rx, h + across * 0.22, rz, across, turn, 1, long / ( across * LOG_REST ), 1, ( rand() - 0.5 ) * 0.12, 0, - 0.22, f );
		} else if ( pick < [ 0.17, 0.13, 0.55 ][ env ] ) {
			const size = ( 1.2 + rand() * 2 ) / LOG_REST;
			set( out.snag, rx, h + size * 0.12, rz, size, spin * TAU, 1, 1, 1, ( rand() - 0.5 ) * 0.2, ( rand() - 0.5 ) * 0.3, - 0.12, f );
		}
	} );
	// ---- moss and turf round the foot of every rock, and on the crowns of the big ones
	for ( const r of rocks ) {
		const n = Math.round( ( 1 + rand() * 2.2 ) * Math.min( 1.5, r.size + 0.4 ) * q );
		for ( let i = 0; i < n; i ++ ) {
			const a = rand() * TAU, d = r.size * ( 0.62 + rand() * 0.4 ), x = r.x + Math.cos( a ) * d, z = r.z + Math.sin( a ) * d, w = at( x, z );
			if ( w.env < 0 || w.h > - 0.08 ) continue;
			tuft( out.tuftMoss, w.env, x, w.h, z, 0.14 + rand() * 0.2, 0.7 + rand() * 0.6, 0.6, - w.h );
		}
		// (a river scours half of its stones bare)
		if ( r.size < 0.6 || ( r.env === 1 && rand() < 0.5 ) ) continue;
		const crown = r.y + r.top * r.size * 0.94;
		if ( crown > - 0.1 ) continue; // its crown stands out of the water
		for ( let i = 0, m = 1 + Math.floor( rand() * 3 ); i < m; i ++ ) {
			const a = rand() * TAU, d = r.size * 0.16 * rand();
			tuft( rand() < 0.6 ? out.tuftMoss : out.tuftBroad, r.env, r.x + Math.cos( a ) * d, crown - d * 0.5, r.z + Math.sin( a ) * d, 0.16 + rand() * 0.22, 0.8 + rand() * 0.5, 0.5, - crown );
		}
	}
	// ---- weed tufts over the open bed, thicker in patches
	scatter( 1.9, ( env, rx, rz, h, depth, vx, vz ) => {
		if ( depth < 0.12 || depth > [ 9, 4, 3 ][ env ] ) return;
		if ( rand() > sstep( 0.34, 0.72, noise( vx, vz, 6, 53 ) ) * [ 0.4, 0.24, 0.48 ][ env ] * q ) return;
		const fine = rand() < 0.45;
		tuft( fine ? out.tuftFine : out.tuftBroad, env, rx, h, rz, fine ? 0.3 + rand() * 0.4 : 0.24 + rand() * 0.32, 0.8 + rand() * 0.5, fine ? 0.9 : 0.5, depth );
	} );
	// ---- fine grass round the foot of every kelp
	for ( let i = 0; i < stands.length; i += 5 ) {
		const sx = stands[ i ], sz = stands[ i + 1 ];
		if ( rand() > 0.6 ) continue;
		for ( let k = 0, n = 1 + Math.floor( rand() * 2.4 * q ); k < n; k ++ ) {
			const a = rand() * TAU, d = 0.14 + rand() * 0.3, x = sx + Math.cos( a ) * d, z = sz + Math.sin( a ) * d, w = at( x, z );
			if ( w.env < 0 || w.h > - 0.1 ) continue;
			tuft( out.tuftFine, w.env, x, w.h, z, 0.22 + rand() * 0.3, 0.8 + rand() * 0.5, 0.6, - w.h );
		}
	}
}
