	b.smoothTube( trunkPts, ( t ) => trunkR * ( 1.15 - 0.5 * t ), isLod ? 5 : 9, barkCol, ( t ) => t * t * 0.008 );

	// ---- limbs fanning from the trunk top into the crown lobes
	const crownR = height * ( 0.46 + rand() * 0.1 );
	const crownH = crownR * 0.55;
	const lobes = [];
	const limbCount = isLod ? 3 : 4 + ( ( rand() * 2 ) | 0 );
	for ( let i = 0; i < limbCount; i ++ ) {

		const a = ( i / limbCount ) * Math.PI * 2 + rand() * 0.8;
		const reach = crownR * ( 0.45 + rand() * 0.4 );
		const tip = new Vector3( trunkTop.x + Math.cos( a ) * reach, trunkTop.y + crownH * ( 0.35 + rand() * 0.7 ), trunkTop.z + Math.sin( a ) * reach );
		const mid = new Vector3( trunkTop.x + Math.cos( a ) * reach * 0.35, trunkTop.y + crownH * 0.75, trunkTop.z + Math.sin( a ) * reach * 0.35 );
		const pts = _bez( trunkTop, mid, new Vector3( ( mid.x + tip.x ) * 0.5, tip.y + 0.3, ( mid.z + tip.z ) * 0.5 ), tip, isLod ? 3 : 6, isLod ? 0 : 0.18, rand );
		b.smoothTube( pts, ( t ) => trunkR * ( 0.62 - 0.45 * t ), isLod ? 4 : 6, barkCol, ( t ) => 0.008 + t * 0.02 );
		lobes.push( { c: tip.clone(), r: crownR * ( 0.42 + 0.14 * rand() ) } );

		// aerial drop roots hanging straight down from the limbs (Rhizophora's pencil roots)
		if ( ! isLod ) {

			const drops = rand() < 0.7 ? 1 + ( ( rand() * 2 ) | 0 ) : 0;
			for ( let d = 0; d < drops; d ++ ) {

				const tt = 0.35 + rand() * 0.5;
				const src = pts[ Math.min( pts.length - 1, Math.round( tt * ( pts.length - 1 ) ) ) ];
				const end = new Vector3( src.x + ( rand() - 0.5 ) * 0.4, WATER, src.z + ( rand() - 0.5 ) * 0.4 );
				const dp = _bez( src, new Vector3( src.x, src.y * 0.7, src.z ), new Vector3( end.x, src.y * 0.3, end.z ), end, 5 );
				b.smoothTube( dp, ( t ) => 0.022 + t * 0.012, 3, rootCol, ( t ) => 0.012 * Math.sin( t * Math.PI ) );

			}

		}

	}
	lobes.push( { c: new Vector3( trunkTop.x, trunkTop.y + crownH * 0.85, trunkTop.z ), r: crownR * 0.6 } );
	for ( let i = 0; i < 4; i ++ ) {

		const a = rand() * Math.PI * 2;
		const d = crownR * ( 0.55 + rand() * 0.35 );
		lobes.push( { c: new Vector3( trunkTop.x + Math.cos( a ) * d, trunkTop.y + crownH * ( 0.2 + rand() * 0.5 ), trunkTop.z + Math.sin( a ) * d ), r: crownR * ( 0.36 + 0.14 * rand() ) } );

	}

	// ---- the prop-root cage: roots spring from the lower trunk at staggered heights; the
	// higher a root starts, the further it arches. Each one leaves the trunk almost level,
	// bows up and out, then curves down to enter the water close to vertical.
	const rootCount = isLod ? 8 : 18 + ( ( rand() * 6 ) | 0 );
	const trunkAt = ( y ) => {

		// point on the trunk axis at height y (trunkPts are monotone in y)
		for ( let i = 1; i < trunkPts.length; i ++ ) {

			if ( trunkPts[ i ].y >= y ) {

				const p = trunkPts[ i - 1 ], q = trunkPts[ i ];
				const f = ( y - p.y ) / Math.max( q.y - p.y, 1e-4 );
				return new Vector3().lerpVectors( p, q, f );

			}

		}
		return trunkPts[ trunkPts.length - 1 ].clone();

	};
	for ( let i = 0; i < rootCount; i ++ ) {

		const ang = ( i / rootCount ) * Math.PI * 2 + ( rand() - 0.5 ) * 0.5;
		const dx = Math.cos( ang ), dz = Math.sin( ang );
		const y0 = 0.7 + Math.pow( rand(), 0.8 ) * Math.min( 2.6, height * 0.28 );
		const base = trunkAt( y0 );
		const spread = 1.0 + ( y0 - 0.5 ) * 1.05 + rand() * 1.1;
		const rise = 0.25 + rand() * 0.45;
		const p0 = new Vector3( base.x + dx * trunkR * 0.7, y0, base.z + dz * trunkR * 0.7 );
		const p1 = new Vector3( base.x + dx * spread * 0.42, y0 + rise, base.z + dz * spread * 0.42 );
		const p2 = new Vector3( base.x + dx * spread * 0.98, y0 * 0.55 + rise * 0.5, base.z + dz * spread * 0.98 );
		const p3 = new Vector3( base.x + dx * spread * 1.06, WATER, base.z + dz * spread * 1.06 );
		const pts = _bez( p0, p1, p2, p3, SEG, isLod ? 0 : 0.14, rand );
		const r0 = 0.06 + rand() * 0.035;
		b.smoothTube( pts, ( t ) => r0 * ( 1 - 0.4 * t ) + ( t > 0.9 ? ( t - 0.9 ) * 0.25 : 0 ), isLod ? 3 : 5, rootCol, () => 0 );

		// second-generation arch springing from the outer bow of the root
		if ( ! isLod && rand() < 0.55 ) {

			const fi = Math.round( SEG * ( 0.42 + rand() * 0.18 ) );
			const fp = pts[ fi ];
			const side = ( rand() < 0.5 ? 1 : - 1 ) * ( 0.35 + rand() * 0.5 );
			const fx = dx - dz * side, fz = dz + dx * side;
			const fl = Math.hypot( fx, fz );
			const ex = fx / fl, ez = fz / fl;
			const reach = 0.8 + rand() * 1.0;
			const q3 = new Vector3( fp.x + ex * reach, WATER, fp.z + ez * reach );
			const fpts = _bez( fp,
				new Vector3( fp.x + ex * reach * 0.45, fp.y + 0.18, fp.z + ez * reach * 0.45 ),
				new Vector3( fp.x + ex * reach * 0.95, fp.y * 0.4, fp.z + ez * reach * 0.95 ),
				q3, 6, 0.08, rand );
			b.smoothTube( fpts, ( t ) => r0 * 0.62 * ( 1 - 0.35 * t ), 4, ( t ) => rootCol( 0.35 + t * 0.65 ), () => 0 );

		}

	}

	// broad, dense, dark glossy canopy (deep green underside, olive sunlit top)
	populateLeafCrown( b, rand, lobes, new Vector3( trunkTop.x, trunkTop.y + crownH * 0.4, trunkTop.z ), crownH, isLod ? 14 : 15, 4, isLod,
		col( 0.11, 0.21, 0.07 ), col( 0.36, 0.50, 0.18 ), 1.0, 0.022, 0.7 );
	return b;

}

