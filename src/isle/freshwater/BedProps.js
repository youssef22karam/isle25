// The furniture of a fresh-water bed, sculpted here from nothing: boulders, slabs, loose stones, cobbles, mussels,
// sunken trunks, snagged branches and the tufts that grow among them. No models and no textures.
//
// This is the floor of the kelp forest (kelp3: procedural.ts `sculpt`, floor.tsx `lump` and `tuftShape`) rebuilt
// for the island's own renderer:
//
//   rocks    a sphere lumped in and out by 3D noise, creased by ridged noise, pitted, then chipped flat by a few
//            fracture planes, squashed, and bedded on a flattened underside. Twelve kinds: kelp3's seven rounded
//            stones, its two angular blocks and its big weathered boulder, and two flat slabs split along their
//            bedding for ledges and river flags. Each stands on y = 0, centred, one unit at its largest.
//   stones   four of the rounded kinds again, cut coarsely: the loose ones lying everywhere between.
//   pebbles  lumpy low balls, cheap enough to scatter by the thousand (finely cut near the eye, coarsely beyond).
//   wood     a trunk that tapers from a flared butt, sags, carries the stubs of its branches and is broken off at
//            both ends; and a snag, a forked limb with its side branches still on it.
//   tufts    blades from one point curving over, which the vertex stage bends with the swell (PropMaterial.js).
//
// Every vertex carries `ao`: for stone and wood how much of the sky it sees (dark in creases and where it meets
// the bed), for a tuft how far up its blade it is.
import { Float32BufferAttribute } from '../engine/index.js';
import { instanced, rng } from './WeedGeometry.js';
const TAU = Math.PI * 2;
export const LOG_REST = 10; // a trunk's rest pose is this many times as long as it is thick
const add = ( a, b ) => [ a[ 0 ] + b[ 0 ], a[ 1 ] + b[ 1 ], a[ 2 ] + b[ 2 ] ];
const sub = ( a, b ) => [ a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ], a[ 2 ] - b[ 2 ] ];
const mul = ( a, k ) => [ a[ 0 ] * k, a[ 1 ] * k, a[ 2 ] * k ];
const dot = ( a, b ) => a[ 0 ] * b[ 0 ] + a[ 1 ] * b[ 1 ] + a[ 2 ] * b[ 2 ];
const cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ];
const unit = ( a ) => { const l = Math.hypot( a[ 0 ], a[ 1 ], a[ 2 ] ) || 1; return [ a[ 0 ] / l, a[ 1 ] / l, a[ 2 ] / l ]; };
const sstep = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };
const fade = ( t ) => t * t * t * ( t * ( t * 6 - 15 ) + 10 );
const lerp = ( t, a, b ) => a + t * ( b - a );
function grad( h, x, y, z ) {
	const k = h & 15, u = k < 8 ? x : y, v = k < 4 ? y : k === 12 || k === 14 ? x : z;
	return ( ( k & 1 ) === 0 ? u : - u ) + ( ( k & 2 ) === 0 ? v : - v );
}
// Classic 3D Perlin noise for sculpting, with its own table for each seed.
class Noise3 {
	constructor( seed ) {
		const random = rng( seed ), p = new Uint8Array( 512 );
		for ( let i = 0; i < 256; i ++ ) p[ i ] = i;
		for ( let i = 255; i > 0; i -- ) {
			const j = Math.floor( random() * ( i + 1 ) ), t = p[ i ];
			p[ i ] = p[ j ];
			p[ j ] = t;
		}
		for ( let i = 0; i < 256; i ++ ) p[ 256 + i ] = p[ i ];
		this.p = p;
	}
	noise( x, y, z ) {
		const p = this.p, xi = Math.floor( x ), yi = Math.floor( y ), zi = Math.floor( z );
		const X = xi & 255, Y = yi & 255, Z = zi & 255;
		x -= xi;
		y -= yi;
		z -= zi;
		const u = fade( x ), v = fade( y ), w = fade( z );
		const A = p[ X ] + Y, AA = p[ A ] + Z, AB = p[ A + 1 ] + Z, B = p[ X + 1 ] + Y, BA = p[ B ] + Z, BB = p[ B + 1 ] + Z;
		return lerp( w,
			lerp( v, lerp( u, grad( p[ AA ], x, y, z ), grad( p[ BA ], x - 1, y, z ) ), lerp( u, grad( p[ AB ], x, y - 1, z ), grad( p[ BB ], x - 1, y - 1, z ) ) ),
			lerp( v, lerp( u, grad( p[ AA + 1 ], x, y, z - 1 ), grad( p[ BA + 1 ], x - 1, y, z - 1 ) ), lerp( u, grad( p[ AB + 1 ], x, y - 1, z - 1 ), grad( p[ BB + 1 ], x - 1, y - 1, z - 1 ) ) ) );
	}
	fbm( x, y, z, octaves ) {
		let sum = 0, amp = 0.5, f = 1;
		for ( let o = 0; o < octaves; o ++ ) {
			sum += this.noise( x * f, y * f, z * f ) * amp;
			f *= 2;
			amp *= 0.5;
		}
		return sum;
	}
}
// A sphere of shared points: each face of an icosahedron cut into ( detail + 1 )^2, as three.js cuts its own.
function icosphere( detail ) {
	const t = ( 1 + Math.sqrt( 5 ) ) / 2;
	const V = [ [ - 1, t, 0 ], [ 1, t, 0 ], [ - 1, - t, 0 ], [ 1, - t, 0 ], [ 0, - 1, t ], [ 0, 1, t ], [ 0, - 1, - t ], [ 0, 1, - t ], [ t, 0, - 1 ], [ t, 0, 1 ], [ - t, 0, - 1 ], [ - t, 0, 1 ] ];
	const F = [ [ 0, 11, 5 ], [ 0, 5, 1 ], [ 0, 1, 7 ], [ 0, 7, 10 ], [ 0, 10, 11 ], [ 1, 5, 9 ], [ 5, 11, 4 ], [ 11, 10, 2 ], [ 10, 7, 6 ], [ 7, 1, 8 ],
		[ 3, 9, 4 ], [ 3, 4, 2 ], [ 3, 2, 6 ], [ 3, 6, 8 ], [ 3, 8, 9 ], [ 4, 9, 5 ], [ 2, 4, 11 ], [ 6, 2, 10 ], [ 8, 6, 7 ], [ 9, 8, 1 ] ];
	const n = detail + 1, position = [], index = [], seen = new Map();
	const vert = ( x, y, z ) => {
		const l = Math.hypot( x, y, z );
		x /= l;
		y /= l;
		z /= l;
		const key = Math.round( x * 1e5 ) + ',' + Math.round( y * 1e5 ) + ',' + Math.round( z * 1e5 );
		let i = seen.get( key );
		if ( i === undefined ) {
			i = position.length / 3;
			position.push( x, y, z );
			seen.set( key, i );
		}
		return i;
	};
	for ( const [ a, b, c ] of F ) {
		const A = V[ a ], B = V[ b ], C = V[ c ], rows = [];
		for ( let i = 0; i <= n; i ++ ) {
			const row = [];
			for ( let j = 0; j <= n - i; j ++ ) {
				const wa = ( n - i - j ) / n, wb = j / n, wc = i / n;
				row.push( vert( A[ 0 ] * wa + B[ 0 ] * wb + C[ 0 ] * wc, A[ 1 ] * wa + B[ 1 ] * wb + C[ 1 ] * wc, A[ 2 ] * wa + B[ 2 ] * wb + C[ 2 ] * wc ) );
			}
			rows.push( row );
		}
		for ( let i = 0; i < n; i ++ ) for ( let j = 0; j < n - i; j ++ ) {
			index.push( rows[ i ][ j ], rows[ i ][ j + 1 ], rows[ i + 1 ][ j ] );
			if ( j < n - i - 1 ) index.push( rows[ i ][ j + 1 ], rows[ i + 1 ][ j + 1 ], rows[ i + 1 ][ j ] );
		}
	}
	return { position, index };
}
// Smooth normals across shared points, weighted by the faces that meet there.
function smoothNormals( position, index ) {
	const normal = new Float32Array( position.length );
	for ( let f = 0; f < index.length; f += 3 ) {
		const a = index[ f ] * 3, b = index[ f + 1 ] * 3, c = index[ f + 2 ] * 3;
		const n = cross( [ position[ b ] - position[ a ], position[ b + 1 ] - position[ a + 1 ], position[ b + 2 ] - position[ a + 2 ] ],
			[ position[ c ] - position[ a ], position[ c + 1 ] - position[ a + 1 ], position[ c + 2 ] - position[ a + 2 ] ] );
		for ( const o of [ a, b, c ] ) {
			normal[ o ] += n[ 0 ];
			normal[ o + 1 ] += n[ 1 ];
			normal[ o + 2 ] += n[ 2 ];
		}
	}
	for ( let o = 0; o < normal.length; o += 3 ) {
		const l = Math.hypot( normal[ o ], normal[ o + 1 ], normal[ o + 2 ] ) || 1;
		normal[ o ] /= l;
		normal[ o + 1 ] /= l;
		normal[ o + 2 ] /= l;
	}
	return normal;
}
// How much of the sky each point of a stone sees: less in a crease (its neighbours stand over it) and less low
// down, where it meets the bed and the stones beside it.
function stoneOcclusion( position, normal, index, height ) {
	const count = position.length / 3, sum = new Float32Array( position.length ), links = new Float32Array( count ), reach = new Float32Array( count );
	for ( let f = 0; f < index.length; f += 3 ) for ( let e = 0; e < 3; e ++ ) {
		const a = index[ f + e ], b = index[ f + ( e + 1 ) % 3 ];
		for ( let k = 0; k < 3; k ++ ) sum[ a * 3 + k ] += position[ b * 3 + k ];
		links[ a ] ++;
		reach[ a ] += Math.hypot( position[ b * 3 ] - position[ a * 3 ], position[ b * 3 + 1 ] - position[ a * 3 + 1 ], position[ b * 3 + 2 ] - position[ a * 3 + 2 ] );
	}
	const ao = new Float32Array( count );
	for ( let i = 0; i < count; i ++ ) {
		const o = i * 3, n = Math.max( links[ i ], 1 );
		const over = ( ( sum[ o ] / n - position[ o ] ) * normal[ o ] + ( sum[ o + 1 ] / n - position[ o + 1 ] ) * normal[ o + 1 ] + ( sum[ o + 2 ] / n - position[ o + 2 ] ) * normal[ o + 2 ] ) / Math.max( reach[ i ] / n, 1e-5 );
		const crease = 1 - Math.min( 0.5, Math.max( 0, ( over + 0.1 ) * 1.7 ) );
		ao[ i ] = crease * ( 0.42 + 0.58 * sstep( 0, 0.34, position[ o + 1 ] / height ) );
	}
	return ao;
}
// lump: how far noise pushes the surface in and out. ridges: sharp creases. cuts: fracture planes, and cutDepth
// how near the middle they pass (lower: more cut away). bottom: where the underside is flattened. bedding: for a
// slab, how thick it is left between the two planes it split along.
export const ROCK_SHAPES = [
	{ seed: 11, lump: 0.22, frequency: 1.1, ridges: 0.04, cuts: 2, cutDepth: 0.78, squash: [ 1.2, 0.62, 0.95 ], bottom: - 0.35 },
	{ seed: 12, lump: 0.28, frequency: 1.3, ridges: 0.05, cuts: 3, cutDepth: 0.74, squash: [ 1, 0.7, 1.1 ], bottom: - 0.4 },
	{ seed: 13, lump: 0.18, frequency: 0.9, ridges: 0.03, cuts: 1, cutDepth: 0.8, squash: [ 1.3, 0.55, 0.9 ], bottom: - 0.3 },
	{ seed: 14, lump: 0.3, frequency: 1.5, ridges: 0.06, cuts: 4, cutDepth: 0.72, squash: [ 0.95, 0.8, 1 ], bottom: - 0.45 },
	{ seed: 15, lump: 0.24, frequency: 1.2, ridges: 0.05, cuts: 2, cutDepth: 0.76, squash: [ 1.15, 0.66, 1.2 ], bottom: - 0.38 },
	{ seed: 16, lump: 0.2, frequency: 1, ridges: 0.04, cuts: 3, cutDepth: 0.8, squash: [ 1.05, 0.58, 0.85 ], bottom: - 0.32 },
	{ seed: 17, lump: 0.26, frequency: 1.4, ridges: 0.05, cuts: 2, cutDepth: 0.75, squash: [ 1.25, 0.72, 1 ], bottom: - 0.42 },
	// two angular blocks and the big weathered boulder
	{ seed: 18, lump: 0.2, frequency: 1.6, ridges: 0.09, cuts: 7, cutDepth: 0.62, squash: [ 1.1, 0.9, 0.95 ], bottom: - 0.5 },
	{ seed: 19, lump: 0.24, frequency: 1.8, ridges: 0.1, cuts: 6, cutDepth: 0.6, squash: [ 1.3, 0.75, 1 ], bottom: - 0.45 },
	{ seed: 20, lump: 0.32, frequency: 0.8, ridges: 0.07, cuts: 4, cutDepth: 0.7, squash: [ 1.2, 0.85, 1.1 ], bottom: - 0.55 },
	// two slabs: ledge stone and river flags, split along their bedding and broken square at the edges
	{ seed: 31, lump: 0.1, frequency: 1.3, ridges: 0.05, cuts: 6, cutDepth: 0.64, squash: [ 1.35, 0.5, 1 ], bottom: - 0.6, bedding: 0.3 },
	{ seed: 32, lump: 0.08, frequency: 1.7, ridges: 0.07, cuts: 8, cutDepth: 0.58, squash: [ 1.2, 0.5, 0.82 ], bottom: - 0.6, bedding: 0.42 },
];
export const ROCK_KINDS = ROCK_SHAPES.length;
export const ROCK_BIG = 9; // the heaviest: only for the big ones, where its detail shows
export const ROCK_SLABS = [ 10, 11 ];
export const STONE_KINDS = [ 0, 2, 4, 6 ]; // the loose stones' shapes
// One kind of rock: positions, normals, occlusion, faces, and how high it stands at its middle (top).
function sculpt( shape, detail ) {
	const noise = new Noise3( shape.seed * 13 + 5 ), random = rng( shape.seed * 101 + 7 );
	const offset = [ random() * 50, random() * 50, random() * 50 ];
	const planes = [];
	for ( let i = 0; i < shape.cuts; i ++ ) planes.push( { n: unit( [ random() - 0.5, ( random() - 0.3 ) * ( shape.bedding ? 0.25 : 0.9 ), random() - 0.5 ] ), d: shape.cutDepth + random() * 0.18 } );
	if ( shape.bedding ) {
		// the bedding planes a slab split along: nearly level, a little out of true with each other
		planes.push( { n: unit( [ ( random() - 0.5 ) * 0.14, 1, ( random() - 0.5 ) * 0.14 ] ), d: shape.bedding } );
		planes.push( { n: unit( [ ( random() - 0.5 ) * 0.14, - 1, ( random() - 0.5 ) * 0.14 ] ), d: shape.bedding } );
	}
	const { position, index } = icosphere( detail ), f = shape.frequency;
	const floor = shape.bottom * shape.squash[ 1 ] * 1.6;
	for ( let o = 0; o < position.length; o += 3 ) {
		let v = [ position[ o ], position[ o + 1 ], position[ o + 2 ] ];
		const x = v[ 0 ] * f + offset[ 0 ], y = v[ 1 ] * f + offset[ 1 ], z = v[ 2 ] * f + offset[ 2 ];
		let r = 1 + noise.fbm( x, y, z, 5 ) * shape.lump * 2;
		// creases: ridged noise cut into the surface
		const crease = 1 - Math.abs( noise.noise( x * 3.1 + 9, y * 3.1, z * 3.1 ) * 1.6 );
		r -= Math.pow( Math.max( 0, crease ), 6 ) * shape.ridges;
		// fine pitting
		r += noise.fbm( x * 6, y * 6, z * 6, 3 ) * 0.025;
		v = mul( v, r );
		// fractures: anything past a plane is pushed back toward it, leaving flat, slightly worn faces
		for ( const plane of planes ) {
			const over = dot( v, plane.n ) - plane.d;
			if ( over > 0 ) v = sub( v, mul( plane.n, over * 0.92 ) );
		}
		v = [ v[ 0 ] * shape.squash[ 0 ], v[ 1 ] * shape.squash[ 1 ], v[ 2 ] * shape.squash[ 2 ] ];
		// a flattened, softly rounded underside where it beds into the ground
		if ( v[ 1 ] < floor ) v[ 1 ] = floor + ( v[ 1 ] - floor ) * 0.25;
		position[ o ] = v[ 0 ];
		position[ o + 1 ] = v[ 1 ];
		position[ o + 2 ] = v[ 2 ];
	}
	// standing on y = 0, centred, one unit at its largest
	const lo = [ Infinity, Infinity, Infinity ], hi = [ - Infinity, - Infinity, - Infinity ];
	for ( let o = 0; o < position.length; o += 3 ) for ( let k = 0; k < 3; k ++ ) {
		lo[ k ] = Math.min( lo[ k ], position[ o + k ] );
		hi[ k ] = Math.max( hi[ k ], position[ o + k ] );
	}
	const largest = Math.max( hi[ 0 ] - lo[ 0 ], hi[ 1 ] - lo[ 1 ], hi[ 2 ] - lo[ 2 ] );
	let top = 0, nearest = Infinity;
	for ( let o = 0; o < position.length; o += 3 ) {
		position[ o ] = ( position[ o ] - ( lo[ 0 ] + hi[ 0 ] ) / 2 ) / largest;
		position[ o + 1 ] = ( position[ o + 1 ] - lo[ 1 ] ) / largest;
		position[ o + 2 ] = ( position[ o + 2 ] - ( lo[ 2 ] + hi[ 2 ] ) / 2 ) / largest;
		const off = Math.hypot( position[ o ], position[ o + 2 ] );
		if ( position[ o + 1 ] > 0.1 && off < nearest ) {
			nearest = off;
			top = position[ o + 1 ];
		}
	}
	const normal = smoothNormals( position, index );
	return { position, normal, ao: stoneOcclusion( position, normal, index, ( hi[ 1 ] - lo[ 1 ] ) / largest ), index, top };
}
function asLayer( shape, capacity ) {
	return { ...instanced( ( g ) => {
		g.setAttribute( 'position', new Float32BufferAttribute( shape.position, 3 ) );
		g.setAttribute( 'normal', new Float32BufferAttribute( shape.normal, 3 ) );
		g.setAttribute( 'ao', new Float32BufferAttribute( shape.ao, 1 ) );
		g.setIndex( Array.from( shape.index ) );
	}, capacity ), top: shape.top || 0, triangles: shape.index.length / 3 };
}
// kind: which of ROCK_SHAPES. detail: how finely it is cut (2: 180 faces, 3: 320, 4: 500, 5: 720).
export const sculptRock = ( kind, detail ) => sculpt( ROCK_SHAPES[ kind ], detail );
export const buildRock = ( kind, detail, capacity ) => asLayer( sculptRock( kind, detail ), capacity );
// A pebble: a lumpy low ball about the origin, a unit in radius (detail 1: 80 faces, 0: 20).
export function sculptPebble( detail ) {
	const { position, index } = icosphere( detail );
	for ( let o = 0; o < position.length; o += 3 ) {
		const x = position[ o ], y = position[ o + 1 ], z = position[ o + 2 ];
		const bump = 1 + 0.12 * Math.sin( x * 3.1 + 1 ) * Math.sin( y * 2.7 ) + 0.08 * Math.sin( z * 5.3 + x * 2 );
		position[ o ] = x * bump;
		position[ o + 1 ] = y * bump * 0.75;
		position[ o + 2 ] = z * bump;
	}
	const normal = smoothNormals( position, index ), ao = new Float32Array( position.length / 3 );
	for ( let i = 0; i < ao.length; i ++ ) ao[ i ] = 0.5 + 0.5 * sstep( - 0.55, 0.3, position[ i * 3 + 1 ] );
	return { position, normal, ao, index, top: 0.75 };
}
export const buildPebble = ( detail, capacity ) => asLayer( sculptPebble( detail ), capacity );
// Points, normals, occlusion and faces gathered one tube at a time.
class Wood {
	constructor() {
		this.position = [];
		this.normal = [];
		this.ao = [];
		this.index = [];
	}
	get count() {
		return this.position.length / 3;
	}
	vert( p, n, ao ) {
		this.position.push( p[ 0 ], p[ 1 ], p[ 2 ] );
		this.normal.push( n[ 0 ], n[ 1 ], n[ 2 ] );
		this.ao.push( ao );
		return this.count - 1;
	}
	// A limb through points, round in section and carried along without twisting. rads: its radius at each point.
	// shape( i, angle ) scales the radius round the section; shade( i, angle, n ) is its occlusion. Returns each ring's
	// centre and the two directions across it, for whatever is to grow from it or close it.
	limb( pts, rads, sides, shape = () => 1, shade = () => 1 ) {
		const first = this.count, frames = [];
		let a = null;
		for ( let i = 0; i < pts.length; i ++ ) {
			const T = unit( sub( pts[ Math.min( i + 1, pts.length - 1 ) ], pts[ Math.max( i - 1, 0 ) ] ) );
			if ( ! a ) a = unit( cross( Math.abs( T[ 1 ] ) > 0.9 ? [ 1, 0, 0 ] : [ 0, 1, 0 ], T ) );
			else a = unit( sub( a, mul( T, dot( a, T ) ) ) );
			const b = cross( T, a );
			frames.push( { c: pts[ i ], a, b, T } );
			for ( let s = 0; s <= sides; s ++ ) {
				const g = s / sides * TAU, n = add( mul( a, Math.cos( g ) ), mul( b, Math.sin( g ) ) );
				this.vert( add( pts[ i ], mul( n, rads[ i ] * shape( i, g ) ) ), n, shade( i, g, n ) );
			}
		}
		for ( let i = 0; i < pts.length - 1; i ++ ) for ( let s = 0; s < sides; s ++ ) {
			const p = first + i * ( sides + 1 ) + s, q = p + sides + 1;
			this.index.push( p, p + 1, q, p + 1, q + 1, q );
		}
		return { first, frames, sides };
	}
	// The broken end of a limb: its last ring again, splintered, drawn in to a hollow middle. end: 0 the first ring, 1 the last.
	snap( made, end, rad, random, jag = 0.5 ) {
		const { frames, sides } = made, fr = frames[ end ? frames.length - 1 : 0 ], out = mul( fr.T, end ? 1 : - 1 );
		const ring = [];
		for ( let s = 0; s < sides; s ++ ) {
			const g = s / sides * TAU, n = add( mul( fr.a, Math.cos( g ) ), mul( fr.b, Math.sin( g ) ) );
			ring.push( this.vert( add( add( fr.c, mul( n, rad * 0.94 ) ), mul( out, ( random() - 0.3 ) * rad * jag ) ), unit( add( out, mul( n, 0.35 ) ) ), 0.62 ) );
		}
		const middle = this.vert( add( fr.c, mul( out, - rad * 0.3 * jag ) ), out, 0.4 );
		for ( let s = 0; s < sides; s ++ ) {
			const p = ring[ s ], q = ring[ ( s + 1 ) % sides ];
			if ( end ) this.index.push( middle, p, q );
			else this.index.push( middle, q, p );
		}
	}
}
const woodLayer = ( w, capacity ) => asLayer( { position: w.position, normal: w.normal, ao: w.ao, index: w.index }, capacity );
// A sunken trunk lying along z: LOG_REST long and a unit thick. Flared at the butt, tapering, swollen where its
// branches left it, sagging a little, the stubs of three branches still on it, broken off at both ends.
export function sculptLog( fine = true ) {
	const w = new Wood(), random = rng( 5151 );
	const sides = fine ? 11 : 7, segs = fine ? 18 : 9;
	const pts = [], rads = [];
	for ( let i = 0; i <= segs; i ++ ) {
		const t = i / segs;
		pts.push( [ 0.2 * Math.sin( t * 4.1 + 0.6 ), 0.09 * Math.sin( t * 6.3 ), ( t - 0.5 ) * LOG_REST ] );
		rads.push( 0.5 * ( 1 - 0.26 * t ) * ( 1 + 0.07 * Math.sin( t * 17 + 1.3 ) + 0.035 * Math.sin( t * 43 ) ) * ( 1 + 0.3 * Math.exp( - t * 8 ) ) );
	}
	const made = w.limb( pts, rads, sides,
		( i, g ) => 1 + 0.085 * Math.sin( g * 3 + i * 0.5 ) + 0.05 * Math.sin( g * 5 - i * 1.1 + 1 ),
		// darker along its underside, where it lies on the bed, and toward its ends
		( i, g, n ) => ( 0.55 + 0.45 * sstep( - 0.9, 0.25, n[ 1 ] ) ) * ( 0.82 + 0.18 * Math.sin( Math.PI * i / segs ) ) );
	w.snap( made, 0, rads[ 0 ], random, 0.7 );
	w.snap( made, 1, rads[ segs ], random, 0.9 );
	// stubs: where a branch broke off, standing out of the upper side
	for ( const [ t, g, reach ] of [ [ 0.3, 1.2, 0.95 ], [ 0.56, 2.3, 1.25 ], [ 0.78, 0.7, 0.8 ] ] ) {
		const i = Math.round( t * segs ), fr = made.frames[ i ], r0 = rads[ i ];
		const out = unit( add( add( mul( fr.a, Math.cos( g ) ), mul( fr.b, Math.sin( g ) ) ), mul( fr.T, 0.22 ) ) );
		const from = add( fr.c, mul( out, r0 * 0.7 ) ), n = fine ? 3 : 2, sp = [], sr = [];
		for ( let k = 0; k <= n; k ++ ) {
			sp.push( add( from, mul( out, reach * r0 * 2 * k / n ) ) );
			sr.push( r0 * ( 0.3 - 0.11 * k / n ) );
		}
		const stub = w.limb( sp, sr, fine ? 6 : 5, () => 1, ( k ) => 0.6 + 0.4 * k / n );
		w.snap( stub, 1, sr[ n ], random, 1.1 );
	}
	return w;
}
export const buildLog = ( capacity, fine = true ) => woodLayer( sculptLog( fine ), capacity );
// A snag: a forked limb LOG_REST long with its side branches still on it, lying as it sank.
export function sculptSnag( fine = true ) {
	const w = new Wood(), random = rng( 6262 );
	const sides = fine ? 7 : 5, segs = fine ? 12 : 7;
	const stem = [], rads = [];
	for ( let i = 0; i <= segs; i ++ ) {
		const t = i / segs;
		stem.push( [ 0.55 * Math.sin( t * 2.6 + 0.4 ), 0.18 + 0.5 * t * t + 0.12 * Math.sin( t * 7 ), ( t - 0.5 ) * LOG_REST ] );
		rads.push( 0.36 * ( 1 - 0.8 * Math.pow( t, 1.3 ) ) + 0.03 );
	}
	const under = ( i, g, n ) => 0.6 + 0.4 * sstep( - 0.9, 0.3, n[ 1 ] );
	const made = w.limb( stem, rads, sides, ( i, g ) => 1 + 0.08 * Math.sin( g * 3 + i ), under );
	w.snap( made, 0, rads[ 0 ], random, 0.9 );
	w.snap( made, 1, rads[ segs ], random, 0.6 );
	// side branches: out and a little up, bending back along the limb, each drawn to a broken point
	const branches = fine ? 6 : 4;
	for ( let k = 0; k < branches; k ++ ) {
		const t = 0.16 + 0.68 * ( k + random() * 0.6 ) / branches, i = Math.min( segs - 1, Math.round( t * segs ) ), fr = made.frames[ i ];
		const g = ( k % 2 ? 0.25 : 2.9 ) + ( random() - 0.5 ) * 1.1, r0 = rads[ i ] * ( 0.5 + random() * 0.2 ), reach = 1.6 + random() * 2.2;
		const out = unit( add( add( mul( fr.a, Math.cos( g ) ), mul( fr.b, Math.sin( g ) * 0.8 + 0.25 ) ), mul( fr.T, 0.45 ) ) );
		const bend = unit( add( mul( fr.T, 0.7 ), [ 0, 0.25 + random() * 0.3, 0 ] ) );
		const n = fine ? 5 : 3, bp = [], br = [];
		for ( let j = 0; j <= n; j ++ ) {
			const u = j / n;
			bp.push( add( add( fr.c, mul( out, reach * u ) ), mul( bend, reach * 0.45 * u * u ) ) );
			br.push( r0 * ( 1 - 0.82 * u ) + 0.012 );
		}
		const branch = w.limb( bp, br, fine ? 5 : 4, () => 1, under );
		w.snap( branch, 1, br[ n ], random, 0.8 );
		if ( ! fine || k % 2 ) continue;
		// a twig off the branch
		const at = 2 + Math.floor( random() * 2 ), bf = branch.frames[ at ], tw = unit( add( mul( bf.a, random() - 0.5 ), add( mul( bf.b, 0.6 + random() * 0.4 ), mul( bf.T, 0.6 ) ) ) );
		const len = reach * ( 0.3 + random() * 0.25 );
		w.limb( [ bf.c, add( bf.c, mul( tw, len * 0.5 ) ), add( bf.c, add( mul( tw, len ), [ 0, len * 0.12, 0 ] ) ) ], [ br[ at ] * 0.55, br[ at ] * 0.35, 0.008 ], 4, () => 1, under );
	}
	return w;
}
export const buildSnag = ( capacity, fine = true ) => woodLayer( sculptSnag( fine ), capacity );
// A tuft: blades from one point, curving over (kelp3's tuftShape). A unit tall at most. `ao` here is how far up
// its blade each point is: the swell bends a blade by the square of it.
export function sculptTuft( blades, seed, wide, segs = 3 ) {
	const random = rng( seed ), position = [], normal = [], ao = [], index = [];
	for ( let b = 0; b < blades; b ++ ) {
		const a = random() * TAU, tall = 0.5 + random() * 0.5, lean = 0.15 + random() * 0.35, first = position.length / 3;
		const ca = Math.cos( a ), sa = Math.sin( a );
		for ( let i = 0; i <= segs; i ++ ) {
			const u = i / segs, half = wide * ( 1 - u * 0.8 ), x = ca * lean * u * u, z = sa * lean * u * u;
			// the blade's face looks out along the way it leans, tipping up as it curves over
			const n = unit( [ ca * tall, - 2 * lean * u, sa * tall ] );
			position.push( x - sa * half, tall * u, z + ca * half, x + sa * half, tall * u, z - ca * half );
			normal.push( n[ 0 ], n[ 1 ], n[ 2 ], n[ 0 ], n[ 1 ], n[ 2 ] );
			ao.push( u, u );
			if ( i < segs ) index.push( first + i * 2, first + i * 2 + 1, first + i * 2 + 2, first + i * 2 + 1, first + i * 2 + 3, first + i * 2 + 2 );
		}
	}
	return { position, normal, ao, index, top: 1 };
}
export const buildTuft = ( blades, seed, wide, capacity, segs = 3 ) => asLayer( sculptTuft( blades, seed, wide, segs ), capacity );
