// The ground under fresh water: each kind of water has its own bed, made here from nothing but the place.
//
// The terrain's seabed (sand, megaripples across the swell, seagrass, coral rubble) is the open sea's. Under a
// lake, a river or a marsh the terrain shader hands the fragment to freshBedSurface() instead (world/Terrain.js,
// HAS_FRESH_BED), weighted by how much of each water lies over it (InlandWater's terrainInland).
//
// A bed is what its water has sorted. Moving water carries the fine stuff off and leaves the coarse; still water
// lets everything settle. So none of these is a sheet of sand: each is a patchwork laid out by depth (how much
// the water moves down there) and by slow noise of the place (where the bars, hollows and ledges happen to lie):
//
//   lake     a wave-washed margin of cobble and gravel, kept clean; then a shelf of sand with fields of ripple
//            marks, flecked with broken shell, beds of gravel lying out on it; below the waves' reach soft dark
//            silt and ooze, mounded and pocked with burrows (each pit with the pale rim thrown out of it), an
//            olive mat of algae over it as far down as light gets; drifts of rotted leaf in the hollows; and
//            here and there the bedrock breaks through, lumpy, jointed and grown over.
//   river    riffles and bars of cobble - rounded stones a hand or two across, each its own rock (grey, tan,
//            quartz, ironstone, greenstone), the odd small boulder, gravel packed into every gap, a slick of
//            olive-brown growth on their tops where the water slows; runs of sand and grit strewn with gravel
//            between the bars; pools where silt settles and sunken leaves gather in packs; ledges of water-worn
//            bedrock with grit lodged in their hollows.
//   wetland  peat and black muck, fibrous with half-rotted sedge; the drowned feet of tussocks, raised and matted
//            pale; a litter of sunken leaves, large and small, lying every way, each at its own stage of rot;
//            soft rusty floc where iron seeps out of the peat; and between, pools of bare black mud pitted
//            where gas has come up through it.
//
// It returns colour, relief (metres, for the terrain's own bump), roughness and occlusion. The relief is real
// size (a cobble stands five or six centimetres proud, a ledge a hand's breadth), because it is the relief that
// catches the light coming down through the water. Nothing here reads a texture or takes a screen derivative, so
// it can be called from any branch. Every detail fades out as it grows smaller than the pixel it is seen through
// (foot: metres of bed across one pixel) and leaves its average behind: stones a hand across, seen at a low angle
// from ten metres off, would otherwise crawl with moire. And where a detail has faded out it is not looked up at
// all, so the far bed - most of what is on screen - costs little more than plain ground.
import { ShaderModule, commonModule } from '../engine/webgpu.js';
const BED_WGSL = /* wgsl */`
struct FreshBed { albedo: vec3f, height: f32, rough: f32, ao: f32 };
// how much of a detail some metres across is still to be seen where a pixel covers foot metres of the bed
fn freshSeen( across: f32, foot: f32 ) -> f32 { return 1.0 - smoothstep( across * 0.08, across * 0.3, foot ); }
// slow noise of the place, 0..1, with features some metres across: where the patches of a bed lie
fn freshLie( xz: vec2f, across: f32, salt: f32 ) -> f32 { return sat( perlin2( xz / across + vec2f( salt, salt * 1.7 ) ) * 0.75 + 0.5 ); }
// The nearest and next nearest of a scatter of points, one to a square: x, y their distances, z the nearest's own number.
fn freshCells( p: vec2f ) -> vec3f {
	let i = floor( p );
	let f = p - i;
	var d1 = 9.0;
	var d2 = 9.0;
	var id = 0.0;
	for ( var y = -1; y <= 1; y++ ) {
		for ( var x = -1; x <= 1; x++ ) {
			let c = vec2f( f32( x ), f32( y ) );
			let hh = hash22( i + c );
			let q = c + 0.5 + ( hh - 0.5 ) * 0.8 - f;
			let d = dot( q, q );
			if ( d < d1 ) { d2 = d1; d1 = d; id = fract( hh.x * 0.731 + hh.y * 0.269 + 0.11 ); } else if ( d < d2 ) { d2 = d; }
		}
	}
	return vec3f( sqrt( d1 ), sqrt( d2 ), id );
}
// A litter of leaves, one to a square at most, each lying its own way: pointed at both ends, a rib down the middle.
// x: whether a leaf lies here, y: that leaf's own number, z: how near its midrib.
fn freshLeaves( p: vec2f ) -> vec3f {
	let i = floor( p );
	let f = p - i;
	var best = vec3f( 0.0 );
	for ( var y = -1; y <= 1; y++ ) {
		for ( var x = -1; x <= 1; x++ ) {
			let c = vec2f( f32( x ), f32( y ) );
			let hh = hash22( i + c );
			let q = c + 0.5 + ( hh - 0.5 ) * 0.9 - f;
			let id = fract( hh.x * 0.731 + hh.y * 0.269 + 0.11 );
			let turn = id * 19.0;
			let r = vec2f( q.x * cos( turn ) + q.y * sin( turn ), q.y * cos( turn ) - q.x * sin( turn ) );
			let half = mix( 0.3, 0.46, fract( id * 7.7 ) );
			let t = r.x / half;
			let m = smoothstep( 0.0, 0.04, 0.42 * half * ( 1.0 - t * t ) - abs( r.y ) ) * step( abs( t ), 1.0 ) * step( 0.3, id );
			if ( m > best.x ) { best = vec3f( m, id, 1.0 - smoothstep( 0.0, 0.035, abs( r.y ) ) ); }
		}
	}
	return best;
}
// A cobble pavement: rounded stones, each its own rock, dark in the gaps. per: stones to a metre.
// rgb: colour; a: how proud of the gaps this spot stands (0 in a gap, 1 on a stone's crown). gapOut: 1 on a stone.
struct FreshStones { albedo: vec3f, dome: f32, face: f32 };
fn freshCobbles( xz: vec2f, per: f32, across: f32, dN: vec4f, foot: f32 ) -> FreshStones {
	let seen = freshSeen( across, foot );
	var o: FreshStones;
	if ( seen < 0.01 ) {
		// too far off to tell stone from stone: the grey-brown they make together
		o.albedo = vec3f( 0.3, 0.27, 0.215 ) * ( 0.72 + 0.5 * dN.x );
		o.face = 1.0;
		o.dome = 0.0;
		return o;
	}
	let c = freshCells( xz * per );
	let joint = smoothstep( 0.02, 0.17, c.y - c.x );
	var rock = mix( vec3f( 0.19, 0.185, 0.17 ), vec3f( 0.45, 0.39, 0.29 ), fract( c.z * 7.31 ) );
	rock = mix( rock, vec3f( 0.62, 0.6, 0.54 ), step( 0.9, c.z ) );                                  // the odd quartz pebble
	rock = mix( rock, vec3f( 0.32, 0.14, 0.07 ), step( c.z, 0.12 ) * 0.8 );                          // the odd ironstone
	rock = mix( rock, vec3f( 0.16, 0.2, 0.185 ), step( 0.45, c.z ) * step( c.z, 0.52 ) * 0.7 );      // greenstone
	// from far off the stones run together into their common grey-brown
	rock = mix( vec3f( 0.3, 0.27, 0.215 ), rock, seen ) * ( 0.72 + 0.5 * dN.x );
	o.albedo = rock;
	o.face = mix( 1.0, joint, seen );
	o.dome = sqrt( max( 1.0 - c.x * c.x * 3.0, 0.0 ) ) * joint * seen;
	return o;
}
// Bedrock showing through: lumpy and raised, broken by the joints it parts along, each block its own shade.
// rgb: colour; a: relief in metres.
fn freshBedrock( xz: vec2f, dN: vec4f, dM: vec4f, foot: f32, tint: vec3f ) -> vec4f {
	let lumps = abs( perlin2( xz * 0.9 + vec2f( 3.3, 1.7 ) ) ) * 0.16 + perlin2( xz * 2.7 + vec2f( 1.1, 4.2 ) ) * 0.03;
	let j = freshCells( xz * 0.85 + vec2f( 11.0, 5.0 ) );
	let seen = freshSeen( 0.5, foot );
	let joint = ( 1.0 - smoothstep( 0.0, 0.07, j.y - j.x ) ) * seen;
	var col = tint * ( 0.7 + 0.5 * dM.x ) * ( 0.85 + 0.3 * dN.x );
	col = mix( col, col * vec3f( 1.16, 1.08, 0.94 ), fract( j.z * 5.3 ) * 0.5 );
	// finer cracks across each block
	let fine = 1.0 - smoothstep( 0.0, 0.05, abs( perlin2( xz * 3.1 + vec2f( 8.0, 2.0 ) ) ) );
	col *= 1.0 - joint * 0.6 - fine * 0.25 * freshSeen( 0.12, foot );
	return vec4f( col, lumps - joint * 0.05 );
}
fn freshLake( xz: vec2f, depth: f32, dN: vec4f, dM: vec4f, dF: vec4f, foot: f32 ) -> FreshBed {
	let p1 = freshLie( xz, 23.0, 3.1 );
	let p2 = freshLie( xz, 8.0, 7.7 );
	let p3 = freshLie( xz, 2.6, 1.3 );
	// how deep, with a ragged edge to every zone
	let dz = depth + ( p2 - 0.5 ) * 1.1 + ( dM.w - 0.5 ) * 0.5;
	let margin = 1.0 - smoothstep( 0.35, 0.95, dz );             // washed by the waves: cobble and gravel
	let deep = smoothstep( 1.7, 3.4, dz );                       // below their reach: silt and ooze
	// ---- the shelf between: sand, flecked with broken shell
	var sand = vec3f( 0.33, 0.29, 0.2 ) * ( 0.82 + 0.32 * dN.z ) * ( 0.92 + 0.16 * dF.z );
	sand = mix( sand, vec3f( 0.62, 0.58, 0.5 ), step( 0.975, hash21( floor( xz * 85.0 ) ) ) * 0.5 * freshSeen( 0.03, foot ) );
	// ripple marks in fields: short, wavering and forked, set by the wind over the water
	let field = smoothstep( 0.42, 0.62, p3 + ( dN.x - 0.5 ) * 0.3 ) * ( 1.0 - deep ) * ( 1.0 - margin ) * freshSeen( 0.12, foot );
	let ph = dot( xz, vec2f( 0.83, 0.56 ) ) * 52.0 + p2 * 14.0 + dN.w * 6.0 + sin( dot( xz, vec2f( -0.56, 0.83 ) ) * 3.1 + p1 * 6.0 ) * 1.3;
	let rip = ( sin( ph ) * 0.5 + 0.5 ) * field;
	sand *= 1.0 + ( rip - 0.5 * field ) * 0.22;
	// ---- silt and ooze, darker the deeper; an olive mat of algae over it as far down as light gets
	var ooze = mix( vec3f( 0.105, 0.1, 0.07 ), vec3f( 0.06, 0.065, 0.05 ), smoothstep( 3.0, 7.0, dz ) ) * ( 0.78 + 0.44 * dM.w );
	let algal = smoothstep( 0.45, 0.7, p3 * 0.6 + p2 * 0.4 ) * ( 1.0 - smoothstep( 4.5, 8.0, depth ) );
	ooze = mix( ooze, vec3f( 0.07, 0.1, 0.035 ) * ( 0.8 + 0.4 * dN.y ), algal * 0.7 );
	// burrows: small dark pits, each with a pale rim of what was thrown out of it
	var pit = 0.0;
	var rim = 0.0;
	let pitSeen = freshSeen( 0.08, foot ) * deep;
	if ( pitSeen > 0.01 ) {
		let pc = freshCells( xz * 6.5 + vec2f( 2.3, 8.1 ) );
		let pits = step( 0.72, pc.z ) * pitSeen;
		pit = pits * ( 1.0 - smoothstep( 0.06, 0.14, pc.x ) );
		rim = pits * smoothstep( 0.1, 0.18, pc.x ) * ( 1.0 - smoothstep( 0.2, 0.34, pc.x ) );
	}
	ooze = ooze * ( 1.0 - pit * 0.6 ) + vec3f( 0.05, 0.045, 0.03 ) * rim;
	var a = mix( sand, ooze, deep );
	var hgt = rip * 0.012 + dN.z * 0.003 * ( 1.0 - deep ) + ( ( p3 - 0.5 ) * 0.05 + dN.y * 0.015 - pit * 0.02 + rim * 0.006 ) * deep;
	var rough = mix( 0.82, 0.55, deep );
	var ao = 1.0 - pit * 0.4;
	// ---- drifts of rotted leaf in the hollows, a few leaves still whole on top
	let drift = smoothstep( 0.6, 0.8, ( 1.0 - p2 ) * 0.6 + dM.y * 0.5 ) * ( 0.4 + 0.5 * deep ) * ( 1.0 - margin );
	a = mix( a, vec3f( 0.045, 0.05, 0.03 ), drift * 0.75 );
	let leafSeen = drift * freshSeen( 0.12, foot );
	if ( leafSeen > 0.01 ) {
		let lf = freshLeaves( xz * 5.5 + vec2f( 4.0, 9.0 ) );
		let litter = lf.x * leafSeen;
		a = mix( a, mix( vec3f( 0.2, 0.13, 0.05 ), vec3f( 0.07, 0.045, 0.025 ), fract( lf.y * 13.7 ) ) * ( 0.85 + 0.3 * lf.z ), litter * 0.8 );
		hgt += litter * 0.005;
	}
	ao *= 1.0 - drift * 0.2;
	// ---- cobble and gravel: all along the margin, and in beds lying out on the shelf
	let stony = max( margin, smoothstep( 0.6, 0.78, p1 * 0.55 + p3 * 0.45 ) * ( 1.0 - deep * 0.7 ) );
	if ( stony > 0.01 ) {
		let st = freshCobbles( xz + vec2f( 3.7, 1.9 ), 5.2, 0.2, dN, foot );
		// a film of algae on stones lying under quiet water; dark down in the gaps
		let rock = mix( st.albedo, vec3f( 0.09, 0.12, 0.04 ), smoothstep( 0.5, 2.0, depth ) * 0.45 * dM.x ) * mix( 0.4, 1.0, st.face );
		let k = stony * mix( 0.75, 1.0, st.dome );
		a = mix( a, rock, k );
		hgt = mix( hgt, st.dome * 0.05 + dN.z * 0.003, k );
		rough = mix( rough, 0.6, k );
		ao *= 1.0 - stony * ( 1.0 - st.face ) * 0.5;
	}
	// ---- bedrock breaks through in patches, grown over green and brown, silt lying in its hollows
	let ledge = smoothstep( 0.66, 0.8, ( 1.0 - p1 ) * 0.7 + p2 * 0.3 + ( dM.x - 0.5 ) * 0.2 );
	if ( ledge > 0.01 ) {
		let r = freshBedrock( xz, dN, dM, foot, vec3f( 0.3, 0.29, 0.26 ) );
		var rc = mix( r.rgb, vec3f( 0.1, 0.13, 0.05 ), smoothstep( 0.4, 0.7, dM.y ) * 0.5 * smoothstep( 0.3, 1.5, depth ) );
		rc = mix( rc, ooze, ( 1.0 - smoothstep( 0.0, 0.05, r.a ) ) * deep * 0.6 );
		a = mix( a, rc, ledge );
		hgt = mix( hgt, r.a, ledge );
		rough = mix( rough, 0.8, ledge );
	}
	var b: FreshBed;
	b.albedo = a;
	b.height = hgt;
	b.rough = rough;
	b.ao = ao;
	return b;
}
fn freshRiver( xz: vec2f, depth: f32, dN: vec4f, dM: vec4f, dF: vec4f, foot: f32 ) -> FreshBed {
	let p1 = freshLie( xz, 17.0, 5.3 );
	let p2 = freshLie( xz, 6.0, 2.9 );
	let p3 = freshLie( xz, 2.2, 8.4 );
	// riffle, run and pool: the shallower the water and the more the place says so, the coarser what it has left
	let dz = depth + ( p2 - 0.5 ) * 0.9;
	let pool = smoothstep( 1.5, 3.0, dz + ( dM.y - 0.5 ) * 0.8 );
	let bars = smoothstep( 0.3, 0.55, p1 * 0.6 + p3 * 0.4 + ( dN.w - 0.5 ) * 0.25 );
	let stony = sat( bars * ( 1.0 - pool * 0.9 ) + ( 1.0 - smoothstep( 0.25, 0.7, dz ) ) * 0.6 );
	let seenG = freshSeen( 0.07, foot );
	// cobbles a hand or two across; small boulders among them; gravel packed into every gap
	let st = freshCobbles( xz, 4.3, 0.23, dN, foot );
	var big = 0.0;
	var boulder = 0.0;
	var rock = st.albedo;
	let seenB = freshSeen( 0.7, foot );
	if ( seenB * stony > 0.01 ) {
		let c2 = freshCells( xz * 1.4 + vec2f( 7.3, 2.9 ) );
		big = step( 0.7, c2.z ) * smoothstep( 0.03, 0.15, c2.y - c2.x ) * seenB;
		boulder = sqrt( max( 1.0 - c2.x * c2.x * 3.4, 0.0 ) ) * big;
		rock = mix( st.albedo, mix( vec3f( 0.2, 0.19, 0.175 ), vec3f( 0.36, 0.33, 0.29 ), fract( c2.z * 5.7 ) ) * ( 0.72 + 0.5 * dN.x ), big * smoothstep( 0.55, 0.35, c2.x ) );
	}
	// (gravel is too small to be told apart from more than a few steps off: beyond that, its common colour)
	var gravel = vec3f( 0.25, 0.225, 0.18 ) * ( 0.78 + 0.4 * dN.z );
	var gjoint = 1.0;
	var strewn = 0.0;
	if ( seenG > 0.01 ) {
		let c3 = freshCells( xz * 14.0 + vec2f( 1.7, 6.1 ) );
		gjoint = smoothstep( 0.03, 0.2, c3.y - c3.x );
		let each = mix( vec3f( 0.16, 0.15, 0.13 ), vec3f( 0.36, 0.31, 0.23 ), fract( c3.z * 9.1 ) ) * mix( 1.0, 0.45 + 0.55 * gjoint, seenG );
		gravel = mix( vec3f( 0.25, 0.225, 0.18 ), each, seenG ) * ( 0.78 + 0.4 * dN.z );
		strewn = step( 0.55, c3.z ) * ( 1.0 - pool ) * seenG * ( 1.0 - smoothstep( 0.12, 0.3, c3.x ) );
	}
	let face = max( st.face, big );                              // 1 on a stone, 0 down in the gap between two
	let crown = max( st.dome, boulder );
	var stones = mix( gravel * 0.7, rock, face );
	// a slick of olive-brown growth on the tops of stones where the water runs slower
	stones = mix( stones, vec3f( 0.12, 0.125, 0.045 ), smoothstep( 0.5, 1.8, depth ) * ( 0.25 + 0.5 * dM.x ) * crown * 0.6 );
	// ---- between the bars: sand and grit strewn with gravel, going to silt in the pools
	var soft = mix( vec3f( 0.34, 0.285, 0.185 ), vec3f( 0.2, 0.18, 0.125 ), pool ) * ( 0.8 + 0.35 * dN.z ) * ( 0.9 + 0.2 * dF.z );
	soft = mix( soft, gravel, strewn * 0.85 );
	// sunken leaves gather in packs in the slack water, over black rot
	let leafy = smoothstep( 0.5, 0.75, p3 * 0.5 + dM.w * 0.5 ) * pool;
	soft = mix( soft, vec3f( 0.06, 0.055, 0.035 ), leafy * 0.6 );
	var litter = 0.0;
	let leafSeen = leafy * freshSeen( 0.1, foot );
	if ( leafSeen > 0.01 ) {
		let lf = freshLeaves( xz * 6.0 + vec2f( 2.0, 5.0 ) );
		litter = lf.x * leafSeen;
		soft = mix( soft, mix( vec3f( 0.26, 0.17, 0.06 ), vec3f( 0.09, 0.05, 0.025 ), fract( lf.y * 13.7 ) ) * ( 0.85 + 0.3 * lf.z ), litter * 0.85 );
	}
	let k = stony * mix( 0.85, 1.0, crown );
	var b: FreshBed;
	b.albedo = mix( soft, stones, k );
	b.height = mix( dN.z * 0.004 + strewn * 0.012 + litter * 0.005, st.dome * 0.06 + boulder * 0.14 + ( 1.0 - face ) * gjoint * 0.008 * seenG, k );
	b.rough = mix( mix( 0.8, 0.6, pool ), 0.55, k );
	b.ao = 1.0 - k * ( 1.0 - face ) * 0.55;
	// ---- ledges of water-worn bedrock, grit lodged in their hollows
	let ledge = smoothstep( 0.68, 0.82, ( 1.0 - p1 ) * 0.65 + p2 * 0.35 + ( dM.x - 0.5 ) * 0.2 ) * ( 1.0 - pool * 0.6 );
	if ( ledge > 0.01 ) {
		let r = freshBedrock( xz, dN, dM, foot, vec3f( 0.27, 0.25, 0.22 ) );
		var rc = mix( r.rgb, vec3f( 0.11, 0.12, 0.045 ), smoothstep( 0.45, 0.75, dM.y ) * 0.45 );
		rc = mix( rc, gravel, ( 1.0 - smoothstep( 0.0, 0.04, r.a ) ) * 0.7 );
		b.albedo = mix( b.albedo, rc, ledge );
		b.height = mix( b.height, r.a * 0.8, ledge );
		b.rough = mix( b.rough, 0.7, ledge );
		b.ao = mix( b.ao, 1.0, ledge );
	}
	return b;
}
fn freshSwamp( xz: vec2f, depth: f32, dN: vec4f, dM: vec4f, dF: vec4f, foot: f32 ) -> FreshBed {
	let p1 = freshLie( xz, 13.0, 9.2 );
	let p2 = freshLie( xz, 4.5, 4.4 );
	let p3 = freshLie( xz, 1.5, 6.6 );
	// peat, and black muck where it is deeper; fibrous with half-rotted sedge lying every way
	var a = mix( vec3f( 0.105, 0.072, 0.04 ), vec3f( 0.035, 0.028, 0.02 ), smoothstep( 0.3, 1.6, depth + ( p2 - 0.5 ) * 0.9 ) );
	let fibre = sin( dot( xz, vec2f( 0.7, 0.71 ) ) * 140.0 + dN.w * 30.0 + p3 * 20.0 ) * 0.5 + 0.5;
	a *= 0.7 + 0.5 * dN.y + ( fibre - 0.5 ) * 0.22 * freshSeen( 0.04, foot );
	// the drowned feet of tussocks in the shallows: raised, matted with pale dead stems and root
	let tc = freshCells( xz * 1.1 + vec2f( 5.5, 2.2 ) );
	let tuss = step( 0.55, tc.z ) * ( 1.0 - smoothstep( 0.18, 0.42, tc.x ) ) * smoothstep( 0.4, 0.6, p1 ) * ( 1.0 - smoothstep( 0.5, 1.4, depth ) );
	a = mix( a, vec3f( 0.2, 0.15, 0.075 ) * ( 0.7 + 0.6 * dN.w ) * ( 0.8 + 0.4 * fibre ), tuss * 0.75 );
	// a litter of sunken leaves, large and small, each at its own stage of rot: ochre, rust, gone black
	let thick = smoothstep( 0.3, 0.6, p2 * 0.6 + dM.x * 0.4 + ( dN.w - 0.5 ) * 0.3 );
	let seen = freshSeen( 0.1, foot );
	var litter = 0.0;
	var litter2 = 0.0;
	if ( thick * seen > 0.01 ) {
		let leaf = freshLeaves( xz * 7.0 );
		let rot = fract( leaf.y * 13.7 );
		var lc = mix( vec3f( 0.32, 0.2, 0.06 ), vec3f( 0.2, 0.07, 0.03 ), rot );
		lc = mix( lc, vec3f( 0.05, 0.04, 0.03 ), step( 0.7, rot ) );
		lc *= 0.85 + 0.35 * leaf.z;
		litter = leaf.x * thick * seen;
		a = mix( a, lc, litter * 0.85 );
	}
	let seenSmall = thick * freshSeen( 0.06, foot );
	if ( seenSmall > 0.01 ) {
		let small = freshLeaves( xz * 12.5 + vec2f( 3.3, 7.7 ) );
		litter2 = small.x * seenSmall * ( 1.0 - litter );
		a = mix( a, mix( vec3f( 0.24, 0.16, 0.05 ), vec3f( 0.06, 0.045, 0.03 ), fract( small.y * 9.3 ) ) * ( 0.85 + 0.3 * small.z ), litter2 * 0.7 );
	}
	// too far off to tell leaf from leaf: the brown they make together
	a = mix( a, vec3f( 0.14, 0.085, 0.035 ), thick * ( 1.0 - seen ) * 0.4 );
	// rusty floc where iron seeps out of the peat: soft orange clouds settled in the hollows
	let floc = smoothstep( 0.6, 0.78, ( 1.0 - p1 ) * 0.5 + p3 * 0.3 + dF.w * 0.3 ) * ( 0.45 + 0.35 * dM.w );
	a = mix( a, vec3f( 0.36, 0.15, 0.035 ) * ( 0.8 + 0.4 * dN.z ), floc );
	// between: pools of bare black mud, pitted where gas has come up through it
	let bare = ( 1.0 - thick ) * ( 1.0 - tuss ) * ( 1.0 - floc );
	var pit = 0.0;
	let pitSeen = bare * freshSeen( 0.06, foot );
	if ( pitSeen > 0.01 ) {
		let gc = freshCells( xz * 9.0 + vec2f( 6.2, 1.4 ) );
		pit = step( 0.6, gc.z ) * ( 1.0 - smoothstep( 0.05, 0.13, gc.x ) ) * pitSeen;
	}
	a *= 1.0 - pit * 0.65;
	var b: FreshBed;
	b.albedo = a;
	b.height = ( litter + litter2 ) * 0.005 + dN.y * 0.02 + ( p3 - 0.5 ) * 0.06 + tuss * 0.07 * ( 1.0 - smoothstep( 0.1, 0.42, tc.x ) ) - pit * 0.015 + floc * 0.01;
	b.rough = mix( 0.5, 0.75, max( tuss, litter ) );
	b.ao = 1.0 - ( 1.0 - litter ) * 0.15 - pit * 0.4;
	return b;
}
// inl: how much lake, river and marsh lies over this spot (x, y, z) and their sum (w). dN, dM, dF: the terrain's
// detail samples at three scales (rock, soil, sand, fbm). foot: metres of bed across one pixel. cover: the weed
// the island's generator put on this bed.
fn freshBedSurface( xz: vec2f, depth: f32, inl: vec4f, dN: vec4f, dM: vec4f, dF: vec4f, foot: f32, cover: f32 ) -> FreshBed {
	let sum = max( inl.x + inl.y + inl.z, 1e-3 );
	var o: FreshBed;
	o.albedo = vec3f( 0.0 );
	o.height = 0.0;
	o.rough = 0.0;
	o.ao = 0.0;
	if ( inl.x > 0.004 ) {
		let b = freshLake( xz, depth, dN, dM, dF, foot );
		let k = inl.x / sum;
		o.albedo += b.albedo * k; o.height += b.height * k; o.rough += b.rough * k; o.ao += b.ao * k;
	}
	if ( inl.y > 0.004 ) {
		let b = freshRiver( xz, depth, dN, dM, dF, foot );
		let k = inl.y / sum;
		o.albedo += b.albedo * k; o.height += b.height * k; o.rough += b.rough * k; o.ao += b.ao * k;
	}
	if ( inl.z > 0.004 ) {
		let b = freshSwamp( xz, depth, dN, dM, dF, foot );
		let k = inl.z / sum;
		o.albedo += b.albedo * k; o.height += b.height * k; o.rough += b.rough * k; o.ao += b.ao * k;
	}
	// the shade of the weed standing over it
	o.albedo = mix( o.albedo, o.albedo * vec3f( 0.55, 0.7, 0.45 ), sat( cover ) * 0.45 );
	return o;
}
`;
export const freshBedModule = new ShaderModule( { name: 'freshBed', deps: [ commonModule ], code: BED_WGSL } );
// What the terrain is given as its fresh-water bed (Terrain.freshBed, before finalizeMaterial).
export function createFreshBed() {
	return { modules: [ freshBedModule ] };
}
