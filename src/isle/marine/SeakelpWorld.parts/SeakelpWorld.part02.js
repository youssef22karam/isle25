	// --- Fish schools & Manta rays adapted to local chunk water depth (never breaching sea surface)
	const fish = [], mantas = [];
	rseed( chunkSeed( cx, cz, 14 ) );
	const nSchools = 1 + ( rnd() < 0.65 ? 1 : 0 );
	for ( let s = 0; s < nSchools; s ++ ) {
		const fx = x0 + rr( 16, CHUNK_W - 16 ), fz = z0 + rr( 16, CHUNK_W - 16 );
		const bY = bYAt( fx, fz ), depth = seaLevel - bY;
		if ( depth < 6.0 || seaAt( fx, fz ) < 0.75 ) continue;
		const fy = min( bY + clamp( depth * rr( 0.32, 0.68 ), 2.4, 26 ), seaLevel - 4.0 );
		const rad = min( rr( 12, 24 ), max( 6, depth * 0.6 ) );
		if ( seaAt( fx + rad, fz ) < 0.4 || seaAt( fx - rad, fz ) < 0.4 || seaAt( fx, fz + rad ) < 0.4 || seaAt( fx, fz - rad ) < 0.4 ) continue;
		const count = 180 + ( rnd() * 140 | 0 ), sz = rr( 0.28, 0.34 ), dir = rnd() < 0.5 ? 1 : - 1, seed = rnd();
		for ( let i = 0; i < count; i ++ ) {
			fish.push( fx - x0, fy, fz - z0, rad, rnd(), dir * 1.9 / rad, sz, seed );
		}
	}
	const nMantas = 1 + ( rnd() < 0.45 ? 1 : 0 );
	for ( let m = 0; m < nMantas; m ++ ) {
		const mx = x0 + rr( 18, CHUNK_W - 18 ), mz = z0 + rr( 18, CHUNK_W - 18 );
		const bY = bYAt( mx, mz ), depth = seaLevel - bY;
		if ( depth < 10.0 || seaAt( mx, mz ) < 0.8 ) continue;
		const my = min( bY + clamp( depth * rr( 0.44, 0.75 ), 3.8, 34 ), seaLevel - 3.8 );
		const rad = min( rr( 14, 32 ), max( 8, depth * 0.65 ) );
		if ( seaAt( mx + rad, mz ) < 0.4 || seaAt( mx - rad, mz ) < 0.4 || seaAt( mx, mz + rad ) < 0.4 || seaAt( mx, mz - rad ) < 0.4 ) continue;
		const dir = ( rnd() < 0.5 ? 1 : - 1 ) * rr( 0.05, 0.085 );
		mantas.push( mx - x0, my, mz - z0, rad, rnd() * TAU, dir, rr( 3.5, 5.4 ), rnd() );
	}

	// --- Pack leaves & instances per subcell
	const pack = ( L, step = 1, wm = 1 ) => {
		let n = 0; const start = new Uint32Array( nCells + 1 );
		for ( let c = 0; c < nCells; c ++ ) { start[ c ] = n; n += Math.ceil( L[ c ].length / 12 / step ); }
		start[ nCells ] = n;
		const buf = new ArrayBuffer( max( n, 1 ) * 36 ), f = new Float32Array( buf ), u8 = new Uint8Array( buf ), lo = new Float32Array( nCells ).fill( 1e9 ), hi = new Float32Array( nCells ).fill( - 1e9 );
		let k = 0;
		for ( let c = 0; c < nCells; c ++ ) {
			const a = L[ c ];
			for ( let i = 0; i < a.length; i += 12 * step, k ++ ) {
				for ( let j = 0; j < 8; j ++ ) f[ k * 9 + j ] = a[ i + j ];
				f[ k * 9 + 6 ] *= wm;
				u8[ k * 36 + 32 ] = a[ i + 8 ];
				u8[ k * 36 + 33 ] = a[ i + 9 ] * 255;
				u8[ k * 36 + 34 ] = a[ i + 10 ] * 255;
				u8[ k * 36 + 35 ] = a[ i + 11 ] * 255;
				const y = a[ i + 1 ], l = a[ i + 3 ];
				if ( y - l < lo[ c ] ) lo[ c ] = y - l;
				if ( y + l > hi[ c ] ) hi[ c ] = y + l;
			}
		}
		return { buf, n, start, lo, hi };
	};

	const sol = { data: [], ranges: [] }; let si = 0;
	for ( let m = 0; m < 12; m ++ ) {
		const a = solids[ m ] || [];
		sol.ranges.push( [ si, a.length / 12 ] );
		si += a.length / 12;
		for ( let i = 0; i < a.length; i ++ ) sol.data.push( a[ i ] );
	}
	const packC = ( L ) => {
		let n = 0; const start = new Uint32Array( nCells + 1 );
		for ( let c = 0; c < nCells; c ++ ) { start[ c ] = n; n += L[ c ].length / 12; }
		start[ nCells ] = n;
		const data = new Float32Array( max( n, 1 ) * 12 ), lo = new Float32Array( nCells ).fill( 1e9 ), hi = new Float32Array( nCells ).fill( - 1e9 );
		let k = 0;
		for ( let c = 0; c < nCells; c ++ ) {
			const a = L[ c ];
			for ( let i = 0; i < a.length; i += 12 ) {
				for ( let j = 0; j < 12; j ++ ) data[ k ++ ] = a[ i + j ];
				lo[ c ] = min( lo[ c ], a[ i + 1 ] - 3 );
				hi[ c ] = max( hi[ c ], a[ i + 1 ] + 3 );
			}
		}
		return { data, n, start, lo, hi };
	};

	return {
		glints: new Float32Array( glints.length ? glints : [ 0, - 1000, 0, 0, 0, 0, 0, 0 ] ),
		nGl: glints.length / 8,
		chunks: chunks.map( packC ),
		props: props.map( packC ),
		big: pack( big ),
		bigF: pack( big, 2, 1.5 ),
		small: pack( small ),
		solids: { data: new Float32Array( sol.data ), ranges: sol.ranges, nSolid: si },
		fish: new Float32Array( fish.length ? fish : [ 0, - 1000, 0, 1, 0, 0, 0, 0 ] ),
		nFish: fish.length / 8,
		mantas: new Float32Array( mantas.length ? mantas : [ 0, - 1000, 0, 1, 0, 0, 0, 0 ] ),
		nManta: mantas.length / 8,
	};
}