// 6. Ancient Buttressed Bald Cypress Swamp Giant (THE signature towering hero tree of Image 1 "STILLWATER"!)
export function buildBaldCypress( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const height = 16.0 + rand() * 10.5;
	const leanAng = rand() * Math.PI * 2;
	const bend = ( rand() - 0.5 ) * 0.07 * height;
	const bx = Math.cos( leanAng ) * bend, bz = Math.sin( leanAng ) * bend;
	const r0 = height * 0.030;
	const segs = isLod ? 4 : 9;
	const pts = [], radii = [];

	const spine = ( t ) => new Vector3(
		bx * t * t + Math.sin( t * 4.5 + seed ) * 0.14,
		- 1.45 + ( height + 1.45 ) * t,
		bz * t * t
	);
	for ( let i = 0; i <= segs; i ++ ) {

		const t = i / segs;
		pts.push( spine( t ) );
		// Dramatic bottle-shaped swollen swamp cypress buttress flaring strongly near the waterline!
		const flare = 1 + 2.15 * Math.pow( Math.max( 0, 1 - t * 3.4 ), 2.2 );
		radii.push( r0 * ( 1 - 0.72 * t ) * flare );

	}
	const cypressBark = ( t ) => col( 0.24, 0.21, 0.17 ).lerp( col( 0.42, 0.38, 0.31 ), Math.min( 1, t * 2.2 ) );
	b.tube( pts, radii, isLod ? 5 : 9, cypressBark, ( t ) => t * t * 0.010 );

	// Sculpted radial fluted buttress ribs anchoring deep into dark swamp water
	const ribs = isLod ? 4 : 7;
	for ( let i = 0; i < ribs; i ++ ) {

		const a = ( i / ribs ) * Math.PI * 2 + ( rand() - 0.5 ) * 0.35;
		const spread = r0 * ( 2.6 + rand() * 1.9 );
		const topH = height * ( 0.15 + rand() * 0.10 );
		b.tube(
			[
				new Vector3( Math.cos( a ) * r0 * 0.55, topH, Math.sin( a ) * r0 * 0.55 ),
				new Vector3( Math.cos( a ) * spread * 0.52, topH * 0.34, Math.sin( a ) * spread * 0.52 ),
				new Vector3( Math.cos( a ) * spread, - 1.5, Math.sin( a ) * spread ),
			],
			[ r0 * 0.42, r0 * 0.52, r0 * 0.22 ],
			isLod ? 3 : 5,
			( t ) => col( 0.34, 0.30, 0.24 ).lerp( col( 0.16, 0.15, 0.12 ), t ),
			() => 0
		);

	}

	// Tiered horizontal picturesque swamp cypress limbs + feathery flat-topped foliage + hanging moss filaments
	const lobes = [];
	const tierCount = isLod ? 4 : 7;
	for ( let ti = 0; ti < tierCount; ti ++ ) {

		const frac = ti / ( tierCount - 1 );
		const hT = 0.44 + frac * 0.54;
		const fork = spine( hT );
		const branchesInTier = ti === tierCount - 1 ? 1 : ( isLod ? 2 : 3 );
		const reach = height * ( 0.28 - frac * 0.12 ) * ( 0.85 + rand() * 0.32 );

		for ( let bi = 0; bi < branchesInTier; bi ++ ) {

			const a = ( ti * 2.1 + ( bi / branchesInTier ) * Math.PI * 2 ) + rand() * 0.5;
			const r = ti === tierCount - 1 ? reach * 0.25 : reach * ( 0.72 + rand() * 0.35 );
			const tip = new Vector3( fork.x + Math.cos( a ) * r, fork.y + r * ( 0.12 + rand() * 0.14 ), fork.z + Math.sin( a ) * r );

			if ( ! isLod && r > 0.8 ) {

				const mid = new Vector3().lerpVectors( fork, tip, 0.52 );
				mid.y += r * 0.08;
				b.tube( [ fork, mid, tip ], [ r0 * ( 0.34 - frac * 0.14 ), r0 * 0.18, r0 * 0.07 ], 5, cypressBark, ( t ) => 0.005 + t * 0.01 );

				// Delicate swaying Spanish moss festoons draped under horizontal cypress boughs (solid moss tendrils)
				const mossDrops = 2 + ( ( rand() * 2 ) | 0 );
				for ( let m = 0; m < mossDrops; m ++ ) {

					const mt = 0.35 + rand() * 0.55;
					const mp = new Vector3().lerpVectors( fork, tip, mt );
					const mLen = 1.6 + rand() * 2.8;
					const mw = 0.14 + rand() * 0.12;
					const mCol = col( 0.46, 0.50, 0.37 ).lerp( col( 0.56, 0.58, 0.44 ), rand() );
					// Crossed delicate narrow moss ribbons (uv.x = 2.1 -> solid sage-silver festoon, zero alpha artifacts)
					b.plane( mp.x, mp.y - mLen, mp.z, mw, mLen, rand() * Math.PI, 0, mCol, 0.01, 0.11, null, 2.1, 2.3, 0, 1 );
					b.plane( mp.x, mp.y - mLen, mp.z, mw * 0.75, mLen * 0.82, rand() * Math.PI + 1.5, 0, mCol.clone().multiplyScalar( 0.88 ), 0.01, 0.12, null, 2.1, 2.3, 0, 1 );

				}

			}

			lobes.push( { c: tip, r: height * ( 0.135 - frac * 0.025 ) * ( 0.85 + rand() * 0.32 ) } );

		}

	}

	const topC = spine( 0.78 );
	populateLeafCrown(
		b, rand, lobes, topC, height * 0.32,
		11, 3, isLod,
		col( 0.30, 0.42, 0.19 ), col( 0.64, 0.76, 0.36 ),
		1.26, 0.025, 0.56
	);
	return b;

}

