// Where the fresh-water plants stand and what lies on the bed among them: grown square by square round the eye, on the bed the island
// already has, under the water the island already has. Nothing is loaded and nothing is stored: every square of
// bed gives the same growth every time it is come back to, from its own place in the world.
//
// What grows, and how long, comes from the water over each spot (the surface is sea level; the bed is the
// terrain) and from which kind of water it is:
//
//   lake      kelp from 1.7 m down: about half the stipes are longer than the water is deep and lie along the
//             surface as a canopy, the rest stop anywhere on the way up; in water over 7.5 m none reach the top.
//             Short pondweed on the shelf, lilies whose stems are exactly as long as the water is deep, reeds
//             at the margin.
//   river     ribbon weed, up to one and a half times the depth, laid over by the current and trailing along the
//             top in the shallows; a little kelp in the pools.
//   wetland   short dark weed that stays under the surface, lilies, thick reeds.
//
// The furniture of the bed - outcrops of rock, ledges of slab, loose stones, pebbles, mussels, sunken wood, and
// the moss and tufts among them - is the kelp forest's floor (kelp3), sculpted in BedProps.js and set out by
// BedScatter.js.
//
// Each plant is sixteen floats (WeedGeometry.RECORD): root x y z + length | turn, phase, the height of the surface
// over the root, size | the current past it (x, z) and its own lean (x, z) | colour.
import { Mesh } from '../engine/index.js';
import { G } from '../core/Globals.js';
import { LAYERS } from '../core/SceneRenderer.js';
import { KELP_MAX, RECORD, rng, buildKelp, buildRibbons, buildLily } from './WeedGeometry.js';
import { ROCK_BIG, STONE_KINDS, buildRock, buildPebble, buildLog, buildSnag, buildTuft } from './BedProps.js';
import { furnishCell, ROCK_KEYS, STONE_KEYS, TUFT_KEYS, PROP_KEYS } from './BedScatter.js';
import { createWeedMaterials } from './WeedMaterial.js';
import { SWELL_SHARE, updateWeedParams } from './WeedMotion.js';
export const CELL = 8; // metres to a square of bed
export const ENV_OF = [ - 1, - 1, 0, 1, 1, 2, 1 ]; // the generator's body code -> 0 lake, 1 river, 2 wetland
const TAU = Math.PI * 2;
const EMPTY = { empty: true };
// the layers a square's growth goes into just as it is
const PLAIN = [ 'lily', 'reed', ...STONE_KEYS, 'log', 'snag' ];
// How far out things are planted, how near the finely made ones are used, how thickly, and how finely the rocks
// are cut (the rounded kinds, then the blocks and the boulder): by quality. Every rock is made twice over, as the
// kelp is: as finely as that within nearRock of the eye, and in a light cut of a quarter of the faces beyond it
// (as the kelp forest drew its far stones). Caps are instances to a layer; rock and stone are to each kind of them.
export const TIERS = {
	high: { radius: 64, nearKelp: 16, nearRibbon: 20, nearPebble: 14, farPebble: 34, nearRock: 26, thick: 1, rockDetail: [ 3, 5 ], fineWood: true,
		cap: { kelpNear: 1200, kelpFar: 7000, ribbonNear: 2700, ribbonFar: 11500, lily: 1500, reed: 7200, rock: 260, stone: 400, pebbleNear: 1600, pebbleFar: 6000, shell: 900, log: 300, snag: 300, tuftBroad: 750, tuftFine: 1600, tuftMoss: 2600 } },
	balanced: { radius: 52, nearKelp: 13, nearRibbon: 16, nearPebble: 12, farPebble: 30, nearRock: 20, thick: 0.9, rockDetail: [ 3, 4 ], fineWood: true,
		cap: { kelpNear: 750, kelpFar: 4800, ribbonNear: 1850, ribbonFar: 8400, lily: 1050, reed: 5000, rock: 180, stone: 300, pebbleNear: 1200, pebbleFar: 4500, shell: 700, log: 220, snag: 220, tuftBroad: 560, tuftFine: 1200, tuftMoss: 1800 } },
	light: { radius: 36, nearKelp: 13, nearRibbon: 13, nearPebble: 9, farPebble: 24, nearRock: 14, thick: 0.7, rockDetail: [ 2, 3 ], fineWood: false,
		cap: { kelpNear: 380, kelpFar: 1950, ribbonNear: 700, ribbonFar: 4000, lily: 550, reed: 2400, rock: 90, stone: 150, pebbleNear: 600, pebbleFar: 2000, shell: 350, log: 110, snag: 110, tuftBroad: 280, tuftFine: 560, tuftMoss: 780 } },
};
// the blade colours of the three waters (lake, river, wetland). The dive's kelp forest had #84902e, #62882a and
// #6c6c28; these are the same hues a little more golden and less pure, as fresh water takes the red out of the
// light they are seen by far faster than that scene's water did.
const BLADE = [ [ 0.25, 0.25, 0.05 ], [ 0.15, 0.225, 0.045 ], [ 0.18, 0.15, 0.04 ] ];
const PAD = [ 0.045, 0.13, 0.02 ], REED = [ 0.1, 0.2, 0.04 ];
const sstep = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };
function hash2( x, z, s ) {
	let h = Math.imul( x | 0, 374761393 ) ^ Math.imul( z | 0, 668265263 ) ^ Math.imul( s | 0, 1442695041 );
	h = Math.imul( h ^ h >>> 13, 1274126177 );
	return ( ( h ^ h >>> 16 ) >>> 0 ) / 4294967296;
}
// smooth noise of the world's own coordinates in 0..1: the patches things grow in
function vnoise( x, z, s ) {
	const xi = Math.floor( x ), zi = Math.floor( z ), tx = x - xi, tz = z - zi;
	const sx = tx * tx * ( 3 - 2 * tx ), sz = tz * tz * ( 3 - 2 * tz );
	const a = hash2( xi, zi, s ), b = hash2( xi + 1, zi, s ), c = hash2( xi, zi + 1, s ), d = hash2( xi + 1, zi + 1, s );
	return ( a + ( b - a ) * sx ) * ( 1 - sz ) + ( c + ( d - c ) * sx ) * sz;
}
// one square's growth of one kind, moved to where the square lies in the window and added to a layer
function put( layer, src, bx, bz ) {
	if ( ! src ) return true;
	const count = src.length / RECORD;
	if ( layer.n + count > layer.capacity ) return false;
	const dst = layer.data, o = layer.n * RECORD;
	dst.set( src, o );
	for ( let i = 0; i < count; i ++ ) {
		dst[ o + i * RECORD ] += bx;
		dst[ o + i * RECORD + 2 ] += bz;
	}
	layer.n += count;
	return true;
}
export class Growth {
	// data: the terrain window (heightAt, fBody, seagrass, res / texel / origin, offsetX / offsetZ).
	// riverFlow( vx, vz ) -> [ x, z ] | null: the way a river runs at a place in the world, where that is known.
	constructor( { scene, data, quality = 'balanced', riverFlow = null } ) {
		this.data = data;
		this.riverFlow = riverFlow;
		this.tier = TIERS[ quality ] || TIERS.balanced;
		this.cells = new Map();
		this.queue = [];
		this.dirty = true;
		this.ccx = NaN;
		this.ccz = NaN;
		this.tick = 0;
		const { params, plants, props, tufts } = createWeedMaterials();
		this.params = params;
		this.materials = { plants, props, tufts };
		params.fields.fadeNear.value = this.tier.radius - 7;
		params.fields.fadeFar.value = this.tier.radius - 1;
		const c = this.tier.cap;
		this.layers = {};
		const layer = ( key, built, material, species ) => {
			const mesh = new Mesh( built.geometry, material );
			mesh.name = 'freshwater ' + key;
			mesh.frustumCulled = false; // its instances go wherever the eye does
			mesh.castShadow = false;
			mesh.receiveShadow = true;
			mesh.staticVelocity = true;
			mesh.drawParams = [ species, 0, 0 ];
			mesh.visible = false;
			mesh.layers.set( LAYERS.OPAQUE );
			scene.add( mesh );
			this.layers[ key ] = { ...built, mesh, n: 0 };
		};
		// the same plants twice over: finely made for those close by, coarsely for those out in the haze
		layer( 'kelpNear', buildKelp( true, c.kelpNear ), plants, 0 );
		layer( 'kelpFar', buildKelp( false, c.kelpFar ), plants, 0 );
		layer( 'ribbonNear', buildRibbons( { blades: 7, segs: 8, across: 2, width: 0.024, splay: 0.32, seed: 311 }, c.ribbonNear ), plants, 1 );
		layer( 'ribbonFar', buildRibbons( { blades: 5, segs: 4, across: 1, width: 0.042, splay: 0.36, seed: 312, fold: 0 }, c.ribbonFar ), plants, 1 );
		layer( 'lily', buildLily( c.lily ), plants, 2 );
		layer( 'reed', buildRibbons( { blades: 12, segs: 4, across: 1, width: 0.011, splay: 1.6, seed: 313, fold: 0 }, c.reed ), plants, 3 );
		// the furniture of the bed (BedProps.js): every kind of rock, the loose stones, pebbles finely and coarsely
		// cut, mussels, sunken trunks and snags (the last number is what PropMaterial.js draws: stone, wood, shell)
		const cut = this.tier.rockDetail;
		ROCK_KEYS.forEach( ( key, kind ) => {
			const heavy = kind >= 7 && kind <= ROCK_BIG;
			layer( key, buildRock( kind, heavy ? cut[ 1 ] : cut[ 0 ], c.rock ), props, 0 );
			layer( key + 'Far', buildRock( kind, heavy ? 2 : 1, c.rock ), props, 0 );
		} );
		STONE_KEYS.forEach( ( key, i ) => layer( key, buildRock( STONE_KINDS[ i ], 1, c.stone ), props, 0 ) );
		layer( 'pebbleNear', buildPebble( 1, c.pebbleNear ), props, 0 );
		layer( 'pebbleFar', buildPebble( 0, c.pebbleFar ), props, 0 );
		layer( 'shell', buildPebble( 1, c.shell ), props, 2 );
		layer( 'log', buildLog( c.log, this.tier.fineWood ), props, 1 );
		layer( 'snag', buildSnag( c.snag, this.tier.fineWood ), props, 1 );
		// and what grows among it: broad weed tufts, fine grass, short moss
		layer( 'tuftBroad', buildTuft( 6, 41, 0.045, c.tuftBroad ), tufts, 0 );
		layer( 'tuftFine', buildTuft( 7, 53, 0.022, c.tuftFine ), tufts, 0 );
		layer( 'tuftMoss', buildTuft( 5, 59, 0.02, c.tuftMoss ), tufts, 0 );
		// how high each kind of rock stands at its middle, for what grows on its crown
		this.tops = ROCK_KEYS.map( ( key ) => this.layers[ key ].top );
		// tufts are small: they are let go (PropMaterial.js) well inside where everything else is
		this.tuftReach = params.fields.fadeNear.value * 0.8 + CELL;
	}
	// which fresh water lies over a point of the window (0 lake, 1 river, 2 wetland), or -1 for land and sea
	envAt( lx, lz ) {
		const d = this.data;
		const i = Math.floor( ( lx - d.origin ) / d.texel ), j = Math.floor( ( lz - d.origin ) / d.texel );
		if ( i < 0 || j < 0 || i >= d.res || j >= d.res ) return - 1;
		const e = ENV_OF[ d.fBody[ j * d.res + i ] ];
		return e === undefined ? - 1 : e;
	}
	// how much weed the island's own generator put on the bed here (its meadow mask), 0..1
	coverAt( lx, lz ) {
		const d = this.data;
		if ( ! d.seagrass ) return 0.5;
		const i = Math.floor( ( lx - d.origin ) / d.texel ), j = Math.floor( ( lz - d.origin ) / d.texel );
		if ( i < 0 || j < 0 || i >= d.res || j >= d.res ) return 0;
		return d.seagrass[ j * d.res + i ] / 255;
	}
	// the way the water runs past a place and how hard, as one vector: a river runs, a lake drifts with the wind,
	// a marsh all but stands
	flowAt( vx, vz, env ) {
		if ( env === 1 ) {
			const f = this.riverFlow ? this.riverFlow( vx, vz ) : null;
			const m = f ? Math.hypot( f[ 0 ], f[ 1 ] ) : 0;
			if ( m > 0.02 ) {
				const k = ( 0.6 + 0.4 * Math.min( 1, m ) ) / m;
				return [ f[ 0 ] * k, f[ 1 ] * k ];
			}
			const a = vnoise( vx / 90, vz / 90, 5 ) * TAU * 2;
			return [ Math.cos( a ) * 0.4, Math.sin( a ) * 0.4 ];
		}
		if ( env === 0 ) {
			const w = G.windDir.value;
			return [ w.x * 0.13, w.y * 0.13 ];
		}
		const a = vnoise( vx / 40, vz / 40, 7 ) * TAU * 2;
		return [ Math.cos( a ) * 0.04, Math.sin( a ) * 0.04 ];
	}
	// Everything that grows and lies on one square of bed. cx, cz: the square's place in the world, in squares.
	generate( cx, cz ) {
		const d = this.data, q = this.tier.thick;
		const ox = cx * CELL - d.offsetX, oz = cz * CELL - d.offsetZ; // its corner, in the window's own coordinates
		let wet = false;
		for ( let j = 0; j <= 2 && ! wet; j ++ ) for ( let i = 0; i <= 2; i ++ ) if ( this.envAt( ox + i * CELL / 2, oz + j * CELL / 2 ) >= 0 ) { wet = true; break; }
		if ( ! wet ) return EMPTY;
		const rand = rng( ( Math.imul( cx, 73856093 ) ^ Math.imul( cz, 19349663 ) ^ 0x5f3759df ) >>> 0 );
		const vx0 = cx * CELL, vz0 = cz * CELL;
		const out = { kelp: [], ribbon: [], lily: [], reed: [] };
		for ( const k of PROP_KEYS ) out[ k ] = [];
		const stands = []; // where kelp is rooted: x, z, the bed, the water, its depth
		const flows = [];
		const flowOf = ( env ) => flows[ env ] || ( flows[ env ] = this.flowAt( vx0 + CELL / 2, vz0 + CELL / 2, env ) );
		const wind = G.windDir.value;
		// places tried on a jittered lattice of a given pitch: each is given the bed under it and the water over it
		const scatter = ( pitch, visit ) => {
			for ( let gz = 0; gz < CELL - 1e-6; gz += pitch ) for ( let gx = 0; gx < CELL - 1e-6; gx += pitch ) {
				const rx = Math.min( CELL, gx + rand() * pitch ), rz = Math.min( CELL, gz + rand() * pitch );
				const env = this.envAt( ox + rx, oz + rz );
				if ( env < 0 ) continue;
				const h = d.heightAt( ox + rx, oz + rz );
				visit( env, rx, rz, h, - h, vx0 + rx, vz0 + rz );
			}
		};
		// ---- kelp: in stands, several stipes to a holdfast; open groves and clearings so the beds breathe
		scatter( 2.65, ( env, rx, rz, h, depth, vx, vz ) => {
			if ( depth < [ 1.7, 1.5, 1.0 ][ env ] || depth > [ 17, 7, 4.5 ][ env ] ) return;
			const lx = ox + rx, lz = oz + rz;
			const patch = vnoise( vx / 15, vz / 15, 11 ) + ( this.coverAt( lx, lz ) - 0.42 ) * 0.22;
			if ( patch < [ 0.41, 0.52, 0.56 ][ env ] || rand() > 0.38 + q * 0.42 ) return;
			// not on a bank too steep to hold
			if ( Math.abs( d.heightAt( lx + 1.5, lz ) - d.heightAt( lx - 1.5, lz ) ) + Math.abs( d.heightAt( lx, lz + 1.5 ) - d.heightAt( lx, lz - 1.5 ) ) > 3.2 ) return;
			const stems = env === 0 ? 2 + Math.floor( rand() * 2.6 * ( depth > 8 ? 0.5 : 1 ) ) : 1 + Math.floor( rand() * ( env === 1 ? 2.1 : 1.7 ) );
			const flow = flowOf( env ), tone = 0.8 + rand() * 0.4, c = BLADE[ env ];
			stands.push( rx, rz, h, env, depth );
			for ( let s = 0; s < stems; s ++ ) {
				const a = rand() * TAU, bent = 0.06 + rand() * 0.2, t = tone * ( 0.9 + rand() * 0.2 );
				// as long as the water is deep: some reach the top and lie along it, the rest are young and stop on the way
				let L;
				if ( env === 0 ) L = depth <= 7.5 && rand() < 0.52 ? depth * ( 1.12 + rand() * 0.42 ) : depth * ( 0.28 + rand() * 0.6 );
				else if ( env === 1 ) L = depth * ( 0.6 + rand() * 0.55 );
				else L = depth * ( 0.45 + rand() * 0.45 );
				out.kelp.push( rx + Math.cos( a ) * 0.1, h - 0.04, rz + Math.sin( a ) * 0.1, Math.min( L, KELP_MAX - 0.3 ),
					rand() * TAU, rand() * TAU, depth + 0.04, 0.9 + rand() * 0.35,
					flow[ 0 ], flow[ 1 ], Math.cos( a ) * bent, Math.sin( a ) * bent,
					c[ 0 ] * t, c[ 1 ] * t, c[ 2 ] * t, SWELL_SHARE[ env ] );
			}
		} );
		// ---- ribbon weed and pondweed: meadows (thinned slightly for natural clearings)
		scatter( q < 0.7 ? 1.22 : 0.96, ( env, rx, rz, h, depth, vx, vz ) => {
			if ( depth < [ 0.3, 0.2, 0.15 ][ env ] || depth > [ 7, 4.5, 3 ][ env ] ) return;
			const patch = vnoise( vx / 7, vz / 7, 23 ) * 0.7 + vnoise( vx / 21, vz / 21, 29 ) * 0.3 + ( this.coverAt( ox + rx, oz + rz ) - 0.42 ) * 0.25;
			const p = sstep( [ 0.42, 0.38, 0.41 ][ env ], [ 0.58, 0.53, 0.55 ][ env ], patch ) * [ 0.62, 0.72, 0.54 ][ env ] * ( env === 0 ? 1 - sstep( 5.5, 7, depth ) : 1 );
			if ( rand() > p ) return;
			let L;
			if ( env === 1 ) L = Math.min( depth * ( 0.9 + rand() * 0.8 ), 2.5 + rand() * 0.7 ); // longer than the water is deep: it trails
			else if ( env === 0 ) L = Math.min( depth * ( 0.45 + rand() * 0.5 ), 1.0 + rand() * 0.9 );
			else L = Math.min( depth * ( 0.6 + rand() * 0.55 ), 0.85 + rand() * 0.5 );
			if ( L < 0.12 ) return;
			const flow = flowOf( env ), c = BLADE[ env ], t = ( 0.75 + rand() * 0.45 ) * [ 1.15, 1.2, 0.8 ][ env ];
			out.ribbon.push( rx, h - 0.03, rz, L,
				rand() * TAU, rand() * TAU, depth + 0.03, [ 1.5, 1.0, 1.2 ][ env ] * ( 0.8 + rand() * 0.4 ),
				flow[ 0 ], flow[ 1 ], ( rand() - 0.5 ) * 0.1, ( rand() - 0.5 ) * 0.1,
				c[ 0 ] * t, c[ 1 ] * t * 1.05, c[ 2 ] * t, SWELL_SHARE[ env ] );
		} );
		// ---- lilies: still shallows only, every stem as long as the water is deep
		scatter( 2.4, ( env, rx, rz, h, depth, vx, vz ) => {
			if ( env === 1 || depth < 0.2 || depth > [ 2.6, 0, 2.2 ][ env ] ) return;
			if ( vnoise( vx / 11 + 31, vz / 11 - 17, 37 ) < 0.54 || rand() > 0.75 * q + 0.2 ) return;
			const flow = flowOf( env ), t = 0.75 + rand() * 0.5;
			out.lily.push( rx, h - 0.03, rz, depth + 0.03,
				rand() * TAU, rand() * TAU, depth + 0.03, 0.8 + rand() * 0.6,
				flow[ 0 ] * 0.3, flow[ 1 ] * 0.3, ( rand() - 0.5 ) * 0.08, ( rand() - 0.5 ) * 0.08,
				PAD[ 0 ] * t, PAD[ 1 ] * t, PAD[ 2 ] * t, SWELL_SHARE[ env ] * 0.5 );
		} );
		// ---- reeds: rooted in the margin, standing a metre or two out of the water, moved by the wind
		scatter( q < 0.7 ? 1.1 : 0.75, ( env, rx, rz, h, depth, vx, vz ) => {
			if ( depth < 0.02 || depth > [ 0.42, 0.3, 0.75 ][ env ] ) return;
			const stand = vnoise( vx / 8 - 9, vz / 8 + 5, 43 );
			if ( rand() > sstep( [ 0.5, 0.56, 0.36 ][ env ], [ 0.68, 0.72, 0.56 ][ env ], stand ) * 0.85 ) return;
			const t = 0.75 + rand() * 0.5;
			out.reed.push( rx, h - 0.03, rz, depth + 0.9 + rand() * 1.3,
				rand() * TAU, rand() * TAU, 99, 0.85 + rand() * 0.4,
				wind.x * 0.3, wind.y * 0.3, ( rand() - 0.5 ) * 0.3, ( rand() - 0.5 ) * 0.3,
				REED[ 0 ] * t, REED[ 1 ] * t, REED[ 2 ] * t, 0 );
		} );
		// ---- the furniture of the bed, and what grows among it (BedScatter.js)
		furnishCell( {
			out, rand, scatter, flowOf, stands, thick: q, tops: this.tops,
			at: ( rx, rz ) => ( { env: this.envAt( ox + rx, oz + rz ), h: d.heightAt( ox + rx, oz + rz ) } ),
			noise: ( vx, vz, across, salt ) => vnoise( vx / across, vz / across, salt ),
		} );
		const cell = {};
		let any = false;
		for ( const k in out ) {
			cell[ k ] = out[ k ].length ? new Float32Array( out[ k ] ) : null;
			any = any || !! cell[ k ];
		}
		return any ? cell : EMPTY;
	}
	// Every frame: grow the squares newly come within reach (a few at a time, nearest first) and, when what is in
	// reach has changed, set out the instances again.
	update( camera ) {
		const d = this.data, t = this.tier;
		const vx = camera.position.x + d.offsetX, vz = camera.position.z + d.offsetZ;
		const ccx = Math.floor( vx / CELL ), ccz = Math.floor( vz / CELL );
		if ( ccx !== this.ccx || ccz !== this.ccz || d.offsetX !== this.ox || d.offsetZ !== this.oz ) {
			this.ccx = ccx;
			this.ccz = ccz;
			this.ox = d.offsetX;
			this.oz = d.offsetZ;
			this.dirty = true;
			const n = Math.ceil( ( t.radius + CELL ) / CELL );
			this.queue = [];
			for ( let dz = - n; dz <= n; dz ++ ) for ( let dx = - n; dx <= n; dx ++ ) {
				if ( Math.hypot( dx, dz ) * CELL > t.radius + CELL ) continue;
				if ( ! this.cells.has( ( ccx + dx ) + ',' + ( ccz + dz ) ) ) this.queue.push( [ ccx + dx, ccz + dz, dx * dx + dz * dz ] );
			}
			this.queue.sort( ( a, b ) => a[ 2 ] - b[ 2 ] );
			// squares long left behind are let go; they grow the same when come back to
			if ( this.cells.size > 900 ) for ( const key of this.cells.keys() ) {
				const [ x, z ] = key.split( ',' ).map( Number );
				if ( Math.abs( x - ccx ) > n + 4 || Math.abs( z - ccz ) > n + 4 ) this.cells.delete( key );
			}
		}
		const t0 = performance.now();
		while ( this.queue.length && performance.now() - t0 < 2.5 ) {
			const [ cx, cz ] = this.queue.shift();
			const cell = this.generate( cx, cz );
			this.cells.set( cx + ',' + cz, cell );
			if ( ! cell.empty ) this.dirty = true;
		}
		this.tick = ( this.tick + 1 ) % 4;
		if ( this.dirty && ( ! this.queue.length || this.tick === 0 ) ) this.rebuild( vx, vz );
	}
	// Every frame, whether or not anything can be grown: moves the water on (WeedMotion.js).
	animate( dt ) {
		updateWeedParams( this.params, G.time.value, dt, this.data );
	}
	rebuild( vx, vz ) {
		const d = this.data, t = this.tier, L = this.layers;
		this.dirty = false;
		const near = [];
		const n = Math.ceil( ( t.radius + CELL ) / CELL );
		for ( let dz = - n; dz <= n; dz ++ ) for ( let dx = - n; dx <= n; dx ++ ) {
			const cx = this.ccx + dx, cz = this.ccz + dz;
			const cell = this.cells.get( cx + ',' + cz );
			if ( ! cell || cell.empty ) continue;
			const dist = Math.hypot( ( cx + 0.5 ) * CELL - vx, ( cz + 0.5 ) * CELL - vz );
			if ( dist > t.radius + CELL * 0.75 ) continue;
			near.push( { cell, dist, bx: cx * CELL - d.offsetX, bz: cz * CELL - d.offsetZ } );
		}
		near.sort( ( a, b ) => a.dist - b.dist );
		for ( const k in L ) L[ k ].n = 0;
		for ( const c of near ) {
			// finely made near the eye; if those run out, coarsely rather than not at all
			if ( ! ( c.dist < t.nearKelp && put( L.kelpNear, c.cell.kelp, c.bx, c.bz ) ) ) put( L.kelpFar, c.cell.kelp, c.bx, c.bz );
			if ( ! ( c.dist < t.nearRibbon && put( L.ribbonNear, c.cell.ribbon, c.bx, c.bz ) ) ) put( L.ribbonFar, c.cell.ribbon, c.bx, c.bz );
			for ( const k of PLAIN ) put( L[ k ], c.cell[ k ], c.bx, c.bz );
			// rocks finely cut near the eye, lightly beyond
			for ( const k of ROCK_KEYS ) if ( ! ( c.dist < t.nearRock && put( L[ k ], c.cell[ k ], c.bx, c.bz ) ) ) put( L[ k + 'Far' ], c.cell[ k ], c.bx, c.bz );
			// pebbles finely cut near the eye, coarsely beyond, and not at all where they would be specks
			if ( c.dist < t.farPebble ) {
				if ( ! ( c.dist < t.nearPebble && put( L.pebbleNear, c.cell.pebble, c.bx, c.bz ) ) ) put( L.pebbleFar, c.cell.pebble, c.bx, c.bz );
				put( L.shell, c.cell.shell, c.bx, c.bz );
			}
			if ( c.dist < this.tuftReach ) for ( const k of TUFT_KEYS ) put( L[ k ], c.cell[ k ], c.bx, c.bz );
		}
		this.count = 0;
		for ( const k in L ) {
			const layer = L[ k ];
			layer.geometry.instanceCount = layer.n;
			layer.mesh.visible = layer.n > 0;
			this.count += layer.n;
			if ( layer.n === 0 ) continue;
			// only what is used is sent
			if ( Array.isArray( layer.buffer.updateRanges ) ) {
				layer.buffer.updateRanges.length = 0;
				layer.buffer.updateRanges.push( { start: 0, count: layer.n * RECORD } );
			}
			layer.buffer.needsUpdate = true;
		}
	}
}