// ---------------------------------------------------------------- exact seakelp2 procedural shared static meshes
export function meshChunk( sd, sub = 2, det = sub > 2, LV = 0 ) {
	if ( LV > 1 && sub > 1 ) sub --;
	rseed( 100 + sd );
	const pl = [];
	for ( let i = 0; i < 4; i ++ ) {
		const q = qRand();
		pl.push( [ q[ 0 ], q[ 1 ], q[ 2 ], rr( 0.8, 0.98 ) ] );
		const l = hypot( q[ 0 ], q[ 1 ], q[ 2 ] ) || 1;
		pl[ i ][ 0 ] /= l; pl[ i ][ 1 ] /= l; pl[ i ][ 2 ] /= l;
	}
	return icosphere( sub, ( x, y, z ) => {
		const r = 1 + ( fbm( x * 1.6 + sd, y * 1.6, z * 1.6, 2 ) - 0.5 ) * 0.9 + ( det ? ( fbm( x * 4 + sd, y * 4, z * 4, 2 ) - 0.5 ) * 0.25 : 0 );
		let px = x * r, py = y * r * 0.8, pz = z * r;
		for ( const p of pl ) {
			const d = px * p[ 0 ] + py * p[ 1 ] + pz * p[ 2 ] - p[ 3 ];
			if ( d > 0 ) { px -= p[ 0 ] * d; py -= p[ 1 ] * d; pz -= p[ 2 ] * d; }
		}
		return [ px, py, pz ];
	} );
}

