// Exploration bridge: everything the overlay UI (map, quick travel, going under)
// needs from the running archipelago, in VIRTUAL world coordinates (local +
// floating-origin offset), so nothing here cares where the window sits.
import { G } from '../core/Globals.js';
import { islandDescriptor, sampleIslandField, sampleIslandCode, seaDistance } from './IslandGen.js';

const KIND = [ 'land', 'sea', 'lake', 'river', 'river', 'swamp', 'river' ];
const _s = { h: 0, wet: 0, swamp: 0, fresh: 0, body: 1, level: 0, seaDist: 0 };
const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );
const mixc = ( a, b, t ) => [ a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * t, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * t, a[ 2 ] + ( b[ 2 ] - a[ 2 ] ) * t ];

export function installExplore( app, { showLoader, hideLoader, nextFrame } ) {

	const spawnCache = new Map();
	const placeCache = new Map();

	const homeDesc = () => islandDescriptor( 0, 0, app.data.seed );
	const descAt = ( vx, vz ) => app.data.descriptorAt( vx, vz ) || homeDesc();
	const gridOf = ( desc ) => ( desc ? app.data.gridFor( desc ) : null );

	// the named body of water at a virtual position
	function nameAt( vx, vz, kind ) {

		const desc = app.data.descriptorAt( vx, vz );
		const grid = gridOf( desc );
		if ( ! grid ) return kind === 'sea' ? 'Open sea' : '';
		const lx = vx - desc.cx, lz = vz - desc.cz;
		if ( kind === 'sea' ) return grid.name ? 'The sea off ' + grid.name : 'Open sea';
		if ( kind === 'land' ) return grid.name || '';
		const nearest = ( list ) => {

			let best = null, bd = Infinity;
			for ( const o of list || [] ) { const d = Math.hypot( o.x - lx, o.z - lz ) - ( o.r || 0 ); if ( d < bd ) { bd = d; best = o; } }
			return best && bd < 260 ? best.name : '';

		};
		if ( kind === 'lake' ) return nearest( grid.lakes ) || 'Lake';
		if ( kind === 'swamp' ) return nearest( grid.marshes ) || 'Wetland';
		let best = '', bd = Infinity;
		for ( const r of grid.rivers || [] ) for ( let i = 0; i < r.pts.length; i += 8 ) {

			const d = Math.hypot( r.pts[ i ] - lx, r.pts[ i + 1 ] - lz );
			if ( d < bd ) { bd = d; best = r.name; }

		}
		return best || 'River';

	}

	function sampleAt( vx, vz ) {

		app.data.worldSample( vx, vz, _s );
		const kind = _s.h >= 0 ? 'land' : ( KIND[ _s.body ] === 'land' ? 'sea' : KIND[ _s.body ] || 'sea' );
		return { h: _s.h, kind };

	}

	// dry, gentle ground nearest a point (to stand on a bank looking at the water)
	function shoreNear( vx, vz, reach = 420 ) {

		for ( let r = 0; r <= reach; r += 5 ) {

			const steps = r === 0 ? 1 : Math.max( 8, Math.round( r / 4 ) );
			for ( let a = 0; a < steps; a ++ ) {

				const ang = ( a / steps ) * Math.PI * 2;
				const x = vx + Math.cos( ang ) * r, z = vz + Math.sin( ang ) * r;
				app.data.worldSample( x, z, _s );
				if ( _s.h > 0.45 && _s.h < 9 ) {

					// a step further from the water, so the view opens over it
					const k = r > 0 ? 3 / r : 0;
					return { vx: x + ( x - vx ) * k, vz: z + ( z - vz ) * k };

				}

			}

		}
		return null;

	}

	// Beaches on the open sea (the landing beach may well lie on a lake): low, gentle ground within a
	// few metres of salt water with a broad flat apron behind it. The best few, well apart, each
	// with the way to face to look out to sea.
	function seaBeaches( d, grid ) {

		const { N, cell, half, heights, body } = grid;
		const sd = seaDistance( grid );
		const cands = [];
		for ( let j = 6; j < N - 6; j += 2 ) for ( let i = 6; i < N - 6; i += 2 ) {

			const k = j * N + i, h = heights[ k ];
			if ( body[ k ] !== 0 || h < 0.5 || h > 2.4 || sd[ k ] > 26 ) continue;
			let flat = 0, sea = 0, fresh = 0;
			for ( let dj = - 4; dj <= 4; dj ++ ) for ( let di = - 4; di <= 4; di ++ ) {

				const kk = k + dj * N + di, hh = heights[ kk ], b = body[ kk ];
				if ( b === 1 ) sea ++;
				else if ( b >= 2 ) fresh ++;
				else if ( hh < 3.2 ) flat ++;
				else if ( hh > 7 ) flat --;

			}
			if ( sea < 12 || fresh > 0 ) continue;
			cands.push( { i, j, score: flat + Math.min( sea, 30 ) * 0.4 } );

		}
		cands.sort( ( a, b ) => b.score - a.score );
		const out = [];
		for ( const c of cands ) {

			if ( out.length >= 5 ) break;
			const lx = ( c.i + 0.5 ) * cell - half, lz = ( c.j + 0.5 ) * cell - half;
			if ( out.some( ( o ) => Math.hypot( o.lx - lx, o.lz - lz ) < 700 ) ) continue;
			// the way out to sea: toward the deepest salt water 60 m off
			let best = 0, ang = 0;
			for ( let a = 0; a < 24; a ++ ) {

				const t = a / 24 * Math.PI * 2, x = lx + Math.cos( t ) * 60, z = lz + Math.sin( t ) * 60;
				const depth = sampleIslandCode( grid, body, x, z ) === 1 ? - sampleIslandField( grid, heights, x, z ) : - 1;
				if ( depth > best ) { best = depth; ang = t; }

			}
			out.push( { lx, lz, name: 'Sea beach', vx: d.cx + lx, vz: d.cz + lz, r: 0, face: { vx: d.cx + lx + Math.cos( ang ) * 60, vz: d.cz + lz + Math.sin( ang ) * 60 } } );

		}
		const points = [ 'north', 'east', 'south', 'west' ];
		for ( const o of out ) {

			const t = Math.atan2( o.lx, - o.lz ); // 0 north, clockwise
			o.name = 'Beach on the ' + points[ ( ( Math.round( t / ( Math.PI / 2 ) ) % 4 ) + 4 ) % 4 ] + ' shore';
			delete o.lx; delete o.lz;

		}
		return out;

	}

	const api = app.explore = {

		get ready() { return !! app.ready; },
		get busy() { return !! app.shifting; },

		where() {

			const p = app.camera.position, data = app.data;
			const vx = p.x + data.offsetX, vz = p.z + data.offsetZ;
			const s = sampleAt( vx, vz );
			const forward = app.mode === 'look' ? app.lookCam.yaw + Math.PI : app.player.yaw;
			return { vx, vz, yaw: forward, h: s.h, kind: s.kind, mode: app.mode, playerMode: app.player.mode };

		},

		nameAt,
		sampleAt,

		// the island under the player (or the home island out at sea) and its places
		places() {

			const w = api.where();
			const desc = descAt( w.vx, w.vz );
			const grid = gridOf( desc ) || gridOf( homeDesc() );
			const d = gridOf( desc ) ? desc : homeDesc();
			if ( ! grid ) return null;
			if ( placeCache.has( d.key ) ) return placeCache.get( d.key );
			let sp = spawnCache.get( d.key );
			if ( sp === undefined ) { try { sp = app.data.findSpawn( d ); } catch ( e ) { sp = null; } spawnCache.set( d.key, sp ); }
			const V = ( o ) => ( { name: o.name, vx: d.cx + o.x, vz: d.cz + o.z, r: o.r || 0 } );
			const rivers = ( grid.rivers || [] ).slice().filter( ( r ) => r.pts.length >= 8 )
				.sort( ( a, b ) => Math.max( ...b.hw ) - Math.max( ...a.hw ) ).slice( 0, 8 ).map( ( r ) => {

					// the widest reach that is river proper (not where it runs through a lake or a marsh)
					const n = r.pts.length / 2;
					let i = - 1, wide = 0;
					for ( let j = Math.floor( n * 0.12 ); j < Math.floor( n * 0.9 ); j ++ ) {

						if ( sampleIslandCode( grid, grid.body, r.pts[ j * 2 ], r.pts[ j * 2 + 1 ] ) !== 3 ) continue;
						const dj = Math.min( j, n - 1 - j );
						let clear = true;
						for ( const o of [ - 6, 6 ] ) { const q = Math.min( n - 1, Math.max( 0, j + o ) ); if ( sampleIslandCode( grid, grid.body, r.pts[ q * 2 ], r.pts[ q * 2 + 1 ] ) !== 3 ) clear = false; }
						const w = r.hw[ j ] * ( clear ? 1 : 0.5 ) + Math.min( dj, 20 ) * 0.05;
						if ( w > wide ) { wide = w; i = j; }

					}
					if ( i < 0 ) return null;
					return { name: r.name, vx: d.cx + r.pts[ i * 2 ], vz: d.cz + r.pts[ i * 2 + 1 ], r: r.hw[ i ] };

				} ).filter( Boolean );
			const out = {
				island: { name: grid.name, cx: d.cx, cz: d.cz, half: d.half, key: d.key },
				beach: [ ...seaBeaches( d, grid ), ...( sp ? [ { name: 'Landing beach', vx: d.cx + sp.beach.x, vz: d.cz + sp.beach.z, yaw: sp.beach.yaw, r: 0 } ] : [] ) ],
				lake: ( grid.lakes || [] ).slice().sort( ( a, b ) => b.area - a.area ).map( V ),
				river: rivers,
				swamp: ( grid.marshes || [] ).slice().sort( ( a, b ) => b.area - a.area ).map( V ),
			};
			placeCache.set( d.key, out );
			return out;

		},

		// Move the player anywhere. opts: { yaw } | { face: { vx, vz } } | { bank: true } (stand on the
		// nearest dry ground and look back at the point).
		async teleport( vx, vz, opts = {} ) {

			if ( app.shifting || ! app.ready ) return false;
			const p = app.player, data = app.data;
			if ( app.mode !== 'walk' || p.mode === 'boat' || p.mode === 'deck' ) {

				const b = document.querySelector( '#hud [data-mode="walk"]' );
				if ( b ) b.click(); else app.setMode( 'walk' );

			}
			const far = Math.abs( vx - data.offsetX ) > 800 || Math.abs( vz - data.offsetZ ) > 800;
			if ( far ) { showLoader( 'Travelling…' ); await nextFrame(); await nextFrame(); }
			try {

				// Prepare the destination heightfield before relocating the player.
				// Moving first let physics fall through an unloaded -90 m window.
				await app.maybeShift( { vx, vz } );
				let tx = vx, tz = vz, face = opts.face || null;
				if ( opts.bank ) {

					const s = shoreNear( vx, vz );
					if ( s ) { tx = s.vx; tz = s.vz; face = { vx, vz }; }

				}
				const lx = tx - data.offsetX, lz = tz - data.offsetZ;
				const g = data.heightAt( lx, lz );
				if ( g < - 1.2 ) {

					p.waterH = p.waterMean = 0;
					p.position.set( lx, - 0.25, lz );
					p.mode = 'swim';
					p.floating = true;

				} else {

					p.position.set( lx, Math.max( g, - 1.2 ) + 0.02, lz );
					p.mode = 'walk';

				}
				p.velocity.set( 0, 0, 0 );
				p._camY = null;
				if ( face && Math.hypot( face.vx - tx, face.vz - tz ) > 0.5 ) p.yaw = Math.atan2( - ( face.vx - tx ), - ( face.vz - tz ) );
				else if ( opts.yaw !== undefined ) p.yaw = opts.yaw;
				p.pitch = - 0.06;
				app._shiftCheckT = 0;
				if ( app.recentreShoreSim && app.shoreSim ) app.recentreShoreSim();
				if ( app.flora ) app.flora.warm( p.position, 120 );
				if ( app.grass ) app.grass.warm( p.position, 80 );

			} finally {

				if ( far ) hideLoader();

			}
			return true;

		},

		// Where a dive from here would go: the water under the swimmer, or the nearest water worth diving into.
		findDive() {

			if ( ! app.ready ) return null;
			const data = app.data;
			const p = app.mode === 'look' ? app.player.position : app.camera.position;
			const depthAt = ( x, z ) => - data.heightAt( x, z );
			const make = ( x, z, d ) => {

				const vx = x + data.offsetX, vz = z + data.offsetZ;
				const s = sampleAt( vx, vz );
				return { vx, vz, depth: d, kind: s.kind === 'land' ? 'sea' : s.kind };

			};
			const here = depthAt( p.x, p.z );
			if ( here >= 0.75 && here < 80 ) return make( p.x, p.z, here );
			let fallback = null;
			for ( let r = 5; r <= 60; r += 5 ) {

				let best = null;
				for ( let a = 0; a < 16; a ++ ) {

					const x = p.x + Math.cos( a * Math.PI / 8 ) * r, z = p.z + Math.sin( a * Math.PI / 8 ) * r;
					const d = depthAt( x, z );
					if ( d > 80 ) continue;
					if ( d >= 1.6 && ( ! best || d > best.d ) ) best = { x, z, d };
					if ( d >= 0.7 && ( ! fallback || d > fallback.d ) ) fallback = { x, z, d };

				}
				if ( best ) return make( best.x, best.z, best.d );

			}
			return fallback ? make( fallback.x, fallback.z, fallback.d ) : null;

		},

		// Go under, here in the island's own water. The swimmer is put where findDive says (where they already
		// are, if the water there will float them) and sinks below the surface; from then on they swim it as
		// they swim the sea (Player.updateSwim), in water as shallow as a marsh. Nothing is loaded and nothing
		// else is drawn: the kelp, the bed and the water round the eye are the island's own (freshwater/).
		dive() {
			if ( ! app.ready || app.shifting ) return null;
			const spot = api.findDive();
			if ( ! spot ) return null;
			const p = app.player, data = app.data;
			if ( app.mode !== 'walk' || p.mode === 'boat' || p.mode === 'deck' ) {
				const b = document.querySelector( '#hud [data-mode="walk"]' );
				if ( b ) b.click(); else app.setMode( 'walk' );
			}
			const lx = spot.vx - data.offsetX, lz = spot.vz - data.offsetZ;
			const g = data.heightAt( lx, lz );
			p.snorkel = true;
			p.mode = 'swim';
			p.floating = false;
			p.waterH = p.waterMean = 0;
			p.position.set( lx, Math.max( g + 0.32, - Math.min( - g * 0.55, 1.8 ) ), lz );
			p.velocity.set( 0, 0, 0 );
			p._camY = null;
			p.pitch = Math.min( p.pitch, - 0.12 );
			return spot;
		},
		// come up for air: float at the surface again (and stand, where the water is shallow enough to)
		surface() {
			const p = app.player;
			p.snorkel = false;
			if ( p.mode === 'swim' ) {
				p.floating = true;
				p.velocity.y = 0;
			}
		},
		// hold or let go one of the swimmer's keys from the page (Space rises, KeyC sinks)
		hold( code, on ) {
			app.input.setHeld( code, !! on );
		},
		// whether the eye is under water, in which water, how far down it is and how deep the water is there
		underwater() {
			const cam = app.camera.position, data = app.data, p = app.player;
			// out on dry ground again: no longer snorkelling
			if ( p.snorkel && p.mode === 'walk' && data.heightAt( p.position.x, p.position.z ) > - 0.2 ) p.snorkel = false;
			if ( ! ( G.cameraUnderwater.value > 0.5 ) ) return { under: false, kind: 'sea', name: '', depth: 0, bed: 0 };
			const vx = cam.x + data.offsetX, vz = cam.z + data.offsetZ;
			const s = sampleAt( vx, vz );
			const kind = s.kind === 'land' ? 'sea' : s.kind;
			return { under: true, kind, name: nameAt( vx, vz, kind ), depth: Math.max( 0, app.camWaterH - cam.y ), bed: Math.max( 0, - s.h ) };
		},
		// islands (generated or not) whose squares touch a map view
		islandsIn( cx, cz, span ) {

			const out = new Map();
			const step = Math.max( 400, span / 24 );
			for ( let z = cz - span / 2; z <= cz + span / 2 + step; z += step ) for ( let x = cx - span / 2; x <= cx + span / 2 + step; x += step ) {

				const d = app.data.descriptorAt( x, z );
				if ( d && ! out.has( d.key ) ) { const g = gridOf( d ); out.set( d.key, { key: d.key, cx: d.cx, cz: d.cz, half: d.half, known: !! g, name: g ? g.name : '' } ); }

			}
			return [ ...out.values() ];

		},

		// A shaded relief map: fills `rgba` (px*px*4) for the square view centred (cx, cz), `span` metres wide.
		mapImage( cx, cz, span, px, rgba ) {

			const data = app.data;
			const hs = new Float32Array( px * px ), bs = new Uint8Array( px * px ), coast = new Float32Array( px * px );
			const step = span / px, x0 = cx - span / 2 + step / 2, z0 = cz - span / 2 + step / 2;
			for ( let j = 0; j < px; j ++ ) for ( let i = 0; i < px; i ++ ) {

				const k = j * px + i;
				data.worldSample( x0 + i * step, z0 + j * step, _s );
				hs[ k ] = _s.h;
				bs[ k ] = _s.body;
				coast[ k ] = clamp( 1 - ( _s.seaDist - 48 ) / 85, 0, 1 ) * clamp( 1 - Math.max( _s.fresh, _s.swamp ) * 1.4, 0, 1 );

			}
			const SEA0 = [ 96, 190, 196 ], SEA1 = [ 30, 92, 140 ], SEA2 = [ 14, 44, 84 ];
			const LAKE0 = [ 86, 168, 170 ], LAKE1 = [ 24, 92, 112 ];
			const RIV0 = [ 122, 150, 104 ], RIV1 = [ 70, 104, 78 ];
			const SWP0 = [ 84, 108, 62 ], SWP1 = [ 36, 58, 38 ];
			const SAND = [ 226, 210, 164 ], SOIL = [ 104, 98, 68 ], LOW = [ 118, 162, 84 ], MID = [ 76, 126, 68 ], HIGH = [ 122, 112, 92 ], PEAK = [ 196, 190, 180 ];
			for ( let j = 0; j < px; j ++ ) for ( let i = 0; i < px; i ++ ) {

				const k = j * px + i, h = hs[ k ], b = bs[ k ];
				let c;
				if ( h < 0 ) {

					const d = - h;
					if ( b === 2 ) c = mixc( LAKE0, LAKE1, clamp( d / 9, 0, 1 ) );
					else if ( b === 3 || b === 4 || b === 6 ) c = mixc( RIV0, RIV1, clamp( d / 4, 0, 1 ) );
					else if ( b === 5 ) c = mixc( SWP0, SWP1, clamp( d / 2.2, 0, 1 ) );
					else c = d < 8 ? mixc( SEA0, SEA1, d / 8 ) : mixc( SEA1, SEA2, clamp( ( d - 8 ) / 28, 0, 1 ) );

				} else {

					const shoreCol = mixc( mixc( SOIL, LOW, clamp( h / 1.1, 0, 1 ) ), SAND, coast[ k ] );
					c = h < 2.2 ? mixc( shoreCol, LOW, clamp( ( h - 0.8 ) / 1.4, 0, 1 ) ) : h < 60 ? mixc( LOW, MID, ( h - 2.2 ) / 57.8 ) : h < 200 ? mixc( MID, HIGH, ( h - 60 ) / 140 ) : mixc( HIGH, PEAK, clamp( ( h - 200 ) / 220, 0, 1 ) );
					// hillshade, lit from the north-west
					const hx = hs[ j * px + Math.min( px - 1, i + 1 ) ] - hs[ j * px + Math.max( 0, i - 1 ) ];
					const hz = hs[ Math.min( px - 1, j + 1 ) * px + i ] - hs[ Math.max( 0, j - 1 ) * px + i ];
					const sh = clamp( 1 - ( hx + hz ) / ( step * 2 ) * 0.9, 0.55, 1.35 );
					c = [ c[ 0 ] * sh, c[ 1 ] * sh, c[ 2 ] * sh ];

				}
				const o = k * 4;
				rgba[ o ] = c[ 0 ]; rgba[ o + 1 ] = c[ 1 ]; rgba[ o + 2 ] = c[ 2 ]; rgba[ o + 3 ] = 255;

			}

		},

	};
	return api;

}