// 7. Gossamer Hanging Spanish Moss Curtains (Alpha-tested tattered garlands drifting under swamp boughs, Image 1!)
export function buildSpanishMoss( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const drapes = isLod ? 3 : 6;
	for ( let i = 0; i < drapes; i ++ ) {

		const a = ( i / drapes ) * Math.PI * 2 + rand() * 0.5;
		const dist = 0.6 + rand() * 2.8;
		const px = Math.cos( a ) * dist;
		const pz = Math.sin( a ) * dist;
		const py = ( rand() - 0.3 ) * 2.4;
		const w = 0.75 + rand() * 0.75;
		const h = 2.2 + rand() * 2.8;
		const yaw = rand() * Math.PI;
		const c = col( 0.62, 0.66, 0.50 ).lerp( col( 0.76, 0.78, 0.62 ), rand() );
		b.curtain( px, py, pz, w, h, yaw, c, 0.11 );
		if ( ! isLod ) b.curtain( px, py - 0.15, pz, w * 0.8, h * 0.85, yaw + Math.PI * 0.5, c.clone().multiplyScalar( 0.9 ), 0.12 );

	}
	return b;

}

// 8. Lush Tropical Shrub / Coastal Bush
export function buildShrub( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const height = 1.2 + rand() * 1.55;
	const spread = height * ( 0.62 + rand() * 0.28 );
	const center = new Vector3( 0, height * 0.45, 0 );
	const lobes = [ { c: new Vector3( 0, height * 0.62, 0 ), r: height * 0.44 } ];
	for ( let i = 0; i < 4; i ++ ) {

		const ang = ( i / 4 ) * Math.PI * 2 + rand() * 0.9;
		const d = spread * ( 0.48 + 0.32 * rand() );
		const r = height * ( 0.32 + 0.14 * rand() );
		lobes.push( { c: new Vector3( Math.cos( ang ) * d, r * 0.92, Math.sin( ang ) * d ), r } );
		if ( ! isLod ) {

			b.tube(
				[
					new Vector3( 0, - 0.2, 0 ),
					new Vector3( Math.cos( ang ) * d * 0.5, r * 0.55, Math.sin( ang ) * d * 0.5 ),
					new Vector3( Math.cos( ang ) * d * 0.85, r * 0.88, Math.sin( ang ) * d * 0.85 ),
				],
				[ 0.045, 0.03, 0.015 ], 4,
				() => col( 0.26, 0.21, 0.15 ),
				() => 0.004
			);

		}

	}
	populateLeafCrown( b, rand, lobes, center, height * 0.5, 9, 3, isLod, col( 0.20, 0.36, 0.14 ), col( 0.54, 0.72, 0.30 ), 1.08, 0.030 );
	return b;

}

