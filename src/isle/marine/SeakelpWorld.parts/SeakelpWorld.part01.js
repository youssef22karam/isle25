// ============================================================================
// seakelp2 Infinite Procedural World Layout, Multi-Depth Chunk Generation & Meshes
// Adapted to isle19's endless archipelago terrain heightfield (depth = seaLevel - baseY)
// ============================================================================
import {
	TAU, rnd, rr, rseed, clamp, mix, sstep, fbm,
	qAxis, qMul, qRand, qFromY,
	VS, CELL_N, CHUNK_W, NX_C, NY_C, NZ_C, OY_REL, SUBCELLS, CELLW, NCHUNK,
	surfaceNets, surfaceNetsChunk, sampler3, SeakelpMesh, icosphere,
} from './SeakelpMath.js';

const { sin, cos, sqrt, min, max, abs, floor, PI, pow, atan2, hypot, exp, round } = Math;
const fract = ( x ) => x - floor( x );

// Bioluminescent purple grotto & magenta carpet fields in virtual coordinates (vx, vz, y)
export const zoneP = ( x, z, y = - 45 ) => {
	const infZ = sstep( 0.58, 0.73, fbm( x * 0.0055 + 3.1, 1.7, z * 0.0055 + 3.1, 3 ) );
	const depthZ = sstep( - 85, - 155, y ) * 0.45;
	return clamp( infZ + depthZ, 0, 1 );
};

export const magAt = ( x, z, y = - 45 ) => {
	const m0 = sstep( 0.50, 0.65, fbm( x * 0.028 + 7, 7, z * 0.028 + 7, 3 ) );
	const m1 = sstep( 0.30, 0.55, fbm( x * 0.15 + 1.3, 1, z * 0.15 + 1.3, 2 ) + m0 * 0.25 );
	return clamp( m0 * m1 + zoneP( x, z, y ) * 0.38, 0, 1 );
};

// Deterministic procedural primitives for any chunk (cx, cz) in (-∞, +∞)
const _primCache = new Map();
export const chunkSeed = ( cx, cz, salt = 0 ) => ( Math.imul( cx, 73856093 ) ^ Math.imul( cz, 19349663 ) ^ Math.imul( salt + 1, 83492791 ) ) | 0;

export function getLocalChunkPrims( cx, cz ) {
	const key = `${ cx },${ cz }`;
	let res = _primCache.get( key );
	if ( res ) return res;
	const mesas = [], arches = [], holes = [], clears = [];
	rseed( chunkSeed( cx, cz, 10 ) );
	const x0 = cx * CHUNK_W, z0 = cz * CHUNK_W;
	// Keep segment endpoints inside [x0+18, x0+CHUNK_W-18] so 3x3 chunk neighborhood captures 100% of influence
	const nMesa = 2 + ( rnd() < 0.55 ? 1 : 0 );
	for ( let i = 0; i < nMesa; i ++ ) {
		const ax = x0 + rr( 20, CHUNK_W - 20 ), az = z0 + rr( 20, CHUNK_W - 20 );
		const ang = rnd() * TAU, len = rr( 8, 16 );
		const bx = clamp( ax + cos( ang ) * len, x0 + 16, x0 + CHUNK_W - 16 );
		const bz = clamp( az + sin( ang ) * len, z0 + 16, z0 + CHUNK_W - 16 );
		mesas.push( [ ax, az, bx, bz, rr( 7, 11.5 ), rr( 22, 41 ), rr( 2, 6 ), rr( 1.2, 2.8 ) ] );
	}
	const nArch = 1 + ( rnd() < 0.45 ? 1 : 0 );
	for ( let i = 0; i < nArch; i ++ ) {
		const ax = x0 + rr( 22, CHUNK_W - 22 ), az = z0 + rr( 22, CHUNK_W - 22 );
		const bigArch = rnd() < 0.65;
		arches.push( [ ax, bigArch ? rr( 0.5, 4 ) : rr( 18, 32 ), az, rnd() * PI, bigArch ? rr( 9, 14 ) : rr( 4, 6.5 ), bigArch ? rr( 2.0, 2.8 ) : rr( 1.3, 1.9 ), rr( 1.1, 1.35 ) ] );
	}
	if ( rnd() < 0.65 ) {
		const hx = x0 + rr( 24, CHUNK_W - 24 ), hz = z0 + rr( 24, CHUNK_W - 24 ), ang = rnd() * TAU;
		holes.push( [ hx - cos( ang ) * 9, rr( 7, 22 ), hz - sin( ang ) * 9, rr( 2.6, 4.0 ), hx + cos( ang ) * 9, rr( 7, 22 ), hz + sin( ang ) * 9 ] );
	}
	clears.push( [ x0 + rr( 22, CHUNK_W - 22 ), z0 + rr( 22, CHUNK_W - 22 ), x0 + rr( 22, CHUNK_W - 22 ), z0 + rr( 22, CHUNK_W - 22 ), rr( 16, 24 ), rr( 7, 11 ) ] );
	res = { mesas, arches, holes, clears };
	if ( _primCache.size > 512 ) _primCache.clear();
	_primCache.set( key, res );
	return res;
}

