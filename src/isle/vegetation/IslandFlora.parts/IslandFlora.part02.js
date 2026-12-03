						this._euler.set( ( rand() - 0.5 ) * 0.05, rand() * TAU, ( rand() - 0.5 ) * 0.05 );
						this._quat.setFromEuler( this._euler );
						leanTree( s.grid.world, 'cypress', s.lx, s.lz, this._quat );
						const tc = this._tint( 0.25 + rand() * 0.05, 0.22 + rand() * 0.14, 0.56 + rand() * 0.16 ); // dark, brooding swamp green
						const yRoot = Math.max( s.h - 0.18, - 0.92 );
						this._pushRec( out[ 'cyp' + variant ], rx, yRoot, rz, scaleY, scale, this._quat, tc.r, tc.g, tc.b );

						// Drape gossamer Spanish Moss curtains under mature Bald Cypress boughs!
						if ( rand() < 0.78 ) {

							const mv = rand() < 0.5 ? 0 : 1;
							const mossH = yRoot + ( 9.5 + rand() * 4.5 ) * scaleY;
							const mc = this._tint( 0.20 + rand() * 0.04, 0.10, 0.70 + rand() * 0.12 );
							this._pushRec( out[ 'moss' + mv ], rx, mossH, rz, scale * ( 0.85 + rand() * 0.4 ), scale * 1.15, this._quat, mc.r, mc.g, mc.b );

						}
						any = true;
						continue;

					} else if ( roll < pCypress + pMangrove ) {

						const variant = ( rand() * 3 ) | 0;
						const scale = 0.76 + rand() * 0.56;
						const scaleY = scale * ( 0.86 + rand() * 0.26 );
						this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
						this._quat.setFromEuler( this._euler );
						leanTree( s.grid.world, 'mangrove', s.lx, s.lz, this._quat );
						const tc = this._tint( 0.27 + rand() * 0.05, 0.24 + rand() * 0.14, 0.54 + rand() * 0.16 );
						const yRoot = Math.max( s.h - 0.12, - 0.85 );
						this._pushRec( out[ 'mg' + variant ], rx, yRoot, rz, scaleY, scale, this._quat, tc.r, tc.g, tc.b );

						// Occasional Spanish moss festoon on older swamp mangroves
						if ( rand() < 0.30 ) {

							const mv = rand() < 0.5 ? 0 : 1;
							const mossH = yRoot + ( 5.5 + rand() * 2.2 ) * scaleY;
							const mc = this._tint( 0.21, 0.10, 0.92 );
							this._pushRec( out[ 'moss' + mv ], rx, mossH, rz, scale * 0.72, scale * 0.95, this._quat, mc.r, mc.g, mc.b );

						}
						any = true;
						continue;

					} else if ( roll < pCypress + pMangrove + pSnag ) {

						const variant = rand() < 0.5 ? 0 : 1;
						const scale = 0.78 + rand() * 0.62;
						this._euler.set( ( rand() - 0.5 ) * 0.12, rand() * TAU, ( rand() - 0.5 ) * 0.12 );
						this._quat.setFromEuler( this._euler );
						const tc = this._tint( 0.11, 0.08, 0.88 + rand() * 0.18 );
						this._pushRec( out[ 'snag' + variant ], rx, Math.max( s.h - 0.15, - 0.88 ), rz, scale, scale, this._quat, tc.r, tc.g, tc.b );
						any = true;
						continue;

					} else if ( roll < pCypress + pMangrove + pSnag + pSwampTF ) {

						const variant = ( rand() * 3 ) | 0;
						const scale = 0.72 + rand() * 0.52;
						this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
						this._quat.setFromEuler( this._euler );
						leanTree( s.grid.world, 'treefern', s.lx, s.lz, this._quat );
						const tc = this._tint( 0.27 + rand() * 0.04, 0.24, 0.58 + rand() * 0.16 );
						this._pushRec( out[ 'tf' + variant ], rx, s.h - 0.15, rz, scale, scale, this._quat, tc.r, tc.g, tc.b );
						any = true;
						continue;

					}

				}

				// Below waterline outside wetlands -> skip land canopy
				if ( s.h < 0.22 || s.inInlandWater ) continue;

				// ================================================================
				// HABITAT 2: ESTUARINE COASTAL MANGROVE FRINGE (River mouths & sheltered lagoons)
				// ================================================================
				if ( s.body === 6 || ( s.fresh > 0.35 && s.seaDist < 120 && s.h < 2.2 ) ) {

					if ( rand() < 0.32 * qDensity ) {

						const variant = ( rand() * 3 ) | 0;
						const scale = 0.72 + rand() * 0.48;
						this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
						this._quat.setFromEuler( this._euler );
						leanTree( s.grid.world, 'mangrove', s.lx, s.lz, this._quat );
						const tc = this._tint( 0.28 + rand() * 0.04, 0.22, 0.64 + rand() * 0.16 );
						this._pushRec( out[ 'mg' + variant ], rx, s.h - 0.15, rz, scale, scale, this._quat, tc.r, tc.g, tc.b );
						any = true;
						continue;

					}

				}

				// ================================================================
				// HABITAT 3: DENSE BEACH TROPICAL FOREST, WOODLAND CREEKS & UPLAND RAINFOREST
				// ================================================================
				const inBeachForest = sstep( 1.05, 2.3, s.h ) * ( 1 - sstep( 55, 165, s.seaDist ) ) * ( 1 - sstep( 0.44, 0.68, s.slope ) );
				const inBackBeach = sstep( 1.0, 2.1, s.h ) * ( 1 - sstep( 26, 75, s.seaDist ) ) * ( 1 - sstep( 0.40, 0.64, s.slope ) );

				// 1) Coconut Palms: LUSH, DENSE coastal beach groves leaning seawards + sunny lagoon & hill stands!
				const coastPalm = inBackBeach * ( 0.55 + 0.45 * sstep( 0.20, 0.66, clump ) );
				const lakePalm = s.fresh * sstep( 0.35, 1.4, s.h ) * ( 1 - sstep( 18, 45, s.h ) ) * ( 1 - sstep( 0.36, 0.58, s.slope ) ) * 0.42;
				const inlandPalm = sstep( 2.2, 7.0, s.h ) * ( 1 - sstep( 90, 170, s.h ) ) * ( 1 - sstep( 0.5, 0.85, s.slope ) ) * sstep( 0.26, 0.66, grove ) * 0.30;
				const pPalm = Math.max( coastPalm * 0.56, inBeachForest * 0.34, lakePalm, inlandPalm ) * qDensity;

				// 2) Tropical Broadleaf Canopy: DENSE coastal tropical jungle wall right behind beaches + riverside woodland (Image 6) + lush upland rainforest!
				const beachCanopy = inBeachForest * sstep( 1.85, 3.6, s.h ) * ( 0.44 + 0.42 * sstep( 0.24, 0.68, grove ) );
				const uplandForest = sstep( 6.0, 18.0, s.h ) * ( 1 - sstep( 185, 290, s.h ) ) * sstep( 0.30, 0.68, grove ) * sstep( 0.22, 0.62, clearing ) * 0.48;
				// continuous lowland + hillside rainforest: no bare lawns between the beach jungle
				// and the mountains; thins (never vanishes) in clearings, climbs steep slopes
				const hillForest = sstep( 2.3, 6.0, s.h ) * ( 1 - sstep( 200, 300, s.h ) ) * ( 0.42 + 0.58 * sstep( 0.18, 0.66, grove ) ) * ( 0.45 + 0.55 * sstep( 0.16, 0.58, clearing ) ) * 0.40 * ( 1 - Math.min( s.swamp * 3, 1 ) );
				const creekWoodland = s.fresh * sstep( 0.45, 2.2, s.h ) * ( 1 - sstep( 0.42, 0.65, s.slope ) ) * 0.46;
				const pBroad = Math.max( beachCanopy * 0.46, uplandForest, creekWoodland, hillForest ) * ( 1 - sstep( 0.68, 1.0, s.slope ) ) * qDensity;

				// 3) Giant Tropical Banana / Heliconia Fans: packing the mid-story right behind the white sand beach & along creeks (Image 3!)
				const beachBanana = inBeachForest * sstep( 1.35, 2.8, s.h ) * ( 1 - sstep( 18, 42, s.h ) ) * ( 0.45 + 0.55 * sstep( 0.28, 0.72, clump ) );
				const humidBanana = Math.max( s.fresh * 0.72, sstep( 5, 22, s.h ) * sstep( 0.45, 0.78, grove ) * 0.55 ) * ( 1 - sstep( 65, 115, s.h ) );
				const pBanana = Math.max( beachBanana * 0.36, humidBanana * 0.24 ) * ( 1 - sstep( 0.55, 0.85, s.slope ) ) * qDensity;

				// 4) Giant Tree Ferns: humid valleys, river/creek canyons, shadowed jungle hillsides
				const humidTF = Math.max( s.fresh * 0.90, inBeachForest * 0.45, sstep( 10, 32, s.h ) * sstep( 0.40, 0.74, grove ) * 0.75 );
				const pTreeFern = Math.max( humidTF, sstep( 3, 12, s.h ) * sstep( 0.3, 0.7, clump ) * 0.55 ) * sstep( 0.4, 1.8, s.h ) * ( 1 - sstep( 140, 230, s.h ) ) * ( 1 - sstep( 0.62, 0.95, s.slope ) ) * 0.24 * qDensity;

				const roll = rand();
				if ( roll < pPalm ) {

					const variant = ( rand() * 4 ) | 0;
					const leanInfo = this.palmLeans[ variant ];
					const seaYaw = Math.atan2( - s.dirZ, - s.dirX ) + ( rand() - 0.5 ) * 1.25;
					const scale = 0.80 + rand() * 0.56;
					this._euler.set( ( rand() - 0.5 ) * 0.08, leanInfo.a - seaYaw, ( rand() - 0.5 ) * 0.08 );
					this._quat.setFromEuler( this._euler );
					leanTree( s.grid.world, 'palm', s.lx, s.lz, this._quat );
					const tc = this._tint( 0.24 + rand() * 0.04, 0.14 + rand() * 0.10, 0.90 + rand() * 0.16 );
					this._pushRec( out[ 'palm' + variant ], rx, s.h - 0.20, rz, scale * ( 0.86 + rand() * 0.28 ), scale, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < pPalm + pBroad ) {

					const variant = ( rand() * 3 ) | 0;
					const scale = 0.74 + Math.pow( rand(), 0.82 ) * 0.72;
					this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
					this._quat.setFromEuler( this._euler );
					leanTree( s.grid.world, 'broadleaf', s.lx, s.lz, this._quat );
					const tc = this._tint( 0.25 + rand() * 0.06, 0.14 + rand() * 0.14, 0.84 + rand() * 0.20 );
					this._pushRec( out[ 'bl' + variant ], rx, s.h - 0.24, rz, scale * ( 0.86 + rand() * 0.26 ), scale, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < pPalm + pBroad + pBanana ) {

					const variant = ( rand() * 3 ) | 0;
					const scale = 0.78 + rand() * 0.62;
					this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
					this._quat.setFromEuler( this._euler );
					leanTree( s.grid.world, 'banana', s.lx, s.lz, this._quat );
					const tc = this._tint( 0.26 + rand() * 0.04, 0.16, 0.88 + rand() * 0.16 );
					this._pushRec( out[ 'ban' + variant ], rx, s.h - 0.14, rz, scale * ( 0.88 + rand() * 0.26 ), scale, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < pPalm + pBroad + pBanana + pTreeFern ) {

					const variant = ( rand() * 3 ) | 0;
					const scale = 0.72 + rand() * 0.56;
					this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
					this._quat.setFromEuler( this._euler );
					leanTree( s.grid.world, 'treefern', s.lx, s.lz, this._quat );
					const tc = this._tint( 0.25 + rand() * 0.04, 0.14, 0.88 + rand() * 0.16 );
					this._pushRec( out[ 'tf' + variant ], rx, s.h - 0.16, rz, scale * ( 0.88 + rand() * 0.24 ), scale, this._quat, tc.r, tc.g, tc.b );
					any = true;

				}

			}

		}

		if ( ! any ) return { empty: true };
		const packed = { empty: false };
		for ( const k in out ) packed[ k ] = out[ k ].length ? new Float32Array( out[ k ] ) : null;
		return packed;

	}

	_generateMicroCell( cx, cz ) {

		const rand = mulberry32( hashCell( cx, cz, 0x5c3d ) );
		const vx0 = cx * MICRO_CELL, vz0 = cz * MICRO_CELL;
		const qDensity = this.tier.density;

		let hasSite = false;
		for ( const [ ox, oz ] of [ [ 0.5, 0.5 ], [ 0.15, 0.15 ], [ 0.85, 0.15 ], [ 0.15, 0.85 ], [ 0.85, 0.85 ] ] ) {

			if ( this.data.worldHeightAt( vx0 + ox * MICRO_CELL, vz0 + oz * MICRO_CELL ) > - 2.2 ) {

				hasSite = true;
				break;

			}

		}
		if ( ! hasSite ) return { empty: true };

		const out = {
			shrub0: [], shrub1: [], shrub2: [],
			fern0: [], fern1: [], fern2: [],
			sedge0: [], sedge1: [],
			reed0: [], reed1: [],
			lily0: [], lily1: [],
			calamites0: [], calamites1: [],
			knees0: [], knees1: [],
			log0: [], log1: [],
			boulder0: [], boulder1: [], boulder2: [],
			coconut0: [],
		};
		let any = false;
		const STEP = 2.45;

		for ( let gz = 0; gz < MICRO_CELL - 1e-4; gz += STEP ) {

			for ( let gx = 0; gx < MICRO_CELL - 1e-4; gx += STEP ) {

				const rx = gx + rand() * STEP;
				const rz = gz + rand() * STEP;
				const vx = vx0 + rx, vz = vz0 + rz;

				const s = this._sampleSite( vx, vz, true );
				if ( ! s ) continue;

				const patch = 0.5 + 0.88 * this._noiseA.fbm( vx * 0.024 - 3.7, vz * 0.024 + 5.9, 2 );
				const micro = 0.5 + 0.88 * this._noiseB.fbm( vx * 0.055 + 1.9, vz * 0.055 - 8.2, 2 );
				const wetBank = Math.max( s.fresh, s.swamp );

				// ================================================================
				// A. AQUATIC & SEMI-AQUATIC SWAMP / LAKE / RIVER WATER PROPS
				// ================================================================
				if ( s.inInlandWater ) {

					if ( s.nav === 1 ) continue; // never clutter open navigable boat sloughs!
					const roll = rand();

					// 1) Floating Lily Pad & Lotus Carpets in calm shallow swamp pools & quiet lake coves (Image 1!)
					if ( s.h < - 0.12 && s.h > - 2.45 && s.flow < 0.24 && patch > 0.44 ) {

						const pLily = ( s.swamp > 0.22 ? 0.34 : 0.16 ) * qDensity;
						if ( roll < pLily ) {

							const v = rand() < 0.5 ? 0 : 1;
							const sc = 0.78 + rand() * 0.68;
							this._euler.set( 0, rand() * TAU, 0 );
							this._quat.setFromEuler( this._euler );
							const tc = this._tint( 0.24 + rand() * 0.05, 0.14, 0.90 + rand() * 0.16 );
							// Anchor right on the water surface (y = 0)
							this._pushRec( out[ 'lily' + v ], rx, 0.0, rz, 1.0, sc, this._quat, tc.r, tc.g, tc.b );
							any = true;
							continue;

						}

					}

					// 2) Shallow emergent marsh cattails & reeds (-0.68m .. +0.08m)
					if ( s.h > - 0.68 && s.flow < 0.32 && patch > 0.36 ) {

						const pReed = ( s.swamp > 0.22 ? 0.38 : 0.24 ) * qDensity;
						if ( roll < pReed ) {

							const v = rand() < 0.5 ? 0 : 1;
							const sc = 0.82 + rand() * 0.65;
							this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
							this._quat.setFromEuler( this._euler );
							const tc = this._tint( 0.22 + rand() * 0.05, 0.12, 0.90 + rand() * 0.14 );
							this._pushRec( out[ 'reed' + v ], rx, s.h - 0.04, rz, sc * ( 0.9 + rand() * 0.25 ), sc, this._quat, tc.r, tc.g, tc.b );
							any = true;
							continue;

						}

					}

					// 3) Cypress Knees poking out of dark swamp shallows
					if ( s.swamp > 0.24 && s.h > - 0.65 && roll < 0.20 * qDensity ) {

						const v = rand() < 0.5 ? 0 : 1;
						const sc = 0.72 + rand() * 0.58;
						this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
						this._quat.setFromEuler( this._euler );
						const tc = this._tint( 0.10, 0.08, 0.90 + rand() * 0.14 );
						this._pushRec( out[ 'knees' + v ], rx, s.h - 0.04, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
						any = true;
						continue;

					}

					// 4) Emergent Calamites / Horsetails in wet swamp shallows
					if ( s.swamp > 0.24 && s.h > - 0.55 && roll < 0.30 * qDensity ) {

						const v = rand() < 0.5 ? 0 : 1;
						const sc = 0.75 + rand() * 0.55;
						this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
						this._quat.setFromEuler( this._euler );
						const tc = this._tint( 0.24, 0.14, 0.90 );
						this._pushRec( out[ 'calamites' + v ], rx, s.h - 0.04, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
						any = true;
						continue;

					}

					// 5) Half-submerged mossy swamp logs & river boulders
					if ( s.h > - 0.50 && roll < 0.06 * qDensity ) {

						if ( s.swamp > 0.25 ) {

							const v = rand() < 0.5 ? 0 : 1;
							const sc = 0.75 + rand() * 0.55;
							this._euler.set( ( rand() - 0.5 ) * 0.12, rand() * TAU, ( rand() - 0.5 ) * 0.12 );
							this._quat.setFromEuler( this._euler );
							const tc = this._tint( 0.14, 0.08, 0.88 + rand() * 0.16 );
							this._pushRec( out[ 'log' + v ], rx, s.h + 0.05, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
							any = true;

						} else if ( s.fresh > 0.25 ) {

							// Smooth mossy river rocks sticking out of woodland streams (Image 6!)
							const v = ( rand() * 3 ) | 0;
							const sc = 0.45 + rand() * 0.72;
							this._euler.set( ( rand() - 0.5 ) * 0.15, rand() * TAU, ( rand() - 0.5 ) * 0.15 );
							this._quat.setFromEuler( this._euler );
							const tc = this._tint( 0.31, 0.32, 0.78 + rand() * 0.16 ); // mossy river stone
							this._pushRec( out[ 'boulder' + v ], rx, s.h + 0.08, rz, sc * 0.72, sc, this._quat, tc.r, tc.g, tc.b );
							any = true;

						}

					}
					continue;

				}

				// ================================================================
				// B. DRY LAND, SWAMP HUMMOCKS, BEACHES & ROCKY HEADLANDS
				// ================================================================
				const isCoastalBeach = s.seaDist < 52 && s.fresh < 0.15 && s.swamp < 0.15;

				// Sculpted coastal boulders along rocky headlands & coves (Images 3/4/5) + driftwood on upper swash
				if ( isCoastalBeach && s.h < 1.35 ) {

					if ( s.h > - 0.3 && ( s.slope > 0.12 || micro > 0.86 ) && micro > 0.56 && rand() < ( 0.12 + 0.12 * sstep( 0.12, 0.4, s.slope ) ) * qDensity ) {

						const v = ( rand() * 3 ) | 0;
						const sc = 0.65 + rand() * 1.35;
						this._euler.set( ( rand() - 0.5 ) * 0.22, rand() * TAU, ( rand() - 0.5 ) * 0.22 );
						this._quat.setFromEuler( this._euler );
						const tc = this._tint( 0.11, 0.06, 0.92 + rand() * 0.16 );
						this._pushRec( out[ 'boulder' + v ], rx, s.h - 0.14, rz, sc * 0.85, sc, this._quat, tc.r, tc.g, tc.b );
						any = true;

					} else if ( s.h > 0.72 && s.slope < 0.18 && patch > 0.68 && rand() < 0.018 * qDensity ) {

						const v = rand() < 0.5 ? 0 : 1;
						const sc = 0.68 + rand() * 0.52;
						this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
						this._quat.setFromEuler( this._euler );
						const tc = this._tint( 0.10, 0.06, 1.05 + rand() * 0.15 ); // sun-bleached beach driftwood
						this._pushRec( out[ 'log' + v ], rx, s.h - 0.05, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
						any = true;

					}
					continue;

				}

				const inBeachJungle = s.seaDist < 120 && s.h >= 1.35 && s.h < 22 && s.swamp < 0.18;
				const inSwampBank = s.swamp > 0.22 && s.h < 3.6;
				const inCreekBank = s.fresh > 0.25 && s.swamp < 0.25 && s.h < 3.2;

				const pReed = ( inSwampBank && s.h < 1.35 ? 0.24 * s.swamp : inCreekBank && s.h < 1.1 ? 0.16 * s.fresh : 0 ) * qDensity;
				const pKnees = inSwampBank && s.h < 1.4 && patch > 0.42 ? 0.18 * s.swamp * qDensity : 0;
				const pCalamites = wetBank > 0.22 && s.h < 2.2 && s.slope < 0.38 ? wetBank * sstep( 0.30, 0.70, patch ) * 0.22 * qDensity : 0;

				// Dense overlapping tropical shrubs behind the beach & on swamp hummocks (Image 3 & Image 1!)
				const pShrub = (
					( inBeachJungle ? 0.38 * sstep( 0.22, 0.68, patch * 0.6 + micro * 0.4 ) : 0 ) +
					( inSwampBank && s.h > 0.25 ? 0.24 * s.swamp : 0 ) +
					( s.h > 2.2 && ! inBeachJungle ? ( 0.10 + sstep( 0.30, 0.70, patch * 0.65 + micro * 0.35 ) * 0.26 ) : 0 ) +
					( s.h > 3 && s.slope > 0.3 ? 0.12 * sstep( 0.25, 0.65, micro ) : 0 )
				) * ( 1 - sstep( 0.72, 1.05, s.slope ) ) * qDensity;

				// Lush woodland & beach-forest sword ferns (Image 3 & Image 6!)
				const pFern = (
					( inBeachJungle ? 0.36 * sstep( 0.20, 0.68, micro ) : 0 ) +
					( inCreekBank ? 0.44 * s.fresh : 0 ) +
					( inSwampBank ? 0.34 * s.swamp : 0 ) +
					( s.h > 2.5 && ! isCoastalBeach ? 0.08 + 0.26 * sstep( 0.26, 0.70, patch ) : 0 )
				) * ( 1 - sstep( 0.76, 1.05, s.slope ) ) * qDensity;

				const pSedge = (
					( wetBank > 0.14 && s.h < 3.6 ? 0.30 * wetBank : 0 ) +
					( isCoastalBeach && s.h >= 1.35 && s.h < 4.5 ? 0.28 : 0 ) +
					( s.h > 0.6 && s.slope < 0.9 ? 0.18 * sstep( 0.28, 0.70, micro ) : 0 )
				) * qDensity;

				// Mossy river/creek stones (Image 6!) & rocky headland boulders (Images 3/4/5!)
				const pBoulder = (
					( inCreekBank && s.h < 1.5 && micro > 0.56 ? 0.14 : 0 ) +
					( s.slope > 0.2 && patch > 0.5 ? 0.05 + 0.07 * sstep( 0.3, 0.8, s.slope ) : 0 ) +
					( s.h > 2.5 && s.slope > 0.12 && micro > 0.74 ? 0.035 : 0 ) +
					( s.h > 30 ? 0.03 * sstep( 30, 90, s.h ) : 0 ) +
					( inSwampBank && micro > 0.72 ? 0.045 : 0 )
				) * qDensity;

				// Mossy fallen logs in swamps, creeks & dense jungle floor
				const pLog = (
					( inSwampBank && patch > 0.60 ? 0.052 : 0 ) +
					( inCreekBank && patch > 0.64 ? 0.028 : 0 ) +
					( inBeachJungle && s.h < 4.5 && patch > 0.70 ? 0.020 : 0 )
				) * qDensity;

				const pCoconut = s.seaDist < 160 && s.h > 1.35 && s.h < 18 && s.slope < 0.28 && s.swamp < 0.1 && patch > 0.54
					? 0.042 * qDensity
					: 0;

				const roll = rand();
				let acc = 0;

				if ( roll < ( acc += pReed ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.78 + rand() * 0.58;
					this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.22 + rand() * 0.04, 0.14, 0.90 + rand() * 0.14 );
					this._pushRec( out[ 'reed' + v ], rx, s.h - 0.04, rz, sc * ( 0.88 + rand() * 0.24 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pKnees ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.70 + rand() * 0.55;
					this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.10, 0.08, 0.92 );
					this._pushRec( out[ 'knees' + v ], rx, s.h - 0.05, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pCalamites ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.78 + rand() * 0.55;
					this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.24 + rand() * 0.04, 0.14, 0.90 + rand() * 0.14 );
					this._pushRec( out[ 'calamites' + v ], rx, s.h - 0.06, rz, sc * ( 0.88 + rand() * 0.25 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pShrub ) ) {

					const v = ( rand() * 3 ) | 0;
					const sc = 0.62 + rand() * 0.82;
					this._euler.set( ( rand() - 0.5 ) * 0.1, rand() * TAU, ( rand() - 0.5 ) * 0.1 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.24 + rand() * 0.06, 0.14 + rand() * 0.10 + ( inSwampBank ? 0.1 : 0 ), ( 0.84 + rand() * 0.20 ) * ( inSwampBank ? 0.66 : 1 ) );
					this._pushRec( out[ 'shrub' + v ], rx, s.h - 0.10, rz, sc * ( 0.86 + rand() * 0.28 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pFern ) ) {

					const v = ( rand() * 3 ) | 0;
					const sc = 0.66 + rand() * 0.62;
					this._euler.set( ( rand() - 0.5 ) * 0.1, rand() * TAU, ( rand() - 0.5 ) * 0.1 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.25 + rand() * 0.04, inSwampBank ? 0.24 : 0.14, ( 0.88 + rand() * 0.18 ) * ( inSwampBank ? 0.66 : 1 ) );
					this._pushRec( out[ 'fern' + v ], rx, s.h - 0.05, rz, sc * ( 0.88 + rand() * 0.24 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pSedge ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.68 + rand() * 0.56;
					this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( isCoastalBeach ? 0.16 + rand() * 0.05 : 0.23 + rand() * 0.04, 0.14, 0.90 + rand() * 0.14 );
					this._pushRec( out[ 'sedge' + v ], rx, s.h - 0.04, rz, sc * ( 0.85 + rand() * 0.30 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pBoulder ) ) {

					const v = ( rand() * 3 ) | 0;
					const sc = inCreekBank ? 0.42 + rand() * 0.68 : ( rand() < 0.22 ? 1.6 + rand() * 2.0 : 0.6 + rand() * 1.1 ) * ( 1 + sstep( 0.3, 0.8, s.slope ) * 0.5 );
					this._euler.set( ( rand() - 0.5 ) * 0.22, rand() * TAU, ( rand() - 0.5 ) * 0.22 );
					this._quat.setFromEuler( this._euler );
					const tc = rand() < 0.78 ? this._tint( 0.31, 0.28 + rand() * 0.1, 0.8 + rand() * 0.16 ) : this._tint( 0.12, 0.05, 0.86 + rand() * 0.18 );
					this._pushRec( out[ 'boulder' + v ], rx, s.h - 0.12 - s.slope * sc * 0.45, rz, sc * 0.82, sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pLog ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.72 + rand() * 0.58;
					this._euler.set( ( rand() - 0.5 ) * 0.12, rand() * TAU, ( rand() - 0.5 ) * 0.12 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.15, 0.08, 0.88 + rand() * 0.16 );
					this._pushRec( out[ 'log' + v ], rx, s.h - 0.05, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pCoconut ) ) {

					const sc = 0.85 + rand() * 0.38;
					this._euler.set( ( rand() - 0.5 ) * 0.6, rand() * TAU, ( rand() - 0.5 ) * 0.6 );
					this._quat.setFromEuler( this._euler );
					const greenNut = rand() < 0.32;
					const tc = this._color.setRGB( greenNut ? 0.30 : 0.38, greenNut ? 0.42 : 0.27, greenNut ? 0.14 : 0.15, SRGBColorSpace );
					this._pushRec( out.coconut0, rx, s.h - 0.02, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				}

			}

		}

		if ( ! any ) return { empty: true };
		const packed = { empty: false };
		for ( const k in out ) packed[ k ] = out[ k ].length ? new Float32Array( out[ k ] ) : null;
		return packed;

	}

	_put( layer, src, bx, bz ) {

		if ( ! src || ! layer ) return true;
		const count = src.length / FLORA_RECORD;
		if ( layer.n + count > layer.capacity ) return false;
		const dst = layer.data;
		const base = layer.n * FLORA_RECORD;
		dst.set( src, base );
		for ( let i = 0; i < count; i ++ ) {

			dst[ base + i * FLORA_RECORD ] += bx;
			dst[ base + i * FLORA_RECORD + 2 ] += bz;

		}
		layer.n += count;
		return true;

	}

	_uploadLayer( layer ) {

		layer.geometry.instanceCount = layer.n;
		layer.mesh.visible = layer.n > 0;
		if ( layer.n === 0 ) return;
		if ( Array.isArray( layer.buffer.updateRanges ) ) {

			layer.buffer.updateRanges.length = 0;
			layer.buffer.updateRanges.push( { start: 0, count: layer.n * FLORA_RECORD } );

		}
		layer.buffer.needsUpdate = true;

	}

	_rebuildMacro( vx, vz ) {

		this._macroDirty = false;
		const d = this.data, t = this.tier, L = this.layers;
		const macroKeys = [
			'palmNear0', 'palmNear1', 'palmNear2', 'palmNear3',
			'palmFar0', 'palmFar1', 'palmFar2', 'palmFar3',
			'tfNear0', 'tfNear1', 'tfNear2', 'tfFar0', 'tfFar1', 'tfFar2',
			'blNear0', 'blNear1', 'blNear2', 'blFar0', 'blFar1', 'blFar2',
			'banNear0', 'banNear1', 'banNear2', 'banFar0', 'banFar1', 'banFar2',
			'mgNear0', 'mgNear1', 'mgNear2', 'mgFar0', 'mgFar1', 'mgFar2',
			'cypNear0', 'cypNear1', 'cypNear2', 'cypFar0', 'cypFar1', 'cypFar2',
			'mossNear0', 'mossNear1',
			'snagNear0', 'snagNear1', 'snagFar0', 'snagFar1',
		];
		for ( const k of macroKeys ) L[ k ].n = 0;

		const n = Math.ceil( ( t.macroRadius + MACRO_CELL ) / MACRO_CELL );
		const near = [];
		for ( let dz = - n; dz <= n; dz ++ ) {

			for ( let dx = - n; dx <= n; dx ++ ) {

				const cx = this._macroCX + dx, cz = this._macroCZ + dz;
				const cell = this.macroCells.get( cx + ',' + cz );
				if ( ! cell || cell.empty ) continue;
				const dist = Math.hypot( ( cx + 0.5 ) * MACRO_CELL - vx, ( cz + 0.5 ) * MACRO_CELL - vz );
				if ( dist > t.macroRadius + MACRO_CELL * 0.75 ) continue;
				near.push( { cell, dist, bx: cx * MACRO_CELL - d.offsetX, bz: cz * MACRO_CELL - d.offsetZ } );

			}

		}
		near.sort( ( a, b ) => a.dist - b.dist );

		const putLOD = ( nearKey, farKey, src, bx, bz, isNear ) => {

			if ( ! src ) return;
			if ( ! ( isNear && this._put( L[ nearKey ], src, bx, bz ) ) ) {

				this._put( L[ farKey ], src, bx, bz );

			}

		};

		for ( const c of near ) {

			const isNear = c.dist < t.nearTree;
			for ( let i = 0; i < 4; i ++ ) putLOD( 'palmNear' + i, 'palmFar' + i, c.cell[ 'palm' + i ], c.bx, c.bz, isNear );
			for ( let i = 0; i < 3; i ++ ) {

				putLOD( 'tfNear' + i, 'tfFar' + i, c.cell[ 'tf' + i ], c.bx, c.bz, isNear );
				putLOD( 'blNear' + i, 'blFar' + i, c.cell[ 'bl' + i ], c.bx, c.bz, isNear );
				putLOD( 'banNear' + i, 'banFar' + i, c.cell[ 'ban' + i ], c.bx, c.bz, isNear );
				putLOD( 'mgNear' + i, 'mgFar' + i, c.cell[ 'mg' + i ], c.bx, c.bz, isNear );
				putLOD( 'cypNear' + i, 'cypFar' + i, c.cell[ 'cyp' + i ], c.bx, c.bz, isNear );

			}
			for ( let i = 0; i < 2; i ++ ) {

				putLOD( 'snagNear' + i, 'snagFar' + i, c.cell[ 'snag' + i ], c.bx, c.bz, isNear );
				if ( isNear ) this._put( L[ 'mossNear' + i ], c.cell[ 'moss' + i ], c.bx, c.bz );

			}

		}
		for ( const k of macroKeys ) this._uploadLayer( L[ k ] );

	}

	_rebuildMicro( vx, vz ) {

		this._microDirty = false;
		const d = this.data, t = this.tier, L = this.layers;
		const microKeys = [
			'shrubNear0', 'shrubNear1', 'shrubNear2', 'shrubFar0', 'shrubFar1', 'shrubFar2',
			'fernNear0', 'fernNear1', 'fernNear2', 'fernFar0', 'fernFar1', 'fernFar2',
			'sedgeNear0', 'sedgeNear1', 'sedgeFar0', 'sedgeFar1',
			'reedNear0', 'reedNear1', 'reedFar0', 'reedFar1',
			'lilyNear0', 'lilyNear1', 'lilyFar0', 'lilyFar1',
			'calamites0', 'calamites1', 'knees0', 'knees1',
			'log0', 'log1', 'boulder0', 'boulder1', 'boulder2', 'coconut0',
		];
		for ( const k of microKeys ) L[ k ].n = 0;

		const n = Math.ceil( ( t.microRadius + MICRO_CELL ) / MICRO_CELL );
		const near = [];
		for ( let dz = - n; dz <= n; dz ++ ) {

			for ( let dx = - n; dx <= n; dx ++ ) {

				const cx = this._microCX + dx, cz = this._microCZ + dz;
				const cell = this.microCells.get( cx + ',' + cz );
				if ( ! cell || cell.empty ) continue;