// 9. Lush Tropical Fern Rosette (fixed frond UV!)
export function buildFern( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const size = 1.0 + rand() * 0.75;
	const count = isLod ? 6 : 11;
	for ( let i = 0; i < count; i ++ ) {

		const yaw = ( i / count ) * Math.PI * 2 + ( rand() - 0.5 ) * 0.42;
		const len = size * ( 0.82 + rand() * 0.48 );
		const pitch = 0.78 + rand() * 0.42;
		const droop = 1.05 + rand() * 0.45;
		const tint = col( 0.62, 0.82, 0.40 ).lerp( col( 0.86, 0.96, 0.56 ), rand() );
		const twist = ( rand() - 0.5 ) * 0.32;
		b.frond( new Vector3( Math.cos( yaw ) * 0.04, 0, Math.sin( yaw ) * 0.04 ), yaw, len, len * 0.42, pitch, droop, isLod ? 2 : 5, tint, 0.055, 0.10, twist );

	}
	return b;

}

// 10. Calamites / Giant Marsh Horsetail Stand
export function buildCalamites( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const stems = isLod ? 5 : 10;
	for ( let s = 0; s < stems; s ++ ) {

		const ang = ( s / stems ) * Math.PI * 2 + rand() * 0.5;
		const rad = Math.sqrt( rand() ) * 0.72;
		const ox = Math.cos( ang ) * rad, oz = Math.sin( ang ) * rad;
		const h = 1.9 + rand() * 2.3;
		const lean = ( 0.04 + rand() * 0.14 ) * h;
		const la = rand() * Math.PI * 2;
		const lx = Math.cos( la ) * lean, lz = Math.sin( la ) * lean;
		const r0 = 0.04 + rand() * 0.025;
		const segs = 5;
		const pts = [], radii = [];
		for ( let i = 0; i <= segs; i ++ ) {

			const t = i / segs;
			pts.push( new Vector3( ox + lx * t * t, - 0.55 + ( h + 0.55 ) * t, oz + lz * t * t ) );
			radii.push( r0 * ( 1 - 0.56 * t ) );

		}
		b.tube( pts, radii, isLod ? 4 : 5, ( t ) => col( 0.24, 0.36, 0.14 ).lerp( col( 0.40, 0.54, 0.22 ), t ), ( t ) => 0.035 * t * t );
		for ( let i = 1; i <= segs; i ++ ) {

			const t = i / ( segs + 0.35 );
			const wx = ox + lx * t * t, wy = - 0.55 + ( h + 0.55 ) * t, wz = oz + lz * t * t;
			if ( wy < 0.05 ) continue;
			const whorl = isLod ? 4 : 6;
			const wLen = ( 0.34 + 0.22 * ( 1 - Math.abs( t - 0.55 ) * 1.5 ) ) * ( h / 2.8 );
			const tint = col( 0.26, 0.42, 0.14 ).lerp( col( 0.46, 0.60, 0.22 ), t );
			for ( let k = 0; k < whorl; k ++ ) {

				const yaw = ( k / whorl ) * Math.PI * 2 + i * 0.4 + rand() * 0.2;
				const ux = Math.cos( yaw ), uz = Math.sin( yaw );
				const px = - uz * 0.014, pz = ux * 0.014;
				// Lightweight single-triangle tapered horsetail needle (12x fewer triangles than tubes!)
				const a = b.v( wx - px, wy, wz - pz, 0, 1, 0, 2.0, t, tint, 0.025 * t );
				const c = b.v( wx + px, wy, wz + pz, 0, 1, 0, 2.5, t, tint, 0.025 * t );
				const tip = b.v( wx + ux * wLen, wy + wLen * 0.42, wz + uz * wLen, 0, 1, 0, 2.25, Math.min( 1, t + 0.15 ), tint.clone().multiplyScalar( 1.12 ), 0.055 * t );
				b.idx.push( a, c, tip );

			}

		}

	}
	return b;

}