export function meshLathe( prof, seg, lump, ribs = 0 ) {
	const m = new SeakelpMesh(), rings = [];
	for ( const [ r, h, ao ] of prof ) {
		const ring = [];
		for ( let s = 0; s < seg; s ++ ) {
			const a = s / seg * TAU;
			const rl = r * ( 1 + lump * ( fbm( cos( a ) * 1.5 + h * 2, h * 3, sin( a ) * 1.5, 2 ) - 0.5 ) + 0.07 * cos( ribs * a + h * 1.5 ) );
			ring.push( m.v( cos( a ) * rl, h, sin( a ) * rl, ao ) );
		}
		rings.push( ring );
	}
	for ( let k = 0; k < rings.length - 1; k ++ ) for ( let s = 0; s < seg; s ++ ) {
		const s2 = ( s + 1 ) % seg;
		m.quad( rings[ k ][ s ], rings[ k + 1 ][ s ], rings[ k + 1 ][ s2 ], rings[ k ][ s2 ] );
	}
	return m;
}

export function meshCoral( fan, lo = false ) {
	rseed( 200 + fan );
	const m = new SeakelpMesh();
	const nrm = ( v ) => { const l = hypot( ...v ) || 1; return v.map( ( c ) => c / l ); };
	const br = ( p, d, r, len, depth ) => {
		const pts = [ p ]; let q = p;
		for ( let i = 0; i < 3; i ++ ) {
			d = nrm( [ d[ 0 ] + rr( - 0.3, 0.3 ), d[ 1 ] + rr( - 0.1, 0.3 ), d[ 2 ] + ( fan ? rr( - 0.05, 0.05 ) : rr( - 0.3, 0.3 ) ) ] );
			q = [ q[ 0 ] + d[ 0 ] * len / 3, q[ 1 ] + d[ 1 ] * len / 3, q[ 2 ] + d[ 2 ] * len / 3 ];
			pts.push( q );
		}
		if ( ! depth ) pts.push( [ q[ 0 ] + d[ 0 ] * r * 1.6, q[ 1 ] + d[ 1 ] * r * 1.6, q[ 2 ] + d[ 2 ] * r * 1.6 ] );
		if ( lo ) m.tube( depth ? [ pts[ 0 ], pts[ 3 ] ] : [ pts[ 0 ], pts[ 3 ], pts[ 4 ] ], ( k ) => ( k > 1 ? r * 0.36 : r * ( 1 - 0.22 * k ) ) * 1.25, 3, true, ( k ) => clamp( 1 - ( depth + 1 - k ) / 5, 0, 1 ) );
		else m.tube( pts, ( k ) => k > 3 ? r * 0.36 : r * ( 1 - 0.22 * k / 3 ), fan ? 5 : 6, true, ( k ) => clamp( 1 - ( depth + 1 - k / 3 ) / 5, 0, 1 ) );
		if ( depth > 0 ) {
			const n = 2 + ( rnd() < 0.5 ? 1 : 0 );
			for ( let i = 0; i < n; i ++ ) br( q, nrm( [ d[ 0 ] + rr( - 0.8, 0.8 ), d[ 1 ] + rr( - 0.1, 0.5 ), d[ 2 ] + ( fan ? rr( - 0.08, 0.08 ) : rr( - 0.8, 0.8 ) ) ] ), r * 0.78, len * 0.8, depth - 1 );
		}
	};
	const n0 = fan ? 1 : 2 + ( rnd() * 2 | 0 );
	for ( let i = 0; i < n0; i ++ ) br( [ rr( - 0.08, 0.08 ), 0, rr( - 0.08, 0.08 ) ], nrm( [ rr( - 0.5, 0.5 ), 1, fan ? 0 : rr( - 0.5, 0.5 ) ] ), fan ? 0.06 : 0.08, fan ? 0.5 : 0.45, 3 );
	return m;
}