export function gatherChunkPrims( cx, cz ) {
	const mesas = [], arches = [], holes = [], clears = [];
	for ( let dz = - 1; dz <= 1; dz ++ ) {
		for ( let dx = - 1; dx <= 1; dx ++ ) {
			const p = getLocalChunkPrims( cx + dx, cz + dz );
			mesas.push( ...p.mesas );
			arches.push( ...p.arches );
			holes.push( ...p.holes );
			clears.push( ...p.clears );
		}
	}
	const a = [];
	for ( const m of mesas ) a.push( m[ 0 ], m[ 1 ], m[ 2 ], m[ 3 ], m[ 4 ], m[ 5 ], m[ 6 ], m[ 7 ] );
	for ( const m of arches ) a.push( m[ 0 ], m[ 1 ], m[ 2 ], m[ 3 ], m[ 4 ], m[ 5 ], m[ 6 ], 0 );
	for ( const m of holes ) a.push( m[ 0 ], m[ 1 ], m[ 2 ], m[ 3 ], m[ 4 ], m[ 5 ], m[ 6 ], 0 );
	for ( const m of clears ) a.push( m[ 0 ], m[ 1 ], m[ 2 ], m[ 3 ], m[ 4 ], m[ 5 ], 0, 0 );
	return {
		buf: new Float32Array( a.length ? a : [ 0, 0, 0, 0, 0, 0, 0, 0 ] ),
		counts: [ mesas.length, arches.length, holes.length, clears.length ],
	};
}

// ---------------------------------------------------------------- sample isle19's own terrain heightfield for chunk (cx, cz)
const _wsSample = { h: 0, wet: 0, swamp: 0, fresh: 0, body: 1, level: 0, seaDist: 0 };

export function sampleChunkBaseGrid( data, cx, cz, seaLevel, outGrid ) {
	const ox = ( cx * CELL_N - 2 ) * VS, oz = ( cz * CELL_N - 2 ) * VS;
	const halfWin = data.size * 0.5 - 4;
	let hasSea = false;
	for ( let iz = 0; iz < NZ_C; iz ++ ) {
		const vz = oz + iz * VS;
		const lz = vz - data.offsetZ;
		const inZ = abs( lz ) < halfWin;
		for ( let ix = 0; ix < NX_C; ix ++ ) {
			const vx = ox + ix * VS;
			const lx = vx - data.offsetX;
			data.worldSample( vx, vz, _wsSample );
			// Inside the active 2048m window, read data.heightAt so fillSunkenPockets matches 1:1
			const baseY = ( inZ && abs( lx ) < halfWin ) ? data.heightAt( lx, lz ) : _wsSample.h;
			const isSea = _wsSample.body <= 1 && ! _wsSample.wet && _wsSample.fresh < 0.25 && _wsSample.swamp < 0.25;
			const depth = seaLevel - baseY;
			const seaMask = isSea ? sstep( 1.25, 2.85, depth ) : 0;
			const k = ( ix + NX_C * iz ) * 2;
			outGrid[ k ] = baseY;
			outGrid[ k + 1 ] = seaMask;
			if ( seaMask > 0.01 ) hasSea = true;
		}
	}
	return hasSea;
}

export function sampleBaseY( baseGrid, ox, oz, vx, vz ) {
	const gx = clamp( ( vx - ox ) / VS, 0, NX_C - 1.001 );
	const gz = clamp( ( vz - oz ) / VS, 0, NZ_C - 1.001 );
	const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz;
	const i00 = ( ix + NX_C * iz ) * 2;
	const i10 = i00 + 2;
	const i01 = i00 + NX_C * 2;
	const i11 = i01 + 2;
	return mix( mix( baseGrid[ i00 ], baseGrid[ i10 ], fx ), mix( baseGrid[ i01 ], baseGrid[ i11 ], fx ), fz );
}

export function sampleSeaMask( baseGrid, ox, oz, vx, vz ) {
	const gx = clamp( ( vx - ox ) / VS, 0, NX_C - 1.001 );
	const gz = clamp( ( vz - oz ) / VS, 0, NZ_C - 1.001 );
	const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz;
	const i00 = ( ix + NX_C * iz ) * 2 + 1;
	const i10 = i00 + 2;
	const i01 = i00 + NX_C * 2;
	const i11 = i01 + 2;
	return mix( mix( baseGrid[ i00 ], baseGrid[ i10 ], fx ), mix( baseGrid[ i01 ], baseGrid[ i11 ], fx ), fz );
}

// Reusable scratch buffers for connected-rock filtering per chunk
const _connR = new Uint8Array( NX_C * NY_C * NZ_C );
const _connB = new Uint8Array( NX_C );