// 11. Fountain Sedge / Tussock Grass Clump (solid curved blades, zero alpha discard)
export function buildSedge( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const blades = isLod ? 8 : 18;
	for ( let i = 0; i < blades; i ++ ) {

		const yaw = ( i / blades ) * Math.PI * 2 + ( rand() - 0.5 ) * 0.45;
		const r = Math.sqrt( rand() ) * 0.28;
		const ox = Math.cos( yaw ) * r, oz = Math.sin( yaw ) * r;
		const len = 0.65 + rand() * 0.85;
		const width = ( 0.032 + rand() * 0.022 ) * ( isLod ? 1.45 : 1.0 );
		const pitch0 = 1.08 + rand() * 0.22;
		const droop = 1.15 + rand() * 0.5;
		const segs = isLod ? 2 : 4;
		const cBase = col( 0.18, 0.28, 0.10 );
		const cTip = col( 0.36, 0.48, 0.18 ).lerp( col( 0.58, 0.52, 0.26 ), rand() * 0.5 );

		const ux = Math.cos( yaw ), uz = Math.sin( yaw );
		const px = - uz, pz = ux;
		let x = ox, y = - 0.06, z = oz;
		const step = len / segs;
		const rows = [];
		for ( let s = 0; s <= segs; s ++ ) {

			const t = s / segs;
			const elev = pitch0 - droop * Math.pow( t, 1.65 );
			const ce = Math.cos( elev ), se = Math.sin( elev );
			const halfW = width * ( 1 - t * 0.88 );
			const c = cBase.clone().lerp( cTip, t );
			const sw = 0.075 * t * t;
			const v0 = b.v( x - px * halfW, y, z - pz * halfW, - pz * 0.3, 0.85, px * 0.3, 2.0, t, c, sw );
			const v1 = b.v( x + px * halfW, y, z + pz * halfW, pz * 0.3, 0.85, - px * 0.3, 2.5, t, c, sw );
			rows.push( [ v0, v1 ] );
			x += ce * ux * step;
			y += se * step;
			z += ce * uz * step;

		}
		for ( let s = 0; s < segs; s ++ ) b.quad( rows[ s ][ 0 ], rows[ s ][ 1 ], rows[ s + 1 ][ 1 ], rows[ s + 1 ][ 0 ] );

	}
	return b;

}

// 12. Tall Marsh Reeds & Velvety Cattails (Swamp / Bayou / Lake edges, Image 1 + island29!)
export function buildReedStand( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const blades = isLod ? 10 : 24;
	for ( let i = 0; i < blades; i ++ ) {

		const ang = rand() * Math.PI * 2;
		const rad = Math.sqrt( rand() ) * 0.62;
		const ox = Math.cos( ang ) * rad, oz = Math.sin( ang ) * rad;
		const h = ( 1.35 + rand() * 1.55 ) * ( isLod ? 1.08 : 1.0 );
		const bend = 0.08 + rand() * 0.26;
		const bAng = rand() * Math.PI * 2;
		const halfW = ( 0.032 + rand() * 0.026 ) * ( isLod ? 1.8 : 1.0 );
		const fAng = rand() * Math.PI;
		const fx = Math.cos( fAng ) * halfW, fz = Math.sin( fAng ) * halfW;
		const dry = rand() < 0.18;
		const c0 = dry ? col( 0.42, 0.36, 0.20 ) : col( 0.16, 0.26, 0.10 );
		const c1 = dry
			? col( 0.58, 0.49, 0.28 )
			: col( 0.34, 0.48, 0.18 ).lerp( col( 0.46, 0.52, 0.22 ), rand() * 0.5 );

		const segs = isLod ? 2 : 4;
		const rows = [];
		for ( let s = 0; s <= segs; s ++ ) {

			const t = s / segs;
			const arch = bend * t * t * h;
			const px = ox + Math.cos( bAng ) * arch;
			const pz = oz + Math.sin( bAng ) * arch;
			const py = - 0.65 + ( h + 0.65 ) * t * ( 1 - 0.06 * t * t );
			const wMul = 1 - t * 0.92;
			const c = c0.clone().lerp( c1, t );
			const sw = 0.055 * t * t;
			const nx = - Math.sin( fAng ), nz = Math.cos( fAng );
			rows.push( [
				b.v( px - fx * wMul, py, pz - fz * wMul, nx, 0.38, nz, 2.0, t, c, sw ),
				b.v( px + fx * wMul, py, pz + fz * wMul, nx, 0.38, nz, 2.5, t, c, sw ),
			] );

		}
		for ( let s = 0; s < segs; s ++ ) b.quad( rows[ s ][ 0 ], rows[ s ][ 1 ], rows[ s + 1 ][ 1 ], rows[ s + 1 ][ 0 ] );

		// Velvety dark brown cattail flower head on ~26% of tall stalks
		if ( ! isLod && rand() < 0.26 ) {

			const arch = bend * 0.68 * h;
			const cx = ox + Math.cos( bAng ) * arch;
			const cz = oz + Math.sin( bAng ) * arch;
			const yBot = h * 0.72;
			const yTop = h * 0.90;
			b.tube(
				[ new Vector3( cx, yBot, cz ), new Vector3( cx, yTop, cz ) ],
				[ 0.032, 0.030 ], 5,
				() => col( 0.30, 0.18, 0.10 ),
				() => 0.042
			);

		}

	}
	return b;

}