export function meshTubes() {
	rseed( 210 );
	const m = new SeakelpMesh();
	for ( let i = 0; i < 9; i ++ ) {
		const a = rnd() * TAU, r0 = rr( 0, 0.28 ), h = rr( 0.45, 1.1 ), rad = rr( 0.07, 0.12 ), lean = rr( 0.05, 0.3 ), pts = [];
		for ( let k = 0; k <= 4; k ++ ) pts.push( [ cos( a ) * ( r0 + lean * k / 4 * h ), h * k / 4, sin( a ) * ( r0 + lean * k / 4 * h ) ] );
		m.tube( pts, ( k ) => rad * ( 0.8 + 0.25 * k / 4 ), 12, false, ( k ) => 0.35 + 0.65 * k / 4 );
		const e = pts[ 4 ], n = m.p.length / 3, c = m.v( e[ 0 ], e[ 1 ] - rad * 1.2, e[ 2 ], 0.05 );
		for ( let s2 = 0; s2 < 12; s2 ++ ) m.tri( n - 12 + s2, n - 12 + ( s2 + 1 ) % 12, c );
	}
	return m;
}

export function meshFluke() {
	const C = [];
	const chain = ( pts, zs ) => { for ( let i = 0; i < pts.length - 1; i ++ ) C.push( [ ...pts[ i ], ...pts[ i + 1 ], zs ] ); };
	chain( [ [ 0, - 1.6, 3.7, 1.2 ], [ 0, 1.8, 2.35, 0.98 ], [ 0, 4.6, 1.0, 0.76 ], [ 0, 6.9, 0.1, 0.6 ] ], 0.8 );
	chain( [ [ 0, 6.6, 0.1, 0.72 ], [ 1.9, 7.9, 0, 0.98 ], [ 3.9, 8.8, - 0.1, 0.9 ], [ 5.7, 9.8, - 0.25, 0.64 ], [ 7.0, 11.2, - 0.4, 0.38 ], [ 7.7, 12.8, - 0.55, 0.2 ], [ 7.9, 14.1, - 0.65, 0.1 ] ], 0.18 );
	chain( [ [ 0, 6.6, 0.1, 0.72 ], [ - 1.7, 8.3, 0.05, 0.96 ], [ - 3.3, 9.7, - 0.05, 0.88 ], [ - 4.7, 11.2, - 0.2, 0.64 ], [ - 5.6, 12.9, - 0.4, 0.38 ], [ - 6.0, 14.6, - 0.5, 0.2 ], [ - 5.9, 15.9, - 0.6, 0.1 ] ], 0.18 );
	const sdf = ( x, y, z ) => {
		let d = 1e9;
		for ( const c of C ) {
			const zs = c[ 8 ], pz = z / zs, az = c[ 2 ] / zs, bz = c[ 6 ] / zs;
			const bax = c[ 4 ] - c[ 0 ], bay = c[ 5 ] - c[ 1 ], baz = bz - az, pax = x - c[ 0 ], pay = y - c[ 1 ], paz = pz - az;
			const h = clamp( ( pax * bax + pay * bay + paz * baz ) / ( bax * bax + bay * bay + baz * baz ), 0, 1 );
			const e = ( hypot( pax - bax * h, pay - bay * h, paz - baz * h ) - mix( c[ 3 ], c[ 7 ], h ) ) * zs;
			const k = 0.45, hh = max( k - abs( d - e ), 0 ) / k;
			d = min( d, e ) - hh * hh * k * 0.25;
		}
		return d;
	};
	const vs = 0.09, ox = - 7.6, oy = - 2.6, oz = - 2.2, nx = 186, ny = 216, nz = 76, D = new Float32Array( nx * ny * nz );
	for ( let z = 0; z < nz; z ++ ) for ( let y = 0; y < ny; y ++ ) for ( let x = 0; x < nx; x ++ ) D[ x + nx * ( y + ny * z ) ] = - sdf( ox + x * vs, oy + y * vs, oz + z * vs );
	const sn = surfaceNets( D, nx, ny, nz ), smp = sampler3( D, nx, ny, nz );
	const vb = new ArrayBuffer( sn.nv * 16 ), f = new Float32Array( vb ), s = new Int8Array( vb );
	for ( let k = 0; k < sn.nv; k ++ ) {
		const x = sn.pos[ k * 3 ], y = sn.pos[ k * 3 + 1 ], z = sn.pos[ k * 3 + 2 ], e = 0.7;
		const ax = smp( x - e, y, z ) - smp( x + e, y, z );
		const ay = smp( x, y - e, z ) - smp( x, y + e, z );
		const az = smp( x, y, z - e ) - smp( x, y, z + e );
		const l = hypot( ax, ay, az ) || 1;
		f[ k * 4 ] = ox + x * vs; f[ k * 4 + 1 ] = oy + y * vs; f[ k * 4 + 2 ] = oz + z * vs;
		s[ k * 16 + 12 ] = round( ax / l * 127 );
		s[ k * 16 + 13 ] = round( ay / l * 127 );
		s[ k * 16 + 14 ] = round( az / l * 127 );
		s[ k * 16 + 15 ] = 127;
	}
	return { vb, ib: new Uint32Array( sn.idx ), nv: sn.nv };
}

