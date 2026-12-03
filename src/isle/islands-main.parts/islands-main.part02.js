		const irr = a.skyIrradiance;
		const nightAmb = 0.012 * G.night.value;
		G.skyIrradiance.value.setRGB( irr[ 0 ] + nightAmb * 0.6, irr[ 1 ] + nightAmb * 0.7, irr[ 2 ] + nightAmb );
		G.horizonColor.value.setRGB( a.horizon[ 0 ], a.horizon[ 1 ], a.horizon[ 2 ] );

	}

	// ------------------------------------------------------------ frame (order follows App._frame)
	frame( dt ) {

		const { engine, camera } = this;
		GPU.beginFrame();
		FrameUniforms.fields.frameIndex.value = GPU.frame;
		G.dt.value = dt;
		G.time.value += dt;
		this.envControls.advanceTime( dt ); // the day/night cycle (wraps at 24 h)

		// boat physics first so the cameras follow this frame's pose (App.js)
		this.boatCtl.update( dt );
		if ( this.mode === 'look' ) {

			const target = this.player.mode === 'boat' || this.player.mode === 'deck' ? this.boat.group.position : this.player.position;
			this.lookCam.update( dt, target, camera, ( x, z ) => this.data.heightAt( x, z ) );

		} else {

			this.player.update( dt );
			this.applyStickSpeedCap();

		}
		this.input.endFrame();

		this.updateSun();
		this.atmosphere.update( dt, camera.position.y );
		this.applyAtmosphereReadback();

		this.query.setCamera( camera.position.x, camera.position.z );
		this.boatCtl.queueQueries();
		this.query.update();
		if ( this.query.cpuValid ) {

			const h0 = this.query.cpu[ 0 ];
			const h = Number.isFinite( h0 ) ? h0 : this.camWaterH;
			// The physics stays dry (DryQuery's answer is the dry sentinel, so the walker and the boat keep
			// to the ground), but the water is drawn again: water/WaterSheets.js moves the sea sheet with the
			// camera and knows the surface over the eye — the sea's, or a lake's, river's or marsh's own level —
			// and whether the eye is under it. That is the switch for the underwater murk in every shader.
			const eye = this.water.update( dt, camera );
			this.camWaterH = eye.wet ? eye.surface : h;
			G.cameraWaterHeight.value = this.camWaterH;
			G.cameraUnderwater.value = eye.under ? 1 : 0;

		}
		this.freshwater.update( dt, camera, this.shifting );
		if ( this.flora ) this.flora.update( dt, camera, this.shifting );
		if ( this.grass ) this.grass.update( dt, camera, this.shifting );
		if ( this.marine ) this.marine.update( dt, camera, this.shifting );
		if ( this.airMotes ) this.airMotes.update( dt, camera, this.camWaterH );
		if ( this.clouds ) this.clouds.update( dt, camera );
		if ( this.environment ) this.environment.update( dt );
		this.terrain.update( camera );
		for ( const horizon of this.horizons.values() ) horizon.update( camera );
		this.boat.update( dt );

		// HUD state + the endless world
		const uiMode = this.mode === 'look' ? 'look' : this.player.mode;
		this.hud.setState( uiMode, this.mode === 'look' ? null : this.player.prompt, {
			kn: this.boatCtl.velocity.length() * 1.94384,
			throttle: this.boatCtl.throttle,
		} );
		this.hud.setEnvTime( this.settings.timeOfDay );
		this._shiftCheckT -= dt;
		if ( this._shiftCheckT <= 0 ) { this._shiftCheckT = 0.5; this.maybeShift(); }

		setFrameCamera( camera, engine.width, engine.height );
		this.shadows.render( this.scene, engine.meshRenderer, this.shadows.update( camera, G.sunDir.value ) );
		if ( this.marine ) this.marine.prepareRender( GPU.getEncoder(), camera );
		this.sceneRenderer.render();
		if ( this.hud && this.hud.isOpen() ) {

			const s = this.renderer.stats;
			const marineTris = this.marine && this.marine.frameTris ? this.marine.frameTris : 0;
			this.hud.setStats( { triangles: s.triangles + marineTris, draws: s.draws } );

		}
		const view = GPU.context.getCurrentTexture().createView();
		this.present.render( { colorViews: [ view ], clear: [ 0, 0, 0, 1 ] } );
		GPU.submit();

		const now = performance.now();
		this._fpsFrames ++;
		if ( this._fpsLastT === 0 ) this._fpsLastT = now;
		const elapsed = now - this._fpsLastT;
		if ( elapsed >= 250 ) {

			const fps = ( this._fpsFrames * 1000 ) / elapsed;
			const ms = elapsed / this._fpsFrames;
			if ( this.hud ) this.hud.setFPS( fps, ms );
			this._fpsLastT = now;
			this._fpsFrames = 0;

		}

	}

	// Seakelp draws into the stored opaque colour + depth. Its pipelines write one
	// colour target; the scene pass also carries velocity and a water mask, so this
	// is a load pass on the colour attachment rather than a shader shim.
	drawSeakelp( rt ) {

		if ( ! this.marine || ! this.marine.activeChunks.length ) return;
		const enc = GPU.getEncoder();
		const pass = enc.beginRenderPass( {
			label: 'seakelp',
			colorAttachments: [ { view: rt.textures[ 0 ].view(), loadOp: 'load', storeOp: 'store' } ],
			depthStencilAttachment: {
				view: rt.depthTexture.view(),
				depthLoadOp: 'load',
				depthStoreOp: 'store',
			},
		} );
		this.marine.drawOpaque( pass );
		pass.end();

	}

	// island29's analog rule — speed follows the push. tidewater's Player
	// reads boolean keys, so after its update we cap the walker's horizontal
	// speed at the stick's fraction of the mode's full speed (direction and
	// physics are untouched; desktop keys never trigger this).
	applyStickSpeedCap() {

		const f = this.input;
		if ( ! f.stickActive || f.stickMag >= 0.97 ) return;
		const p = this.player;
		if ( p.mode !== 'walk' && p.mode !== 'swim' ) return;
		const run = f.down( 'ShiftLeft' ) || f.down( 'ShiftRight' );
		const full = p.mode === 'swim' ? 2.9 : run ? 6.2 : 3.0; // Player's own speed constants
		const cap = full * f.stickMag;
		const hs = Math.hypot( p.velocity.x, p.velocity.z );
		if ( hs > cap && hs > 1e-4 ) {

			const s = cap / hs;
			p.velocity.x *= s;
			p.velocity.z *= s;

		}

	}

}