// 13. Floating Swamp Water Lily Pads & Creamy-White / Blush Lotus Blossoms (Image 1 foreground!)
export function buildLilyPadCluster( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const pads = isLod ? 8 : 11 + ( ( rand() * 10 ) | 0 );

	for ( let i = 0; i < pads; i ++ ) {

		const ang = rand() * Math.PI * 2;
		const dist = Math.sqrt( rand() ) * 2.15;
		const px = Math.cos( ang ) * dist;
		const pz = Math.sin( ang ) * dist;
		const rad = 0.16 + rand() * 0.30;
		const rot = rand() * Math.PI * 2;
		const ruffled = rand() < 0.25;
		const baseCol = ruffled
			? col( 0.32, 0.50, 0.18 ).lerp( col( 0.44, 0.60, 0.24 ), rand() )
			: col( 0.20, 0.36, 0.13 ).lerp( col( 0.36, 0.50, 0.18 ), rand() );
		if ( ! ruffled && rand() < 0.18 ) baseCol.lerp( col( 0.48, 0.28, 0.16 ), 0.42 );

		const y = 0.025 + rand() * 0.014;
		// Solid geometry (uv.x = 2.0..2.5), gentle water bobbing encoded in sway = 0.015
		const center = b.v( px, y + ( ruffled ? 0.022 : 0.004 ), pz, 0, 1, 0, 2.2, 0.01, baseCol, 0.015 );
		const segs = isLod ? 7 : 12;
		const notch = ruffled ? 0.08 : 0.46;
		const rim = [];
		for ( let s = 0; s <= segs; s ++ ) {

			const g = notch * 0.5 + ( s / segs ) * ( Math.PI * 2 - notch );
			const rr = rad * ( ruffled ? 0.76 + 0.24 * Math.abs( Math.sin( g * 4 ) ) : 0.94 + 0.06 * Math.sin( g * 5 + i ) );
			const dy = ruffled ? 0.036 * Math.abs( Math.sin( g * 4 ) ) : 0.010 * Math.sin( g * 3 );
			rim.push( b.v(
				px + Math.cos( g + rot ) * rr,
				y + dy,
				pz + Math.sin( g + rot ) * rr,
				0, 1, 0, 2.2, 0.01,
				baseCol.clone().multiplyScalar( 0.82 ), 0.015
			) );

		}
		for ( let s = 0; s < segs; s ++ ) b.idx.push( center, rim[ s + 1 ], rim[ s ] );

		// Sculpted blooming water-lily lotus flower on ~20% of flat pads
		if ( ! isLod && ! ruffled && rand() < 0.20 ) {

			const petalCol = rand() < 0.65 ? col( 0.96, 0.94, 0.88 ) : col( 0.96, 0.68, 0.76 );
			for ( let p = 0; p < 8; p ++ ) {

				const pa = ( p / 8 ) * Math.PI * 2 + rand() * 0.25;
				b.plane(
					px + Math.cos( pa ) * 0.03, y + 0.018, pz + Math.sin( pa ) * 0.03,
					0.065, 0.14, pa - Math.PI * 0.5, 0.72,
					petalCol, 0.018, 0.015,
					new Vector3( Math.cos( pa ) * 0.4, 0.92, Math.sin( pa ) * 0.4 ).normalize()
				);

			}
			b.blob( px, y + 0.055, pz, 0.030, 0.022, 0.030, 1, 0, () => col( 0.96, 0.78, 0.24 ), seed + i );

		}

	}
	return b;

}

// 14. Cypress Knees (Pneumatophores emerging from shallow swamp blackwater & muddy banks, Image 1!)
export function buildCypressKnees( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const count = isLod ? 4 : 7 + ( ( rand() * 4 ) | 0 );
	for ( let i = 0; i < count; i ++ ) {

		const ang = rand() * Math.PI * 2;
		const dist = Math.sqrt( rand() ) * 1.45;
		const ox = Math.cos( ang ) * dist, oz = Math.sin( ang ) * dist;
		const h = 0.35 + rand() * 0.95;
		const r0 = 0.08 + rand() * 0.08;
		const tilt = ( rand() - 0.5 ) * 0.14;
		b.tube(
			[
				new Vector3( ox, - 0.75, oz ),
				new Vector3( ox + tilt * 0.4, h * 0.45, oz + tilt * 0.3 ),
				new Vector3( ox + tilt, h, oz - tilt * 0.4 ),
			],
			[ r0 * 1.55, r0 * 0.85, r0 * 0.28 ],
			isLod ? 4 : 6,
			( t ) => col( 0.16, 0.14, 0.11 ).lerp( col( 0.34, 0.30, 0.23 ), t ),
			() => 0
		);

	}
	return b;

}