export function meshShip() {
	rseed( 220 );
	const m = new SeakelpMesh(), Lh = 17, B = 5.6, Dp = 7.6;
	const hb = ( x ) => B * pow( max( 1 - pow( abs( x / Lh ), x < 0 ? 3.6 : 2.6 ), 0 ), 0.5 );
	const dp = ( x ) => Dp * ( 1 - 0.36 * pow( abs( x / Lh ), 2.5 ) );
	const sheer = ( x ) => 0.5 + ( x > 0 ? 3.0 : 3.8 ) * pow( abs( x / Lh ), 2.2 );
	const pt = ( x, ph, off = 0 ) => {
		const b = hb( x ) + off, d = dp( x ) + off, s = sheer( x );
		return [ x, s - ( d + s ) * pow( max( cos( ph ), 0 ), 0.66 ), b * Math.sign( ph ) * pow( abs( sin( ph ) ), 0.8 ) ];
	};
	const out = ( p ) => { const l = hypot( p[ 1 ] + 0.5, p[ 2 ] * 1.3 ) || 1; return [ 0, ( p[ 1 ] + 0.5 ) / l, p[ 2 ] * 1.3 / l ]; };
	const up = () => [ 0, 1, 0 ];
	const keel = [];
	for ( let i = 0; i <= 44; i ++ ) {
		const x = mix( - Lh - 1.0, Lh + 2.4, i / 44 ), e = max( abs( x ) / Lh - 0.78, 0 ) * 4.2;
		keel.push( [ x, - dp( clamp( x, - Lh, Lh ) ) - 0.3 + e * e * e * 4.2, 0 ] );
	}
	m.sweep( keel, 0.55, 0.95, up );
	for ( let x = - Lh + 0.7; x < Lh - 0.3; x += 0.8 ) {
		const a0 = rnd() < 0.1 ? rr( - 0.9, - 0.2 ) : - PI / 2, a1 = rnd() < 0.1 ? rr( 0.2, 0.9 ) : PI / 2, pts = [];
		for ( let i = 0; i <= 16; i ++ ) pts.push( pt( x, mix( a0, a1, i / 16 ) ) );
		m.sweep( pts, 0.24, 0.3, out );
	}
	const holeX = rr( - 6, 2 ), holeS = rnd() < 0.5 ? 1 : - 1;
	const BR = [ [ holeX, holeS * 0.8, 3.2, 0.42 ], [ 7, - holeS * 0.95, 2.4, 0.34 ], [ 12, holeS * 0.5, 1.7, 0.28 ], [ - 11, - holeS * 0.55, 2.1, 0.3 ] ];
	const holed = ( x, ph ) => {
		for ( const h of BR ) {
			const a = ( x - h[ 0 ] ) / h[ 2 ], b = ( ph - h[ 1 ] ) / h[ 3 ];
			if ( a * a + b * b < 1 + 0.45 * sin( x * 3.1 + ph * 9 ) ) return true;
		}
		return false;
	};
	const NS = 14, xs = [];
	for ( let x = - Lh + 0.35; x <= Lh - 0.3; x += 0.85 ) xs.push( x );
	for ( let j = 0; j < NS; j ++ ) {
		const p0 = mix( - 1.5, 1.5, j / NS ), p1 = mix( - 1.5, 1.5, ( j + 1 ) / NS ), sg = p0 + p1 < 0 ? - 1 : 1, lo = sg < 0 ? p1 : p0, hi = sg < 0 ? p0 : p1;
		let pv = null;
		for ( const x of xs ) {
			const cu = [ m.v( ...pt( x, lo, 0.27 ) ), m.v( ...pt( x, hi, 0.14 ) ), m.v( ...pt( x, lo, 0.1 ) ), m.v( ...pt( x, hi, 0.1 ) ) ];
			if ( pv && ! holed( x - 0.42, ( p0 + p1 ) / 2 ) ) {
				if ( sg > 0 ) { m.quad( pv[ 0 ], pv[ 1 ], cu[ 1 ], cu[ 0 ] ); m.quad( pv[ 2 ], cu[ 2 ], cu[ 3 ], pv[ 3 ] ); }
				else { m.quad( pv[ 0 ], cu[ 0 ], cu[ 1 ], pv[ 1 ] ); m.quad( pv[ 2 ], pv[ 3 ], cu[ 3 ], cu[ 2 ] ); }
			}
			pv = cu;
		}
	}
	for ( const sgn of [ - 1, 1 ] ) {
		let pts = [];
		for ( let x = - Lh + 0.6; x <= Lh - 0.6; x += 1 ) pts.push( pt( x, sgn * PI / 2, 0.2 ) );
		m.sweep( pts, 0.3, 0.28, up );
		for ( let j = 0; j < 3; j ++ ) {
			pts = [];
			for ( let x = - Lh + 0.4; x <= - Lh + 8.5 - j; x += 0.9 ) pts.push( [ x, sheer( x ) + 0.55 + j * 0.86, sgn * ( max( hb( x ), 2.6 ) + 0.15 ) ] );
			m.sweep( pts, 0.82, 0.09, () => [ 0, 0, sgn ] );
		}
	}
	for ( let y = - 3; y < sheer( - Lh ) + 3; y += 0.86 ) {
		const w = max( 1.2, 2.9 * sstep( - 4.5, 1.5, y ) );
		if ( rnd() < 0.9 ) m.sweep( [ [ - Lh + 0.35, y, - w ], [ - Lh + 0.35, y, w ] ], 0.82, 0.1, () => [ 1, 0, 0 ] );
	}
	for ( let x = - Lh + 2; x < Lh - 2; x += rr( 1.8, 3.2 ) ) m.sweep( [ [ x, sheer( x ) - 0.25, - hb( x ) ], [ x, sheer( x ) - 0.2, 0 ], [ x, sheer( x ) - 0.25, hb( x ) ] ], 0.26, 0.26, up );
	for ( let z = - 3.9; z <= 3.9; z += 0.62 ) {
		let x = - Lh + rr( 1, 5 );
		while ( x < Lh - 4 ) {
			const x1 = min( x + rr( 3, 9 ), Lh - 3.5 );
			if ( rnd() < 0.6 ) {
				const pts = [];
				for ( let xx = x; xx <= x1; xx += 1 ) if ( hb( xx ) > abs( z ) + 0.3 ) pts.push( [ xx, sheer( xx ) - 0.05, z ] );
				if ( pts.length > 1 ) m.sweep( pts, 0.56, 0.07, up );
			}
			x = x1 + rr( 0.5, 3 );
		}
	}
	m.sweep( [ [ 7, - Dp + 0.6, 0 ], [ 7.1, 1, 0 ], [ 7.4, 8, 0.3 ], [ 7.8, 15, 0.8 ] ], ( k ) => 0.62 - k * 0.1, ( k ) => 0.62 - k * 0.1, () => [ 1, 0, 0 ] );
	m.sweep( [ [ 7.5, 9.5, - 5.2 ], [ 7.5, 9.6, 0.3 ], [ 7.5, 9.2, 5.6 ] ], 0.26, 0.26, up );
	m.sweep( [ [ 7.7, 13.2, - 3.2 ], [ 7.7, 13.3, 3.6 ] ], 0.2, 0.2, up );
	m.sweep( [ [ - 3, - Dp + 0.6, 0 ], [ - 3.2, 1, 0.2 ], [ - 3.9, 6, 1.0 ], [ - 5.2, 9.5, 2.6 ] ], ( k ) => 0.74 - k * 0.1, ( k ) => 0.74 - k * 0.1, () => [ 1, 0, 0 ] );
	m.sweep( [ [ Lh + 1.4, 2.6, 0 ], [ Lh + 8, 5.2, 0.2 ] ], 0.34, 0.34, up );
	return m;
}