// ---------------------------------------------------------------- terrain mesh + collision grid for chunk (cx, cz)
export function buildChunkTerrain( D, baseGrid, cx, cz ) {
	// Filter out disconnected mid-water noise specks in D
	const S = NX_C * NY_C, R = _connR, O = [ 1, - 1, NX_C, - NX_C, S, - S ], b = _connB, L = [];
	R.fill( 0 );
	for ( let i = 0; i < D.length; ) {
		b.fill( 1 );
		for ( let y = 0; y < NY_C; y ++ ) for ( let x = 0; x < NX_C; x ++, i ++ ) {
			if ( D[ i ] <= 0 ) b[ x ] = 0; else if ( b[ x ] ) R[ i ] = 1; else L.push( i );
		}
	}
	for ( let k = 1; k; L.reverse() ) {
		k = 0;
		for ( const i of L ) if ( ! R[ i ] && O.some( ( o ) => R[ i + o ] ) ) R[ i ] = k = 1;
	}
	for ( const i of L ) if ( ! R[ i ] ) D[ i ] = - D[ i ];

	const ox = ( cx * CELL_N - 2 ) * VS, oz = ( cz * CELL_N - 2 ) * VS;
	const x0 = cx * CHUNK_W, z0 = cz * CHUNK_W;
	const sn = surfaceNetsChunk( D, NX_C, NY_C, NZ_C ), nv = sn.nv, gp = sn.pos;
	const smp = sampler3( D, NX_C, NY_C, NZ_C );
	const vb = new ArrayBuffer( max( nv, 1 ) * 16 ), vf = new Float32Array( vb ), v8 = new Int8Array( vb );
	const wp = new Float32Array( nv * 3 ), wn = new Float32Array( nv * 3 ), vSea = new Float32Array( nv );

	for ( let k = 0; k < nv; k ++ ) {
		const x = gp[ k * 3 ], y = gp[ k * 3 + 1 ], z = gp[ k * 3 + 2 ], e = 0.8;
		const X = ox + x * VS, Z = oz + z * VS;
		const bY = sampleBaseY( baseGrid, ox, oz, X, Z );
		const sm = sampleSeaMask( baseGrid, ox, oz, X, Z );
		const sx = ( sampleBaseY( baseGrid, ox, oz, X + 1.5, Z ) - sampleBaseY( baseGrid, ox, oz, X - 1.5, Z ) ) / 3;
		const sz = ( sampleBaseY( baseGrid, ox, oz, X, Z + 1.5 ) - sampleBaseY( baseGrid, ox, oz, X, Z - 1.5 ) ) / 3;
		// Slight 3cm tuck at shallow shore transition (sm < 0.6) so beach sand overlaps cleanly without z-fighting
		const Y = bY + OY_REL + y * VS - ( 1 - sstep( 0.25, 0.85, sm ) ) * 0.04;

		const dDx = smp( x - e, y, z ) - smp( x + e, y, z );
		const dDy = smp( x, y - e, z ) - smp( x, y + e, z );
		const dDz = smp( x, y, z - e ) - smp( x, y, z + e );
		let nx = dDx - sx * dDy, ny = dDy, nz = dDz - sz * dDy;
		const l = hypot( nx, ny, nz ) || 1; nx /= l; ny /= l; nz /= l;

		// GPU vertex buffer stores chunk-relative X-x0, Z-z0; wp stores virtual X, Y, Z
		vf[ k * 4 ] = X - x0; vf[ k * 4 + 1 ] = Y; vf[ k * 4 + 2 ] = Z - z0;
		wp[ k * 3 ] = X; wp[ k * 3 + 1 ] = Y; wp[ k * 3 + 2 ] = Z;
		wn[ k * 3 ] = nx; wn[ k * 3 + 1 ] = ny; wn[ k * 3 + 2 ] = nz;
		vSea[ k ] = sm;

		const aoProbe = smp( x + nx * 1.8, y + ny * 1.8, z + nz * 1.8 );
		const ao = clamp( 0.62 - aoProbe * 0.12, 0.32, 1.0 );
		v8[ k * 16 + 12 ] = round( nx * 127 );
		v8[ k * 16 + 13 ] = round( ny * 127 );
		v8[ k * 16 + 14 ] = round( nz * 127 );
		v8[ k * 16 + 15 ] = round( ao * 127 );
	}

	// Bucket quads into the 3x3 subcells (24m x 24m each), skipping dry land & inland freshwater
	const nSub = SUBCELLS * SUBCELLS;
	const nq = sn.ni / 6, key = new Int8Array( nq ).fill( - 1 ), cnt = new Uint32Array( nSub + 1 );
	const lo = new Float32Array( nSub ).fill( 1e9 ), hi = new Float32Array( nSub ).fill( - 1e9 );
	let validQuads = 0;
	for ( let q = 0; q < nq; q ++ ) {
		const i0 = sn.idx[ q * 6 ], i1 = sn.idx[ q * 6 + 1 ], i2 = sn.idx[ q * 6 + 2 ], i5 = sn.idx[ q * 6 + 5 ];
		// Only emit ocean seabed quads (seaMask > 0.12 corresponds to sea depth >= ~1.7m, overlapping Terrain's -2.4m cutoff)
		if ( max( vSea[ i0 ], vSea[ i1 ], vSea[ i2 ], vSea[ i5 ] ) < 0.12 ) continue;
		const a = i0 * 3;
		const c = clamp( floor( ( wp[ a ] - x0 ) / CELLW ), 0, SUBCELLS - 1 ) + SUBCELLS * clamp( floor( ( wp[ a + 2 ] - z0 ) / CELLW ), 0, SUBCELLS - 1 );
		key[ q ] = c; cnt[ c + 1 ] ++; validQuads ++;
		for ( let j = 0; j < 6; j ++ ) {
			const y = wp[ sn.idx[ q * 6 + j ] * 3 + 1 ];
			if ( y < lo[ c ] ) lo[ c ] = y;
			if ( y > hi[ c ] ) hi[ c ] = y;
		}
	}
	for ( let c = 0; c < nSub; c ++ ) cnt[ c + 1 ] += cnt[ c ];
	const outNi = validQuads * 6;
	const ib = new Uint32Array( max( outNi, 6 ) ), fill = cnt.slice();
	for ( let q = 0; q < nq; q ++ ) {
		const c = key[ q ];
		if ( c < 0 ) continue;
		const o = fill[ c ] ++ * 6;
		for ( let j = 0; j < 6; j ++ ) ib[ o + j ] = sn.idx[ q * 6 + j ];
	}

	// Compact half-res signed-distance collision grid (50x40x50 = 100 KB per chunk)
	const cnx = NX_C >> 1, cny = NY_C >> 1, cnz = NZ_C >> 1;
	const colD = new Int8Array( cnx * cny * cnz );
	const sl = NX_C * NY_C;
	for ( let z = 0; z < cnz; z ++ ) {
		const gz0 = min( NZ_C - 2, max( 1, z * 2 ) );
		for ( let y = 0; y < cny; y ++ ) {
			const gy0 = min( NY_C - 2, max( 1, y * 2 ) );
			let ci = cnx * ( y + cny * z );
			for ( let x = 0; x < cnx; x ++, ci ++ ) {
				const gx0 = min( NX_C - 2, max( 1, x * 2 ) );
				if ( baseGrid[ ( gx0 + NX_C * gz0 ) * 2 + 1 ] < 0.25 ) { colD[ ci ] = - 127; continue; }
				const i = gx0 + NX_C * ( gy0 + NY_C * gz0 );
				const d = D[ i ];
				if ( d > 6 ) { colD[ ci ] = 127; continue; }
				if ( d < - 6 ) { colD[ ci ] = - 127; continue; }
				const dx = D[ i + 1 ] - D[ i - 1 ], dy = D[ i + NX_C ] - D[ i - NX_C ], dz = D[ i + sl ] - D[ i - sl ];
				const gl = sqrt( dx * dx + dy * dy + dz * dz ) / 1.5;
				colD[ ci ] = round( clamp( d / max( gl, 0.05 ), - 1, 1 ) * 127 );
			}
		}
	}

	return { vb, ib, nv, ni: outNi, wp, wn, vSea, smp, start: cnt, lo, hi, ox, oz, x0, z0, colD, baseGrid: baseGrid.slice() };
}