// ---------------------------------------------------------------- boot helpers
function nextFrame() {

	return new Promise( ( r ) => requestAnimationFrame( r ) );

}
function showLoader( msg ) {

	const l = document.getElementById( 'loader' );
	if ( l ) { l.style.display = ''; document.getElementById( 'loader-text' ).textContent = msg; }

}
function hideLoader() {

	const l = document.getElementById( 'loader' );
	if ( l ) l.style.display = 'none';

}

const loaderText = document.getElementById( 'loader-text' );
const app = new IslandsApp( document.getElementById( 'app' ) );
window.__islands = app;
installExplore( app, { showLoader, hideLoader, nextFrame } );
app.init( ( msg ) => { if ( loaderText ) loaderText.textContent = msg; } ).then( () => {

	hideLoader();
	app.ready = true;
	window.dispatchEvent( new CustomEvent( 'isle:ready' ) );

} ).catch( ( err ) => {

	console.error( err );
	app.failed = err && err.message ? err.message : String( err );
	window.dispatchEvent( new CustomEvent( 'isle:failed' ) );
	if ( loaderText ) {

		const msg = err && err.message ? err.message : String( err );
		const gpuFailure = ! navigator.gpu || /webgpu|adapter/i.test( msg );
		loaderText.innerHTML = 'Could not start.<br>' + msg +
			( gpuFailure ? '<br><br>This experience needs WebGPU (a recent Chrome/Edge, or Safari 26+).' : '' );
		loaderText.style.color = '#ffb4a2';

	}

} );