export function meshManta() {
	const m = new SeakelpMesh(), NU = 72, M = 22, rings = [];
	for ( let j = 0; j <= NU; j ++ ) {
		const u = j / NU * 2 - 1, au = abs( u );
		let zl = 0.52 - 0.74 * pow( au, 1.35 ) + 0.07 * exp( - pow( ( au - 0.13 ) / 0.05, 2 ) ) - 0.05 * exp( - pow( au / 0.05, 2 ) ) - 0.08 * pow( au, 5 );
		const zt = - 0.5 + 0.3 * pow( au, 0.8 ) + 0.02 - 0.08 * pow( au, 5 );
		if ( zl < zt + 0.004 ) zl = zt + 0.004;
		const th = 0.08 * pow( 1 - au, 1.15 ) + 0.004 + 0.12 * exp( - pow( u / 0.2, 2 ) ), ring = [];
		for ( let k = 0; k < M; k ++ ) {
			const a = k / M * TAU;
			ring.push( m.v( u, th * sin( a ) * ( 0.62 + 0.38 * cos( a ) ), mix( zt, zl, 0.5 + 0.5 * cos( a ) ), u ) );
		}
		rings.push( ring );
	}
	for ( let j = 0; j < NU; j ++ ) for ( let k = 0; k < M; k ++ ) {
		const k2 = ( k + 1 ) % M;
		m.quad( rings[ j ][ k ], rings[ j + 1 ][ k ], rings[ j + 1 ][ k2 ], rings[ j ][ k2 ] );
	}
	const tail = [];
	for ( let i = 0; i <= 8; i ++ ) tail.push( [ 0, 0, - 0.42 - i * 0.19 ] );
	const n0 = m.p.length / 3;
	m.tube( tail, ( k ) => 0.016 * ( 1 - k / 9 ), 4, true );
	for ( let k = n0; k < m.aux.length; k ++ ) m.aux[ k ] = 0;
	for ( const sx of [ - 1, 1 ] ) {
		const n1 = m.p.length / 3;
		m.tube( [ [ sx * 0.12, - 0.02, 0.48 ], [ sx * 0.135, - 0.05, 0.6 ], [ sx * 0.115, - 0.09, 0.69 ], [ sx * 0.085, - 0.125, 0.74 ] ], ( k ) => 0.045 * ( 1 - k / 4.4 ), 6, true );
		for ( let k = n1; k < m.aux.length; k ++ ) m.aux[ k ] = sx * 0.1;
	}
	return m;
}