// 15. Dread Swamp Dead Snag / Skeletal Ghost Tree (Image 1 + island29!)
export function buildDeadSnag( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const bent = ( seed & 1 ) === 1;
	const woodCol = ( t ) => col( 0.22, 0.20, 0.17 ).lerp( col( 0.54, 0.52, 0.46 ), t );

	if ( bent ) {

		const h = 3.8 + rand() * 2.4;
		b.tube(
			[ new Vector3( 0, - 1.1, 0 ), new Vector3( 0.12, h * 0.5, 0.06 ), new Vector3( 0.18, h, 0.04 ) ],
			[ 0.34, 0.24, 0.17 ], isLod ? 5 : 7, woodCol, () => 0
		);
		const span = 4.8 + rand() * 3.0;
		const a = rand() * Math.PI * 2;
		const ex = Math.cos( a ) * span, ez = Math.sin( a ) * span;
		b.tube(
			[ new Vector3( 0.15, h - 0.2, 0.04 ), new Vector3( ex * 0.52, h * 0.56, ez * 0.52 ), new Vector3( ex, 0.55, ez ) ],
			[ 0.16, 0.12, 0.065 ], isLod ? 5 : 7, woodCol, () => 0
		);
		for ( let k = 0; k < 3; k ++ ) {

			const la = a + ( k - 1 ) * 0.65;
			b.tube(
				[ new Vector3( ex, 0.55, ez ), new Vector3( ex + Math.cos( la ) * 1.4, 0.25 + ( k & 1 ) * 0.65, ez + Math.sin( la ) * 1.4 ) ],
				[ 0.055, 0.018 ], 4, woodCol, () => 0
			);

		}

	} else {

		const h = 6.5 + rand() * 7.5;
		const tx = ( rand() - 0.5 ) * 1.1, tz = ( rand() - 0.5 ) * 1.1;
		b.tube(
			[ new Vector3( 0, - 1.2, 0 ), new Vector3( tx * 0.35, h * 0.48, tz * 0.35 ), new Vector3( tx, h, tz ) ],
			[ 0.36, 0.20, 0.065 ], isLod ? 5 : 7, woodCol, () => 0
		);
		const limbs = isLod ? 3 : 4 + ( ( rand() * 3 ) | 0 );
		for ( let i = 0; i < limbs; i ++ ) {

			const f = 0.42 + rand() * 0.44;
			const a = rand() * Math.PI * 2;
			const len = h * ( 0.18 + rand() * 0.22 );
			const p0 = new Vector3( tx * f, h * f, tz * f );
			const p1 = new Vector3( p0.x + Math.cos( a ) * len, p0.y + len * ( 0.45 + rand() * 0.35 ), p0.z + Math.sin( a ) * len );
			b.tube( [ p0, p1 ], [ 0.095, 0.022 ], 5, woodCol, () => 0 );

			if ( ! isLod && rand() < 0.6 ) {

				const mLen = 1.4 + rand() * 1.8;
				const mp = new Vector3().lerpVectors( p0, p1, 0.65 );
				b.plane( mp.x, mp.y - mLen, mp.z, 0.14, mLen, rand() * Math.PI, 0, col( 0.48, 0.52, 0.39 ), 0.01, 0.11, null, 2.1, 2.3, 0, 1 );

			}

		}

	}
	return b;

}

// 16. Moss-Draped Fallen Swamp Log / Bleached Coastal Driftwood
export function buildFallenLog( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const len = 4.2 + rand() * 5.2;
	const r = 0.24 + rand() * 0.18;
	const bow = ( rand() - 0.5 ) * 0.75;
	b.tube(
		[
			new Vector3( - len * 0.5, 0.14, 0 ),
			new Vector3( 0, 0.22, bow ),
			new Vector3( len * 0.5, 0.06, bow * 0.4 ),
		],
		[ r * 1.28, r, r * 0.66 ],
		isLod ? 5 : 7,
		( t ) => col( 0.44, 0.46, 0.34 ).lerp( col( 0.34, 0.32, 0.26 ), t ),
		() => 0
	);
	if ( ! isLod ) {

		for ( let i = 0; i < 2; i ++ ) {

			const u = - 0.22 + i * 0.46;
			const px = u * len;
			const pz = bow * ( 1 - Math.abs( u ) );
			const ang = ( i ? 1 : - 1 ) * ( 0.7 + rand() * 0.55 );
			const bl = 0.65 + rand() * 0.85;
			b.tube(
				[
					new Vector3( px, 0.20, pz ),
					new Vector3( px + Math.cos( ang ) * bl, 0.48 + rand() * 0.38, pz + Math.sin( ang ) * bl ),
				],
				[ r * 0.42, r * 0.15 ], 5,
				() => col( 0.38, 0.37, 0.30 ), () => 0
			);

		}

	}
	return b;

}