// ---------------------------------------------------------------- per-chunk procedural flora, rocks, corals, fish, mantas & set pieces
export function populateChunk( D, T, baseGrid, cx, cz, seaLevel = 0, LV = 0, THIN = 1 ) {
	const gi = ( x, y, z ) => x + NX_C * ( y + NY_C * z );
	const smp = T.smp, ox = T.ox, oz = T.oz, x0 = T.x0, z0 = T.z0;
	const bYAt = ( x, z ) => sampleBaseY( baseGrid, ox, oz, x, z );
	const seaAt = ( x, z ) => sampleSeaMask( baseGrid, ox, oz, x, z );
	const Dw = ( x, y, z ) => {
		const bY = bYAt( x, z );
		return smp( ( x - ox ) / VS, ( y - bY - OY_REL ) / VS, ( z - oz ) / VS );
	};
	const nCells = SUBCELLS * SUBCELLS;
	const cellOf = ( x, z ) => clamp( floor( ( x - x0 ) / CELLW ), 0, SUBCELLS - 1 ) + SUBCELLS * clamp( floor( ( z - z0 ) / CELLW ), 0, SUBCELLS - 1 );
	const inChunk = ( x, z ) => x >= x0 && x < x0 + CHUNK_W && z >= z0 && z < z0 + CHUNK_W;

	const big = Array.from( { length: nCells }, () => [] ), small = Array.from( { length: nCells }, () => [] );
	let nth = 0;
	// Store chunk-relative X-x0 and Z-z0 in buffers so floating-origin shifts require zero rebuilds
	const leaf = ( L, x, y, z, len, yaw, tilt, wid, hA, type, s1, s2, bend ) => {
		if ( y + len * 0.65 > seaLevel - 0.55 ) return;
		if ( type === 1 || ! ( nth ++ % THIN ) ) L[ cellOf( x, z ) ].push( x - x0, y, z - z0, len, yaw, tilt, type === 1 ? wid : wid * ( 1 + LV / 2 ), hA, type, s1, s2, bend );
	};
	const glints = [];
	const glint = ( x, y, z, h, r1, hue, sz, p0 ) => {
		if ( y > seaLevel - 0.5 ) return;
		if ( ! ( nth ++ % THIN ) ) glints.push( x - x0, y, z - z0, h, r1, hue, sz, p0 );
	};
	const solids = [];
	const props = Array.from( { length: 6 }, () => Array.from( { length: nCells }, () => [] ) );
	const solid = ( mesh, x, y, z, sc, q, mat, seed, ts = 1, bob = 0 ) => {
		( mesh > 3 && mesh < 10 ? props[ mesh - 4 ][ cellOf( x, z ) ] : ( solids[ mesh ] ||= [] ) ).push( x - x0, y, z - z0, sc, q[ 0 ], q[ 1 ], q[ 2 ], q[ 3 ], mat, seed, ts, bob );
	};
	const chunks = Array.from( { length: NCHUNK }, () => Array.from( { length: nCells }, () => [] ) );

	// Surface queries adapted to actual terrain heightfield depth
	const fl = [];
	const floorsAt = ( x, z ) => {
		const ix = clamp( round( ( x - ox ) / VS ), 2, NX_C - 3 ), iz = clamp( round( ( z - oz ) / VS ), 2, NZ_C - 3 );
		const bY = bYAt( x, z );
		fl.length = 0;
		let ceil = min( seaLevel - 0.4, bY + OY_REL + 68 );
		for ( let gy = NY_C - 2; gy >= 1; gy -- ) {
			const d = D[ gi( ix, gy, iz ) ], da = D[ gi( ix, gy + 1, iz ) ];
			if ( da <= 0 && d > 0 ) {
				const y = bY + OY_REL + ( gy + d / ( d - da ) ) * VS;
				if ( y < seaLevel - 1.4 ) fl.push( y, max( 0, ceil - y ) );
			} else if ( da > 0 && d <= 0 ) {
				ceil = min( seaLevel - 0.4, bY + OY_REL + ( gy + 0.5 ) * VS );
			}
		}
		return fl;
	};
	const grad = ( x, y, z ) => {
		const bY = bYAt( x, z ), gx = ( x - ox ) / VS, gy = ( y - bY - OY_REL ) / VS, gz = ( z - oz ) / VS, e = 0.8;
		const nx = smp( gx - e, gy, gz ) - smp( gx + e, gy, gz );
		const ny = smp( gx, gy - e, gz ) - smp( gx, gy + e, gz );
		const nz = smp( gx, gy, gz - e ) - smp( gx, gy, gz + e );
		const l = hypot( nx, ny, nz ) || 1;
		return [ nx / l, ny / l, nz / l ];
	};
	const snap = ( x, y, z, n ) => {
		const dAt = ( wx, wy, wz ) => smp( ( wx - ox ) / VS, ( wy - bYAt( wx, wz ) - OY_REL ) / VS, ( wz - oz ) / VS );
		let px = x + n[ 0 ] * 2.5, py = y + n[ 1 ] * 2.5, pz = z + n[ 2 ] * 2.5, prev = dAt( px, py, pz );
		if ( prev > 0 ) return null;
		for ( let i = 0; i < 18; i ++ ) {
			const qx = px - n[ 0 ] * 0.32, qy = py - n[ 1 ] * 0.32, qz = pz - n[ 2 ] * 0.32, d = dAt( qx, qy, qz );
			if ( d > 0 ) {
				const t = prev / ( prev - d );
				const p = [ mix( px, qx, t ), mix( py, qy, t ), mix( pz, qz, t ) ];
				return p.concat( grad( p[ 0 ], p[ 1 ], p[ 2 ] ) );
			}
			px = qx; py = qy; pz = qz; prev = d;
		}
		return null;
	};

	// Collect ocean-valid terrain vertex indices so picks land on real undersea surfaces
	const seaVerts = [];
	for ( let v = 0; v < T.nv; v ++ ) {
		if ( T.vSea[ v ] >= 0.35 && T.wp[ v * 3 + 1 ] < seaLevel - 1.85 ) seaVerts.push( v * 3 );
	}
	const nSeaV = seaVerts.length;
	const pickV = () => seaVerts[ ( rnd() * nSeaV ) | 0 ];
	const tangent = ( n ) => {
		let t = abs( n[ 1 ] ) < 0.9 ? [ n[ 2 ], 0, - n[ 0 ] ] : [ 1, 0, 0 ];
		const l = hypot( ...t ); t = t.map( ( v ) => v / l );
		return [ t, [ n[ 1 ] * t[ 2 ] - n[ 2 ] * t[ 1 ], n[ 2 ] * t[ 0 ] - n[ 0 ] * t[ 2 ], n[ 0 ] * t[ 1 ] - n[ 1 ] * t[ 0 ] ] ];
	};

	// --- Kelp columns adapted to actual sea depth (depth = seaLevel - y)
	const column = ( x, y, z, H, kind, dens = 1 ) => {
		const strands = 2 + ( rnd() < 0.6 ? 1 : 0 ) + ( rnd() < 0.3 ? 1 : 0 ), ph = rnd() * TAU, tw = rr( 0.1, 0.28 ), sr = rr( 0.2, 0.55 ), sc = rr( 0.75, 1.25 );
		const la = rnd() * TAU, lm = rr( 0, 0.11 ), full = rr( 0.55, 1.3 ) * dens;
		const stem = ( s, h ) => {
			const a = ph + s * TAU / strands + h * tw, r = sr * ( 1 - 0.6 * h / H ), ln = lm * h * h / H;
			return [ x + cos( a ) * r + cos( la ) * ln, z + sin( a ) * r + sin( la ) * ln, a ];
		};
		for ( let s = 0; s < strands; s ++ ) for ( let h = 0; h < H - 1; h += 1.7 ) {
			const p = stem( s, h );
			leaf( big, p[ 0 ], y + h, p[ 1 ], min( 2.1, H - h ), p[ 2 ] + PI / 2, 0.1, 0.17, h, 1, rnd(), rnd(), 0.3 );
		}
		const n = floor( H * 30 * full );
		for ( let i = 0; i < n; i ++ ) {
			const t = pow( rnd(), 0.9 ), h = t * H, p = stem( ( rnd() * strands ) | 0, h );
			const L = ( ( 0.55 + 0.75 * rnd() * rnd() ) * ( 1 - 0.5 * t * t ) * sc + 0.25 ) * ( kind === 1 ? 1.25 : 1.15 );
			const tilt = mix( rr( 0.4, 1.0 ), rr( 0.15, 0.45 ), t );
			const type = kind === 1 ? ( rnd() < 0.8 ? 3 : 4 ) : kind === 2 ? ( rnd() < 0.5 ? 4 : 0 ) : 0;
			leaf( big, p[ 0 ], y + h, p[ 1 ], L, rnd() * TAU, tilt, L * ( kind === 1 ? rr( 0.09, 0.13 ) : rr( 0.15, 0.21 ) ) + 0.03, h, type, rnd(), rnd(), rr( 0.38, 0.95 ) );
		}
		for ( let i = floor( H * ( kind === 1 ? 16 : 13 ) ); i > 0; i -- ) {
			const h = rnd() * H, a = rnd() * TAU, r = rr( 0.15, 0.8 ) * ( 1 - 0.5 * h / H ), ln = lm * h * h / H;
			glint( x + cos( a ) * r + cos( la ) * ln, y + h, z + sin( a ) * r + sin( la ) * ln, h, rnd(), kind === 1 ? rnd() : rnd() * 0.6, rr( 0.018, 0.05 ), 0 );
		}
	};

	const kelpDens = ( x, z ) => sstep( 0.38, 0.60, fbm( x * 0.022, 4, z * 0.022, 3 ) ) * 0.78 + 0.15;

	const occ = new Set();
	const tryColumn = ( x, z, kind, dens = 1 ) => {
		if ( ! inChunk( x, z ) || seaAt( x, z ) < 0.55 ) return;
		const key = floor( ( x - x0 ) / 2.3 ) * 256 + floor( ( z - z0 ) / 2.3 );
		if ( occ.has( key ) ) return;
		const f = floorsAt( x, z );
		const c = [];
		for ( let i = 0; i < f.length; i += 2 ) {
			const waterDepth = seaLevel - f[ i ];
			if ( waterDepth >= 3.6 && f[ i + 1 ] > 3.2 ) c.push( i );
		}
		if ( ! c.length ) return;
		const i = c[ ( rnd() * c.length ) | 0 ], y = f[ i ], clearance = f[ i + 1 ];
		if ( grad( x, y, z )[ 1 ] < 0.52 ) return;
		occ.add( key );

		const depth = seaLevel - y;
		let maxH;
		if ( depth < 14 ) maxH = rr( 4.0, 12.0 );
		else if ( depth < 28 ) maxH = rr( 10.0, 24.0 );
		else if ( depth < 75 ) maxH = rr( 18.0, 42.0 );
		else if ( depth < 130 ) maxH = rr( 24.0, 50.0 );
		else maxH = rr( 30.0, 58.0 );

		const H = clamp( min( clearance - rr( 0.8, 2.5 ), depth - rr( 1.0, 2.2 ), maxH ), 2.6, 58 );
		if ( H < 2.6 ) return;
		column( x, y - 0.3, z, H, kind, dens );
	};

	// Procedural kelp columns across the chunk adapted to local water depth
	rseed( chunkSeed( cx, cz, 2 ) );
	for ( let i = 0; i < 215; i ++ ) {
		const x = x0 + rnd() * CHUNK_W, z = z0 + rnd() * CHUNK_W;
		if ( rnd() < kelpDens( x, z ) ) {
			const bY = bYAt( x, z ), zp = zoneP( x, z, bY ), depth = seaLevel - bY;
			let kind = 0;
			if ( depth > 110 ) kind = rnd() < 0.62 ? 1 : rnd() < 0.5 ? 2 : 0;
			else if ( zp > 0.45 ) kind = rnd() < 0.55 ? 1 : 0;
			else if ( depth < 24 ) kind = rnd() < 0.25 ? 2 : 0;
			else if ( rnd() < 0.08 ) kind = 2;
			tryColumn( x, z, kind, 1 );
		}
	}

	if ( nSeaV > 0 ) {
		// --- Clusters of ribbon leaves on ground, walls & overhangs at all depths
		const cluster = ( x, y, z, n, type, lmin, lmax, wmin, wmax, tmax, sway ) => {
			const maxLen = max( 0.4, ( seaLevel - y ) - 0.8 );
			if ( maxLen < lmin ) return;
			for ( let i = 0; i < n; i ++ ) {
				const a = rnd() * TAU, r = rnd() * 0.5, L = min( rr( lmin, lmax ), maxLen );
				leaf( big, x + cos( a ) * r, y - 0.15, z + sin( a ) * r, L, a, rr( 0.05, tmax ), rr( wmin, wmax ), sway, type, rnd(), rnd(), rr( 0.3, 0.8 ) );
			}
		};
		rseed( chunkSeed( cx, cz, 3 ) );
		const nRibbonTrials = min( nSeaV, 1800 );
		for ( let i = 0; i < nRibbonTrials; i ++ ) {
			const k = pickV(), x = T.wp[ k ], y = T.wp[ k + 1 ], z = T.wp[ k + 2 ], ny = T.wn[ k + 1 ];
			if ( ! inChunk( x, z ) ) continue;
			const zp = zoneP( x, z, y ), u = rnd();
			if ( ny > 0.72 && u < 0.075 ) cluster( x, y, z, 8 + rnd() * 14 | 0, 2, 1.0, 3.0, 0.13, 0.26, 0.6, 2.5 );
			else if ( ny > 0.58 && u < 0.075 + 0.07 * zp ) cluster( x, y, z, 10 + rnd() * 16 | 0, rnd() < 0.78 ? 3 : 4, 0.9, 2.6, 0.14, 0.28, 0.9, 1.5 );
			else if ( ny < - 0.32 && u < 0.42 * max( zp, 0.25 ) ) {
				const n = 10 + rnd() * 18 | 0;
				for ( let j = 0; j < n; j ++ ) leaf( big, x + rr( - 0.6, 0.6 ), y + 0.2, z + rr( - 0.6, 0.6 ), rr( 0.8, 3.2 ), rnd() * TAU, PI - rr( 0, 0.4 ), rr( 0.08, 0.18 ), 0, zp > 0.3 || rnd() < 0.5 ? 6 : 0, rnd(), rnd(), rr( 0.3, 0.6 ) );
			} else if ( ny > - 0.2 && ny < 0.78 && u < 0.065 ) {
				const yaw = atan2( T.wn[ k + 2 ], T.wn[ k ] ), n = 5 + rnd() * 7 | 0;
				for ( let j = 0; j < n; j ++ ) {
					leaf( big, x + rr( - 0.4, 0.4 ), y + rr( - 0.4, 0.4 ), z + rr( - 0.4, 0.4 ), rr( 0.8, 2.1 ), yaw + rr( - 0.5, 0.5 ), rr( 0.9, 1.45 ), rr( 0.10, 0.22 ), 0.6, zp > 0.4 ? 3 : 2, rnd(), rnd(), rr( 0.3, 0.7 ) );
				}
			}
		}

		// --- Ground cover: carpets of glowing magenta and cyan-teal tufts across all depths
		rseed( chunkSeed( cx, cz, 5 ) );
		const nCarpetTrials = min( nSeaV * 5, 22000 );
		for ( let i = 0; i < nCarpetTrials; i ++ ) {
			const k = pickV(), ny = T.wn[ k + 1 ];
			if ( ny < 0.70 ) continue;
			const x = T.wp[ k ] + rr( - 0.45, 0.45 ), z = T.wp[ k + 2 ] + rr( - 0.45, 0.45 ), y = T.wp[ k + 1 ];
			if ( ! inChunk( x, z ) || y > seaLevel - 1.9 ) continue;
			const m = magAt( x, z, y ), zp = zoneP( x, z, y ), u = rnd();
			if ( m > 0.28 && u < m * 0.88 ) {
				for ( let j = 0; j < 4; j ++ ) leaf( small, x + rr( - 0.1, 0.1 ), y - 0.05, z + rr( - 0.1, 0.1 ), rr( 0.12, 0.34 ), rnd() * TAU, rr( 0.05, 0.75 ), rr( 0.04, 0.08 ), 0, 5, rnd(), rnd(), rr( 0.3, 0.7 ) );
				if ( rnd() < 0.08 ) glint( x, y + rr( 0.08, 0.22 ), z, 0, rnd(), 0.82 + rnd() * 0.18, rr( 0.012, 0.024 ), 0 );
			} else if ( u < m * 0.85 + 0.48 * max( zp, 0.45 ) * sstep( 0.40, 0.60, fbm( x * 0.09, 9, z * 0.09, 2 ) ) ) {
				for ( let j = 0; j < 3; j ++ ) leaf( small, x + rr( - 0.1, 0.1 ), y - 0.05, z + rr( - 0.1, 0.1 ), rr( 0.25, 0.7 ), rnd() * TAU, rr( 0.1, 0.8 ), rr( 0.05, 0.1 ), 0, 7, rnd(), rnd(), rr( 0.3, 0.8 ) );
			}
		}

		// --- Sponges and coral (clustered on rock across all depths, shallow reefs richer in branching/fan/tube corals)
		rseed( chunkSeed( cx, cz, 6 ) );
		const nCoralTrials = 660;
		for ( let i = 0; i < nCoralTrials; i ++ ) {
			const k = pickV(), x = T.wp[ k ], y = T.wp[ k + 1 ], z = T.wp[ k + 2 ];
			if ( ! inChunk( x, z ) || T.wn[ k + 1 ] < - 0.15 || rnd() > 0.68 ) continue;
			const depth = seaLevel - y;
			if ( depth < 2.0 ) continue;
			const coralBias = depth < 30 ? 0.68 : depth > 100 ? 0.28 : 0.40;
			const n0 = [ T.wn[ k ], T.wn[ k + 1 ], T.wn[ k + 2 ] ], [ t1, t2 ] = tangent( n0 );
			const coral = T.wn[ k + 1 ] > 0.85 || rnd() < coralBias;
			const cnt = coral ? 2 + rnd() * 5 | 0 : 3 + rnd() * 8 | 0, sd = rnd();
			for ( let j = 0; j < cnt; j ++ ) {
				const a = rr( - 1, 1 ) * ( 0.5 + cnt * 0.13 ), b = rr( - 1, 1 ) * ( 0.5 + cnt * 0.13 );
				const s = snap( x + t1[ 0 ] * a + t2[ 0 ] * b, y + t1[ 1 ] * a + t2[ 1 ] * b, z + t1[ 2 ] * a + t2[ 2 ] * b, n0 );
				if ( ! s || ! inChunk( s[ 0 ], s[ 2 ] ) || seaAt( s[ 0 ], s[ 2 ] ) < 0.35 || s[ 1 ] > seaLevel - 1.9 ) continue;
				let ux = s[ 3 ], uy = s[ 4 ] + ( coral ? 0.9 : 1.1 ), uz = s[ 5 ];
				const l = hypot( ux, uy, uz ) || 1; ux /= l; uy /= l; uz /= l;
				const q = qMul( qFromY( ux, uy, uz ), qAxis( 0, 1, 0, rnd() * TAU ) );
				const maxSc = max( 0.25, ( ( seaLevel - s[ 1 ] ) - 0.8 ) * 0.6 );
				const sc = min( coral ? rr( 0.5, 1.5 ) : rr( 0.35, 0.95 ) * ( rnd() < 0.12 ? 1.6 : 1 ), maxSc );
				solid( coral ? 7 + ( rnd() * 3 | 0 ) : 4 + ( rnd() * 3 | 0 ), s[ 0 ] - ux * 0.12 * sc, s[ 1 ] - uy * 0.12 * sc, s[ 2 ] - uz * 0.12 * sc, sc, q, coral ? 5 : 4, fract( sd + rr( - 0.03, 0.03 ) ), 1, 0 );
			}
		}

		// --- Scattered ground boulders, cliff rock chunks & pebbles across all depths
		rseed( chunkSeed( cx, cz, 9 ) );
		for ( let i = 0; i < 95; i ++ ) {
			const k = pickV();
			if ( T.wn[ k + 1 ] < 0.68 || ! inChunk( T.wp[ k ], T.wp[ k + 2 ] ) ) continue;
			const depth = seaLevel - T.wp[ k + 1 ];
			const sc = rr( 0.25, 1.3 ) * ( rnd() < 0.1 ? 2 : 1 );
			if ( depth < sc * 1.6 + 1.4 ) continue;
			solid( rnd() * 4 | 0, T.wp[ k ], T.wp[ k + 1 ] + sc * 0.2, T.wp[ k + 2 ], sc, qRand(), 1, rnd(), 1, 0 );
		}

		rseed( chunkSeed( cx, cz, 10 ) );
		for ( let i = 0; i < 2100; i ++ ) {
			const k = pickV(), x = T.wp[ k ], y = T.wp[ k + 1 ], z = T.wp[ k + 2 ], ny = T.wn[ k + 1 ];
			if ( ! inChunk( x, z ) || ( ny > 0.8 && rnd() < 0.6 ) ) continue;
			const sc = ( 0.35 + 2.1 * pow( rnd(), 2.6 ) ) * ( ny > 0.8 ? 0.5 : 1 ), q = qRand();
			if ( y + sc * 1.1 > seaLevel - 1.3 ) continue;
			chunks[ ( sc > 1.15 ? 3 : 0 ) + ( rnd() * 3 | 0 ) ][ cellOf( x, z ) ].push( x - T.wn[ k ] * sc * 0.3 - x0, y - ny * sc * 0.3, z - T.wn[ k + 2 ] * sc * 0.3 - z0, sc, q[ 0 ], q[ 1 ], q[ 2 ], q[ 3 ], 1, rnd(), sc > 1.15 ? 0 : 96, 0 );
		}

		rseed( chunkSeed( cx, cz, 11 ) );
		for ( let i = 0; i < 5800; i ++ ) {
			const k = pickV(), x = T.wp[ k ] + rr( - 0.4, 0.4 ), z = T.wp[ k + 2 ] + rr( - 0.4, 0.4 ), y = T.wp[ k + 1 ];
			if ( T.wn[ k + 1 ] < 0.78 || ! inChunk( x, z ) || y > seaLevel - 1.9 ) continue;
			const sc = 0.05 + 0.3 * pow( rnd(), 2 ), q = qRand();
			nth ++ % THIN || chunks[ 6 ][ cellOf( x, z ) ].push( x - x0, y - sc * 0.25, z - z0, sc, q[ 0 ], q[ 1 ], q[ 2 ], q[ 3 ], 1, rnd(), 44, 0 );
		}
	}

	// --- Floating boulder clusters suspended above deep seabeds (safely below sea surface)
	rseed( chunkSeed( cx, cz, 8 ) );
	const nBouldClusters = 1 + ( rnd() < 0.5 ? 1 : 0 );
	for ( let c = 0; c < nBouldClusters; c ++ ) {
		const bx = x0 + rr( 14, CHUNK_W - 14 ), bz = z0 + rr( 14, CHUNK_W - 14 );
		const bFloor = bYAt( bx, bz ), bDepth = seaLevel - bFloor;
		if ( bDepth < 34 || seaAt( bx, bz ) < 0.85 ) continue;
		const by = min( bFloor + rr( 18, 34 ), seaLevel - 9.0 ), bCount = 10 + ( rnd() * 10 | 0 ), bSpread = rr( 5, 8 );
		for ( let i = 0; i < bCount; i ++ ) {
			const sc = rnd() < 0.14 ? rr( 1.8, 3.1 ) : rr( 0.35, 1.45 );
			const x = bx + rr( - 1, 1 ) * bSpread, y = by + rr( - 1, 1 ) * bSpread * 0.6, z = bz + rr( - 1, 1 ) * bSpread;
			if ( ! inChunk( x, z ) || y + sc * 1.6 > seaLevel - 3.0 || Dw( x, y, z ) > - sc ) continue;
			const bob = rr( 0.12, 0.4 ), sd = rnd();
			solid( rnd() * 4 | 0, x, y, z, sc, qRand(), 1, sd, 1, bob );
			if ( sc > 1.1 ) {
				for ( let j = 0; j < 6; j ++ ) {
					const sy2 = y + rr( - 1.4, 1 ) * sc;
					if ( sy2 < seaLevel - 2.5 ) solid( rnd() * 4 | 0, x + rr( - 1.6, 1.6 ) * sc, sy2, z + rr( - 1.6, 1.6 ) * sc, rr( 0.1, 0.35 ), qRand(), 1, sd, 1, bob );
				}
			}
		}
	}

	// --- Procedural stone whale fluke monuments & sunken shipwrecks adapted to local depth everywhere
	const gy = ( x, z ) => { const f = floorsAt( x, z ); return f.length ? f[ f.length - 2 ] : bYAt( x, z ); };
	rseed( chunkSeed( cx, cz, 12 ) );
	if ( rnd() < 0.32 ) {
		const sx = x0 + rr( 20, CHUNK_W - 20 ), sz = z0 + rr( 20, CHUNK_W - 20 );
		if ( seaAt( sx, sz ) > 0.85 ) {
			const sy = gy( sx, sz ), floorDepth = seaLevel - sy;
			const yaw = rnd() * TAU;
			if ( rnd() < 0.60 && floorDepth >= 18.5 ) {
				const sc = min( rr( 0.85, 1.25 ), ( floorDepth - 2.4 ) / 17.2 );
				solid( 10, sx, sy - 0.6, sz, sc, qMul( qAxis( 0, 1, 0, yaw ), qMul( qAxis( 0, 0, 1, rr( - 0.18, 0.18 ) ), qAxis( 1, 0, 0, rr( - 0.3, 0.1 ) ) ) ), 2, rnd(), 1, 0 );
			} else if ( floorDepth >= 25.5 ) {
				const sc = min( rr( 0.85, 1.15 ), ( floorDepth - 3.5 ) / 21.0 );
				solid( 11, sx, sy + 5.5 * sc, sz, sc, qMul( qAxis( 0, 1, 0, yaw ), qMul( qAxis( 0, 0, 1, rr( - 0.15, 0.15 ) ), qAxis( 1, 0, 0, rr( - 0.25, 0.32 ) ) ) ), 3, rnd(), 1, 0 );
			}
		}
	}