export function meshFish() {
	const m = new SeakelpMesh();
	const X = [ 0.5, 0.3, 0.05, - 0.22, - 0.34 ], H = [ 0.01, 0.13, 0.17, 0.09, 0.035 ], Wd = [ 0.01, 0.05, 0.065, 0.03, 0.012 ], rings = [];
	for ( let i = 0; i < 5; i ++ ) {
		const r = [];
		for ( let k = 0; k < 6; k ++ ) {
			const a = k / 6 * TAU;
			r.push( m.v( X[ i ], sin( a ) * H[ i ], cos( a ) * Wd[ i ] ) );
		}
		rings.push( r );
	}
	for ( let i = 0; i < 4; i ++ ) for ( let k = 0; k < 6; k ++ ) {
		const k2 = ( k + 1 ) % 6;
		m.quad( rings[ i ][ k ], rings[ i + 1 ][ k ], rings[ i + 1 ][ k2 ], rings[ i ][ k2 ] );
	}
	const a = m.v( - 0.33, 0, 0 ), b = m.v( - 0.56, 0.2, 0 ), c = m.v( - 0.47, 0, 0 ), d = m.v( - 0.56, - 0.2, 0 );
	m.tri( a, b, c ); m.tri( a, c, d );
	return m;
}

export function buildAllSeakelpMeshes( LV = 0 ) {
	const meshes = [
		meshChunk( 1, 3, true, LV ), meshChunk( 7, 3, true, LV ), meshChunk( 13, 3, true, LV ), meshChunk( 22, 3, true, LV ),
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.34, 0, 0.6 ], [ 0.5, 0.2, 0.85 ], [ 0.6, 0.6, 1 ], [ 0.55, 0.95, 1 ], [ 0.47, 1.08, 1 ], [ 0.38, 1.1, 0.9 ], [ 0.3, 1.0, 0.45 ], [ 0.26, 0.6, 0.15 ], [ 0, 0.35, 0.05 ] ], 18, 0.3, 9 ),
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.2, 0, 0.6 ], [ 0.26, 0.5, 0.85 ], [ 0.4, 1.25, 1 ], [ 0.4, 1.42, 1 ], [ 0.33, 1.48, 0.9 ], [ 0.26, 1.38, 0.4 ], [ 0.18, 0.8, 0.12 ], [ 0, 0.5, 0.05 ] ], 16, 0.35, 8 ),
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.5, 0, 0.7 ], [ 0.72, 0.18, 1 ], [ 0.74, 0.38, 1 ], [ 0.62, 0.5, 0.9 ], [ 0.48, 0.42, 0.45 ], [ 0.4, 0.2, 0.15 ], [ 0, 0.14, 0.06 ] ], 18, 0.25, 10 ),
		meshCoral( 0, LV > 1 ), meshCoral( 1, LV > 1 ), meshTubes(),
	].map( ( m ) => m.build() );

	meshes.push(
		meshFluke(),
		meshShip().build(),
		meshManta().build(),
		meshFish().build(),
		meshChunk( 3, 2, false, LV ).build(),
		meshChunk( 11, 2, false, LV ).build(),
		meshChunk( 29, 2, false, LV ).build(),
		meshChunk( 5, 3, true, LV ).build(),
		meshChunk( 17, 3, true, LV ).build(),
		meshChunk( 41, 3, true, LV ).build(),
		meshChunk( 9, 1, false, LV ).build(),
		meshCoral( 0, true ).build(),
		meshCoral( 1, true ).build(),
		meshChunk( 5, 2, true, LV ).build(),
		meshChunk( 17, 2, true, LV ).build(),
		meshChunk( 41, 2, true, LV ).build(),
	);
	return meshes;
}