// 17. Fractured rock / boulder: an icosphere carved by random PLANAR CUTS (flat fracture faces,
// crisp edges, blocky joints), low-frequency lumps, a seated base, flat-ish facet shading.
// Three families by seed: weathered rounded boulder, angular blocky stone, tall split slab.
// uv.x = 3.2 marks rock for the flora shader's procedural rock surface (grain, cracks,
// lichen, moss on the up-facing facets, wet / algae band at the waterline).
export function buildBoulder( seed, isLod ) {

	const rand = mulberry32( seed );
	const b = new FloraBuilder();
	const kind = seed % 3;
	const ico = new IcosahedronGeometry( 1, isLod ? 1 : 3 );
	const pos = ico.getAttribute( 'position' );
	const R = kind === 0 ? [ 1.25 + rand() * 0.4, 0.8 + rand() * 0.3, 1.05 + rand() * 0.35 ]
		: kind === 1 ? [ 1.1 + rand() * 0.3, 0.95 + rand() * 0.35, 1.0 + rand() * 0.3 ]
			: [ 0.75 + rand() * 0.2, 1.5 + rand() * 0.5, 1.0 + rand() * 0.25 ];
	const cuts = [];
	const nCuts = kind === 0 ? 7 : kind === 1 ? 11 : 9;
	for ( let i = 0; i < nCuts; i ++ ) {

		const az = rand() * Math.PI * 2;
		const el = ( rand() - 0.35 ) * ( kind === 2 ? 0.7 : 1.4 );
		const n = new Vector3( Math.cos( az ) * Math.cos( el ), Math.sin( el ), Math.sin( az ) * Math.cos( el ) ).normalize();
		const d = kind === 0 ? 0.76 + rand() * 0.16 : kind === 1 ? 0.6 + rand() * 0.2 : 0.62 + rand() * 0.22;
		cuts.push( { n, d } );

	}
	if ( kind !== 0 ) cuts.push( { n: new Vector3( ( rand() - 0.5 ) * 0.3, 1, ( rand() - 0.5 ) * 0.3 ).normalize(), d: 0.66 + rand() * 0.2 } );
	const u = seed * 0.37;
	const shape = ( x, y, z ) => {

		const p = new Vector3( x, y, z ).normalize();
		const lump = 1 + 0.1 * Math.sin( p.x * 3.1 + u ) * Math.cos( p.z * 2.7 - u * 0.7 ) + 0.06 * Math.sin( p.y * 5.3 + p.x * 4.1 + u );
		p.multiplyScalar( lump );
		for ( const c of cuts ) {

			const e = p.dot( c.n ) - c.d;
			if ( e > 0 ) p.addScaledVector( c.n, - e * 0.97 );

		}
		// seat it: a broad, slightly squashed base that sinks into the ground
		if ( p.y < - 0.3 ) p.y = - 0.3 + ( p.y + 0.3 ) * 0.35;
		return new Vector3( p.x * R[ 0 ], p.y * R[ 1 ], p.z * R[ 2 ] );

	};
	// pale, cool limestone-grey to warm granite, by seed
	const warm = rand();
	const light = col( 0.62 + warm * 0.06, 0.60 + warm * 0.03, 0.56 - warm * 0.02 );
	const dark = col( 0.30, 0.29, 0.27 );
	const count = pos.count;
	const P = [];
	for ( let i = 0; i < count; i ++ ) P.push( shape( pos.getX( i ), pos.getY( i ), pos.getZ( i ) ) );
	// smooth normals by welding coincident vertices, blended with the facet normal
	const key = ( v ) => `${ Math.round( v.x * 1e4 ) },${ Math.round( v.y * 1e4 ) },${ Math.round( v.z * 1e4 ) }`;
	const smooth = new Map();
	const faceN = [];
	for ( let i = 0; i < count; i += 3 ) {

		const e1 = new Vector3().subVectors( P[ i + 1 ], P[ i ] );
		const e2 = new Vector3().subVectors( P[ i + 2 ], P[ i ] );
		const fn = new Vector3().crossVectors( e1, e2 );
		const mid = new Vector3().add( P[ i ] ).add( P[ i + 1 ] ).add( P[ i + 2 ] );
		if ( fn.dot( mid ) < 0 ) fn.negate();
		faceN.push( fn.clone().normalize() );
		for ( let k = 0; k < 3; k ++ ) {

			const kk = key( P[ i + k ] );
			const acc = smooth.get( kk ) || new Vector3();
			acc.add( fn );
			smooth.set( kk, acc );

		}

	}
	const yMin = - 0.3 * R[ 1 ] - 0.3, yMax = R[ 1 ];
	for ( let i = 0; i < count; i += 3 ) {

		const fn = faceN[ i / 3 ];
		const base = b.n;
		for ( let k = 0; k < 3; k ++ ) {

			const p = P[ i + k ];
			const sn = smooth.get( key( p ) ).clone().normalize();
			const nn = new Vector3().copy( fn ).multiplyScalar( 0.62 ).addScaledVector( sn, 0.38 ).normalize();
			const hy = clamp01( ( p.y - yMin ) / ( yMax - yMin ) );
			// darker toward the shaded, soil-stained base; per-facet tone variation
			const facetTone = 0.86 + 0.28 * ( ( Math.sin( fn.x * 12.9 + fn.y * 78.2 + fn.z * 37.7 + u ) * 43758.5 ) % 1 + 1 ) % 1;
			const c = dark.clone().lerp( light, clamp01( 0.35 + hy * 0.75 ) ).multiplyScalar( facetTone );
			b.v( p.x, p.y - 0.18, p.z, nn.x, nn.y, nn.z, 3.2, hy, c, 0 );

		}
		b.idx.push( base, base + 1, base + 2 );

	}
	return b;

}

// 18. Fallen Coconut
export function buildCoconut( seed ) {

	const b = new FloraBuilder();
