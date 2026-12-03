				const dist = Math.hypot( ( cx + 0.5 ) * MICRO_CELL - vx, ( cz + 0.5 ) * MICRO_CELL - vz );
				if ( dist > t.microRadius + MICRO_CELL * 0.75 ) continue;
				near.push( { cell, dist, bx: cx * MICRO_CELL - d.offsetX, bz: cz * MICRO_CELL - d.offsetZ } );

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

			const isNear = c.dist < t.nearUnder;
			for ( let i = 0; i < 3; i ++ ) {

				putLOD( 'shrubNear' + i, 'shrubFar' + i, c.cell[ 'shrub' + i ], c.bx, c.bz, isNear );
				putLOD( 'fernNear' + i, 'fernFar' + i, c.cell[ 'fern' + i ], c.bx, c.bz, isNear );
				this._put( L[ 'boulder' + i ], c.cell[ 'boulder' + i ], c.bx, c.bz );

			}
			for ( let i = 0; i < 2; i ++ ) {

				putLOD( 'sedgeNear' + i, 'sedgeFar' + i, c.cell[ 'sedge' + i ], c.bx, c.bz, isNear );
				putLOD( 'reedNear' + i, 'reedFar' + i, c.cell[ 'reed' + i ], c.bx, c.bz, isNear );
				putLOD( 'lilyNear' + i, 'lilyFar' + i, c.cell[ 'lily' + i ], c.bx, c.bz, isNear );
				this._put( L[ 'calamites' + i ], c.cell[ 'calamites' + i ], c.bx, c.bz );
				this._put( L[ 'knees' + i ], c.cell[ 'knees' + i ], c.bx, c.bz );
				this._put( L[ 'log' + i ], c.cell[ 'log' + i ], c.bx, c.bz );

			}
			this._put( L.coconut0, c.cell.coconut0, c.bx, c.bz );

		}
		for ( const k of microKeys ) this._uploadLayer( L[ k ] );

	}

	warm( cameraPos, budgetMs = 130 ) {

		const fakeCam = { position: cameraPos, matrixWorld: { elements: [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ] } };
		this.update( 0, fakeCam, false, budgetMs );

	}

	update( dt, camera, shifting = false, budgetMs = 2.0 ) {

		const U = this.params.fields;
		U.camPos.value.copy( camera.position );
		if ( camera.matrixWorld && camera.matrixWorld.elements ) {

			const m = camera.matrixWorld.elements;
			U.camRight.value.set( m[ 0 ], m[ 1 ], m[ 2 ] ).normalize();
			U.camUp.value.set( m[ 4 ], m[ 5 ], m[ 6 ] ).normalize();

		}
		const wd = G.windDir.value;
		const ws = G.windSpeed.value;
		U.windDir.value.copy( wd );
		U.windAmt.value = Math.min( 1.4, ws / 12 );
		U.time.value = G.time.value;
		const gustSpd = 0.7 * ws + 1.5;
		this._gust.x = ( this._gust.x + wd.x * gustSpd * dt ) % 10000;
		this._gust.y = ( this._gust.y + wd.y * gustSpd * dt ) % 10000;
		U.gustOffset.value.copy( this._gust );
		U.worldOffset.value.set( this.data.offsetX, this.data.offsetZ );

		if ( shifting ) return;

		const d = this.data, t = this.tier;
		const vx = camera.position.x + d.offsetX;
		const vz = camera.position.z + d.offsetZ;
		const offsetMoved = d.offsetX !== this._ox || d.offsetZ !== this._oz;
		if ( offsetMoved ) {

			this._ox = d.offsetX;
			this._oz = d.offsetZ;
			this._macroDirty = true;
			this._microDirty = true;

		}

		// Queue macro cells
		const mcx = Math.floor( vx / MACRO_CELL ), mcz = Math.floor( vz / MACRO_CELL );
		if ( mcx !== this._macroCX || mcz !== this._macroCZ ) {

			this._macroCX = mcx;
			this._macroCZ = mcz;
			this._macroDirty = true;
			const n = Math.ceil( ( t.macroRadius + MACRO_CELL ) / MACRO_CELL );
			this.macroQueue.length = 0;
			for ( let dz = - n; dz <= n; dz ++ ) {

				for ( let dx = - n; dx <= n; dx ++ ) {

					if ( Math.hypot( dx, dz ) * MACRO_CELL > t.macroRadius + MACRO_CELL ) continue;
					const key = ( mcx + dx ) + ',' + ( mcz + dz );
					if ( ! this.macroCells.has( key ) ) this.macroQueue.push( [ mcx + dx, mcz + dz, dx * dx + dz * dz ] );

				}

			}
			this.macroQueue.sort( ( a, b ) => a[ 2 ] - b[ 2 ] );
			if ( this.macroCells.size > 1400 ) {

				for ( const key of this.macroCells.keys() ) {

					const [ x, z ] = key.split( ',' ).map( Number );
					if ( Math.abs( x - mcx ) > n + 6 || Math.abs( z - mcz ) > n + 6 ) this.macroCells.delete( key );

				}

			}

		}

		// Queue micro cells
		const ucx = Math.floor( vx / MICRO_CELL ), ucz = Math.floor( vz / MICRO_CELL );
		if ( ucx !== this._microCX || ucz !== this._microCZ ) {

			this._microCX = ucx;
			this._microCZ = ucz;
			this._microDirty = true;
			const n = Math.ceil( ( t.microRadius + MICRO_CELL ) / MICRO_CELL );
			this.microQueue.length = 0;
			for ( let dz = - n; dz <= n; dz ++ ) {

				for ( let dx = - n; dx <= n; dx ++ ) {

					if ( Math.hypot( dx, dz ) * MICRO_CELL > t.microRadius + MICRO_CELL ) continue;
					const key = ( ucx + dx ) + ',' + ( ucz + dz );
					if ( ! this.microCells.has( key ) ) this.microQueue.push( [ ucx + dx, ucz + dz, dx * dx + dz * dz ] );

				}

			}
			this.microQueue.sort( ( a, b ) => a[ 2 ] - b[ 2 ] );
			if ( this.microCells.size > 900 ) {

				for ( const key of this.microCells.keys() ) {

					const [ x, z ] = key.split( ',' ).map( Number );
					if ( Math.abs( x - ucx ) > n + 6 || Math.abs( z - ucz ) > n + 6 ) this.microCells.delete( key );

				}

			}

		}

		const t0 = performance.now();
		while ( ( this.macroQueue.length || this.microQueue.length ) && performance.now() - t0 < budgetMs ) {

			if ( this.microQueue.length ) {

				const [ cx, cz ] = this.microQueue.shift();
				const cell = this._generateMicroCell( cx, cz );
				this.microCells.set( cx + ',' + cz, cell );
				if ( ! cell.empty ) this._microDirty = true;

			}
			if ( this.macroQueue.length && performance.now() - t0 < budgetMs ) {

				const [ cx, cz ] = this.macroQueue.shift();
				const cell = this._generateMacroCell( cx, cz );
				this.macroCells.set( cx + ',' + cz, cell );
				if ( ! cell.empty ) this._macroDirty = true;

			}

		}

		this._tick = ( this._tick + 1 ) & 3;
		if ( this._macroDirty && ( ! this.macroQueue.length || this._tick === 0 || offsetMoved ) ) this._rebuildMacro( vx, vz );
		if ( this._microDirty && ( ! this.microQueue.length || this._tick === 2 || offsetMoved ) ) this._rebuildMicro( vx, vz );

	}

}
