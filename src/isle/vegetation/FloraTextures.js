import { Texture } from '../engine/gpu/Texture.js';
import { generateMipmaps } from '../engine/gpu/Mipmaps.js';

// Seeded PRNG (mulberry32)
export function mulberry32( seed ) {

	let e = seed >>> 0;
	return function () {

		e = ( e + 1831565813 ) >>> 0;
		let t = e;
		t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

// Convert sRGB byte (0..255) to linear byte (0..255) with RGB bleed into transparent pixels for halo-free mipmaps
const SRGB_TO_LIN = new Uint8Array( 256 );
for ( let i = 0; i < 256; i ++ ) {

	const s = i / 255;
	const lin = s <= 0.04045 ? s / 12.92 : Math.pow( ( s + 0.055 ) / 1.055, 2.4 );
	SRGB_TO_LIN[ i ] = Math.min( 255, Math.max( 0, Math.round( lin * 255 ) ) );

}

function makeCanvasTexture( label, drawFn, size = 512 ) {

	const canvas = document.createElement( 'canvas' );
	canvas.width = canvas.height = size;
	const ctx = canvas.getContext( '2d' );
	drawFn( ctx, size );
	const img = ctx.getImageData( 0, 0, size, size ).data;
	const out = new Uint8Array( size * size * 4 );

	for ( let i = 0; i < img.length; i += 4 ) {

		out[ i ] = SRGB_TO_LIN[ img[ i ] ];
		out[ i + 1 ] = SRGB_TO_LIN[ img[ i + 1 ] ];
		out[ i + 2 ] = SRGB_TO_LIN[ img[ i + 2 ] ];
		out[ i + 3 ] = img[ i + 3 ];

	}
	// Multi-pass color dilation into transparent border texels to prevent dark alpha-cutout fringes in mipmaps
	const tmp = new Uint8Array( out.length );
	for ( let pass = 0; pass < 4; pass ++ ) {

		tmp.set( out );
		for ( let y = 0; y < size; y ++ ) {

			for ( let x = 0; x < size; x ++ ) {

				const o = ( y * size + x ) * 4;
				if ( out[ o + 3 ] > 24 ) continue;
				let r = 0, g = 0, b = 0, n = 0;
				for ( let dy = - 1; dy <= 1; dy ++ ) {

					const yy = y + dy;
					if ( yy < 0 || yy >= size ) continue;
					for ( let dx = - 1; dx <= 1; dx ++ ) {

						const xx = x + dx;
						if ( xx < 0 || xx >= size ) continue;
						const no = ( yy * size + xx ) * 4;
						if ( out[ no + 3 ] > 24 || ( pass > 0 && ( out[ no ] | out[ no + 1 ] | out[ no + 2 ] ) !== 0 ) ) {

							r += out[ no ];
							g += out[ no + 1 ];
							b += out[ no + 2 ];
							n ++;

						}

					}

				}
				if ( n > 0 ) {

					tmp[ o ] = ( r / n ) | 0;
					tmp[ o + 1 ] = ( g / n ) | 0;
					tmp[ o + 2 ] = ( b / n ) | 0;

				}

			}

		}
		out.set( tmp );

	}

	const tex = new Texture( {
		label,
		width: size,
		height: size,
		format: 'rgba8unorm',
		mips: true,
		usage: [ 'sample', 'copyDst', 'render' ],
		data: out,
	} );
	generateMipmaps( tex );
	return tex;

}

function drawPinna( ctx, x0, y0, len, halfW, angle, curve, colBase, colTip ) {

	const x1 = x0 + Math.cos( angle ) * len;
	const y1 = y0 + Math.sin( angle ) * len;
	const cx = x0 + Math.cos( angle + curve ) * len * 0.56;
	const cy = y0 + Math.sin( angle + curve ) * len * 0.56;
	const nx = - Math.sin( angle ) * halfW;
	const ny = Math.cos( angle ) * halfW;
	const grad = ctx.createLinearGradient( x0, y0, x1, y1 );
	grad.addColorStop( 0, colBase );
	grad.addColorStop( 1, colTip );
	ctx.fillStyle = grad;
	ctx.beginPath();
	ctx.moveTo( x0 + nx * 0.45, y0 + ny * 0.45 );
	ctx.quadraticCurveTo( cx + nx, cy + ny, x1, y1 );
	ctx.quadraticCurveTo( cx - nx, cy - ny, x0 - nx * 0.45, y0 - ny * 0.45 );
	ctx.fill();

}

// 1. Photorealistic pinnate Coconut Palm frond texture (stem base at y=S / UV.y=1, pointed tip at y=0 / UV.y=0)
export function createPalmFrondTexture() {

	return makeCanvasTexture( 'floraPalmFrond', ( ctx, S ) => {

		const rand = mulberry32( 17 );
		ctx.clearRect( 0, 0, S, S );

		// Bare woody petiole base at bottom 8% so frond emerges naturally from the crown
		const pairs = 64;
		for ( let s = 0; s < pairs; s ++ ) {

			const c = s / ( pairs - 1 ); // 0 = base near trunk, 1 = pointed tip
			const y = S * ( 0.92 - c * 0.895 );
			// Classic lanceolate coconut frond envelope: narrow near petiole, widest at 38%, gracefully tapering to pointed tip
			const rise = Math.pow( Math.min( 1, c / 0.28 ), 0.65 );
			const fall = Math.pow( Math.max( 0.04, 1 - Math.max( 0, c - 0.30 ) / 0.70 ), 0.78 );
			const env = rise * fall;
			const len = S * 0.475 * Math.max( 0.08, env ) * ( 0.90 + rand() * 0.18 );
			// Leaflets sweep forward toward the tip (smaller angle near tip)
			const sweep = 0.42 + 0.68 * Math.pow( c, 0.85 ) + ( rand() - 0.5 ) * 0.08;
			const halfW = S * ( 0.0085 - 0.0032 * c );

			for ( const side of [ - 1, 1 ] ) {

				// Occasional natural wind gap between leaflets
				if ( c > 0.15 && c < 0.85 && rand() < 0.04 ) continue;
				const l = 0.80 + rand() * 0.32;
				const warm = rand() * 0.18;
				const ang = side < 0 ? Math.PI + sweep : - sweep;
				const c0 = `rgb(${ ( ( 38 + warm * 24 ) * l ) | 0 },${ ( ( 88 + warm * 16 ) * l ) | 0 },${ ( 24 * l ) | 0 })`;
				const c1 = `rgb(${ ( ( 86 + warm * 44 ) * l ) | 0 },${ ( ( 142 + warm * 22 ) * l ) | 0 },${ ( 42 * l ) | 0 })`;
				drawPinna( ctx, S * 0.5, y, len, halfW, ang, side * ( 0.14 - 0.06 * c ), c0, c1 );

				// Crisp pale central vein down each leaflet for sunlit realism
				const vx1 = S * 0.5 + Math.cos( ang ) * len * 0.85;
				const vy1 = y + Math.sin( ang ) * len * 0.85;
				ctx.strokeStyle = `rgba(176,204,104,${ ( 0.22 * l ).toFixed( 2 ) })`;
				ctx.lineWidth = Math.max( 0.8, S * 0.0018 );
				ctx.beginPath();
				ctx.moveTo( S * 0.5, y );
				ctx.lineTo( vx1, vy1 );
				ctx.stroke();

			}

		}

		// Tapering central woody rachis / petiole
		const rGrad = ctx.createLinearGradient( S * 0.5, S, S * 0.5, S * 0.02 );
		rGrad.addColorStop( 0, '#5a502c' );
		rGrad.addColorStop( 0.18, '#4a6825' );
		rGrad.addColorStop( 1, '#7ea03a' );
		ctx.fillStyle = rGrad;
		ctx.beginPath();
		ctx.moveTo( S * 0.5 - S * 0.015, S );
		ctx.lineTo( S * 0.5 + S * 0.015, S );
		ctx.lineTo( S * 0.5 + S * 0.0025, S * 0.02 );
		ctx.lineTo( S * 0.5 - S * 0.0025, S * 0.02 );
		ctx.closePath();
		ctx.fill();

		// Sunlit upper ridge along rachis
		ctx.strokeStyle = 'rgba(182,208,112,0.58)';
		ctx.lineWidth = S * 0.0038;
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo( S * 0.5, S * 0.96 );
		ctx.lineTo( S * 0.5, S * 0.03 );
		ctx.stroke();

	}, 512 );

}

// 2. Crisp bipinnate Tropical Fern frond texture (base at y=S / UV.y=1, tip at y=0 / UV.y=0)
export function createFernFrondTexture() {

	return makeCanvasTexture( 'floraFernFrond', ( ctx, S ) => {

		const rand = mulberry32( 31 );
		ctx.clearRect( 0, 0, S, S );
		const pairs = 50;
		for ( let s = 0; s < pairs; s ++ ) {

			const c = s / ( pairs - 1 );
			const y = S * ( 0.95 - c * 0.92 );
			const env = Math.pow( Math.sin( Math.PI * Math.min( 1, 0.06 + 0.94 * Math.pow( c, 0.78 ) ) ), 0.72 );
			const len = S * 0.47 * Math.max( 0.06, env );
			const sweep = 0.52 + 0.52 * c;
			for ( const side of [ - 1, 1 ] ) {

				const l = 0.78 + rand() * 0.34;
				const ang = side < 0 ? Math.PI + sweep : - sweep;
				const x0 = S * 0.5;
				const sub = 9;
				const dx = Math.cos( ang ), dy = Math.sin( ang );
				for ( let v = 0; v < sub; v ++ ) {

					const b = ( v + 0.42 ) / sub;
					const px = x0 + dx * len * b;
					const py = y + dy * len * b;
					const w = len * 0.21 * ( 1 - b * 0.68 );
					for ( const E of [ - 1, 1 ] ) {

						drawPinna(
							ctx, px, py, w, S * 0.0072, ang + E * 0.95, 0.12 * E,
							`rgb(${ ( 34 * l ) | 0 },${ ( 94 * l ) | 0 },${ ( 22 * l ) | 0 })`,
							`rgb(${ ( 94 * l ) | 0 },${ ( 158 * l ) | 0 },${ ( 44 * l ) | 0 })`
						);

					}

				}
				ctx.strokeStyle = 'rgba(34,76,22,0.92)';
				ctx.lineWidth = S * 0.0044;
				ctx.beginPath();
				ctx.moveTo( x0, y );
				ctx.lineTo( x0 + dx * len, y + dy * len );
				ctx.stroke();

			}

		}
		ctx.strokeStyle = '#2d521b';
		ctx.lineWidth = S * 0.011;
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo( S * 0.5, S );
		ctx.lineTo( S * 0.5, S * 0.025 );
		ctx.stroke();

	}, 512 );

}

// 3. Lush Botanical Broadleaf & Mangrove Leaf-Cluster Texture
export function createLeafClusterTexture() {

	return makeCanvasTexture( 'floraLeafCluster', ( ctx, S ) => {

		const rand = mulberry32( 99 );
		ctx.clearRect( 0, 0, S, S );
		const cx = S / 2, cy = S / 2;
		const rgb = ( r, g, b ) => `rgb(${ Math.min( 255, Math.max( 0, r ) ) | 0 },${ Math.min( 255, Math.max( 0, g ) ) | 0 },${ Math.min( 255, Math.max( 0, b ) ) | 0 })`;
		ctx.lineCap = 'round';

		// Dark woody branching twigs underneath the foliage cluster
		for ( let n = 0; n < 13; n ++ ) {

			const ang = rand() * Math.PI * 2;
			const len = S * ( 0.22 + rand() * 0.18 );
			const bend = ( rand() - 0.5 ) * 0.65;
			ctx.strokeStyle = 'rgba(58,44,28,0.92)';
			ctx.lineWidth = S * ( 0.0055 + rand() * 0.0045 );
			ctx.beginPath();
			ctx.moveTo( cx, cy );
			ctx.quadraticCurveTo(
				cx + Math.cos( ang + bend ) * len * 0.55,
				cy + Math.sin( ang + bend ) * len * 0.55,
				cx + Math.cos( ang ) * len,
				cy + Math.sin( ang ) * len
			);
			ctx.stroke();

		}

		// Dense layered glossy oval tropical leaves with depth shading (dark interior -> sunlit tips)
		const leaves = 265;
		for ( let n = 0; n < leaves; n ++ ) {

			const t = n / leaves;
			const ang = rand() * Math.PI * 2;
			const lobe = 0.80 + 0.20 * Math.sin( ang * 3 + 1.3 ) * Math.cos( ang * 2 - 0.4 );
			const l = S * ( 0.048 + rand() * 0.042 );
			const u = l * ( 0.36 + rand() * 0.15 );
			const d = Math.min( Math.pow( rand(), 0.58 ) * S * 0.44 * lobe * ( 0.46 + 0.54 * t ), S * 0.47 - l );
			const px = cx + Math.cos( ang ) * d;
			const py = cy + Math.sin( ang ) * d;
			const f = 0.48 + 0.52 * t + ( rand() - 0.5 ) * 0.18;
			const g = ( 104 + rand() * 54 ) * f;
			const r = g * ( 0.44 + rand() * 0.18 );
			const b = g * ( 0.18 + rand() * 0.10 );

			ctx.save();
			ctx.translate( px, py );
			ctx.rotate( ang + ( rand() - 0.5 ) * 1.35 );
			const grad = ctx.createLinearGradient( 0, - u, 0, u );
			grad.addColorStop( 0, rgb( r * 1.28, g * 1.24, b * 1.12 ) );
			grad.addColorStop( 0.55, rgb( r * 0.96, g * 1.0, b * 0.90 ) );
			grad.addColorStop( 1, rgb( r * 0.52, g * 0.62, b * 0.56 ) );
			ctx.fillStyle = grad;
			ctx.beginPath();
			ctx.moveTo( 0, 0 );
			ctx.bezierCurveTo( l * 0.28, - u * 1.12, l * 0.74, - u * 0.92, l, 0 );
			ctx.bezierCurveTo( l * 0.74, u * 0.92, l * 0.28, u * 1.12, 0, 0 );
			ctx.fill();

			ctx.strokeStyle = 'rgba(168,202,118,0.26)';
			ctx.lineWidth = Math.max( 1, S * 0.0020 );
			ctx.beginPath();
			ctx.moveTo( l * 0.06, 0 );
			ctx.lineTo( l * 0.90, 0 );
			ctx.stroke();
			ctx.restore();

		}

	}, 512 );

}

// 4. Feathery Bald Cypress Swamp Foliage Cluster (delicate cypress needle sprays + mossy twigs, Image 1!)
export function createCypressFoliageTexture() {

	return makeCanvasTexture( 'floraCypressFoliage', ( ctx, S ) => {

		const rand = mulberry32( 409 );
		ctx.clearRect( 0, 0, S, S );
		const cx = S / 2, cy = S / 2;

		// Gnarled swamp twigs radiating outward
		ctx.lineCap = 'round';
		for ( let n = 0; n < 16; n ++ ) {

			const ang = ( n / 16 ) * Math.PI * 2 + ( rand() - 0.5 ) * 0.35;
			const len = S * ( 0.25 + rand() * 0.19 );
			ctx.strokeStyle = 'rgba(62,54,36,0.92)';
			ctx.lineWidth = S * ( 0.0045 + rand() * 0.003 );
			ctx.beginPath();
			ctx.moveTo( cx, cy );
			ctx.quadraticCurveTo(
				cx + Math.cos( ang + 0.2 ) * len * 0.5,
				cy + Math.sin( ang + 0.2 ) * len * 0.5,
				cx + Math.cos( ang ) * len,
				cy + Math.sin( ang ) * len
			);
			ctx.stroke();

		}

		// Feathery bald cypress pinnate needle sprays (fine sage-olive & bronze-tinted needles)
		const sprays = 130;
		for ( let n = 0; n < sprays; n ++ ) {

			const t = n / sprays;
			const ang = rand() * Math.PI * 2;
			const dist = Math.pow( rand(), 0.56 ) * S * 0.37 * ( 0.4 + 0.6 * t );
			const sx = cx + Math.cos( ang ) * dist;
			const sy = cy + Math.sin( ang ) * dist;
			const sprayAng = ang + ( rand() - 0.5 ) * 1.1;
			const sprayLen = S * ( 0.075 + rand() * 0.075 );
			const f = 0.52 + 0.48 * t + ( rand() - 0.5 ) * 0.18;
			const bronze = rand() < 0.22 ? 1.25 : 1.0;

			// Tiny feather leaflets along each spray
			const dx = Math.cos( sprayAng ), dy = Math.sin( sprayAng );
			const pairs = 10;
			for ( let p = 0; p < pairs; p ++ ) {

				const u = p / ( pairs - 1 );
				const bx = sx + dx * sprayLen * u;
				const by = sy + dy * sprayLen * u;
				const nLen = sprayLen * 0.26 * Math.sin( Math.PI * ( 0.15 + 0.85 * u ) );
				const gVal = ( 94 + rand() * 44 ) * f;
				const rVal = gVal * ( 0.66 + 0.22 * ( bronze - 1 ) );
				const bVal = gVal * 0.26;
				const col0 = `rgb(${ ( rVal * 0.72 ) | 0 },${ ( gVal * 0.78 ) | 0 },${ ( bVal * 0.7 ) | 0 })`;
				const col1 = `rgb(${ Math.min( 255, rVal * 1.22 ) | 0 },${ Math.min( 255, gVal * 1.18 ) | 0 },${ Math.min( 255, bVal * 1.1 ) | 0 })`;
				drawPinna( ctx, bx, by, nLen, S * 0.0038, sprayAng + 0.72, 0.08, col0, col1 );
				drawPinna( ctx, bx, by, nLen, S * 0.0038, sprayAng - 0.72, - 0.08, col0, col1 );

			}

		}

	}, 512 );

}

// 5. Giant Tropical Banana / Heliconia / Bird-of-Paradise Paddle Leaf (base y=S / UV.y=1, tip y=0 / UV.y=0, Image 3!)
export function createBananaLeafTexture() {

	return makeCanvasTexture( 'floraBananaLeaf', ( ctx, S ) => {

		const rand = mulberry32( 73 );
		ctx.clearRect( 0, 0, S, S );

		// Draw broad glossy emerald paddle blade with natural wind-split tears
		const steps = 110;
		const tears = [];
		for ( let k = 0; k < 10; k ++ ) {

			tears.push( {
				side: k % 2 === 0 ? - 1 : 1,
				c: 0.16 + rand() * 0.68,
				depth: 0.28 + rand() * 0.54,
				gap: 0.012 + rand() * 0.018,
			} );

		}

		for ( const side of [ - 1, 1 ] ) {

			for ( let s = 0; s < steps; s ++ ) {

				const c = s / ( steps - 1 ); // 0 = base, 1 = tip
				const y = S * ( 0.90 - c * 0.87 );
				const stripH = S * ( 0.89 / steps ) + 1.8;

				// Broad oblong tropical leaf silhouette
				const rise = Math.pow( Math.min( 1, c / 0.18 ), 0.55 );
				const fall = Math.pow( Math.max( 0.03, 1 - Math.max( 0, c - 0.55 ) / 0.45 ), 0.68 );
				let w = S * 0.44 * rise * fall;

				// Check wind tear gaps
				let torn = false;
				for ( const tr of tears ) {

					if ( tr.side === side && Math.abs( c - tr.c ) < tr.gap ) {

						w *= ( 1 - tr.depth );
						torn = true;

					}

				}
				if ( w < 2 ) continue;

				const l = 0.86 + 0.16 * Math.sin( c * 42 + side ) + ( torn ? - 0.12 : 0 );
				const x0 = S * 0.5;
				const x1 = x0 + side * w;
				const grad = ctx.createLinearGradient( x0, y, x1, y - S * 0.025 );
				grad.addColorStop( 0, `rgb(${ ( 32 * l ) | 0 },${ ( 86 * l ) | 0 },${ ( 22 * l ) | 0 })` );
				grad.addColorStop( 0.55, `rgb(${ ( 56 * l ) | 0 },${ ( 124 * l ) | 0 },${ ( 30 * l ) | 0 })` );
				grad.addColorStop( 1, `rgb(${ ( 84 * l ) | 0 },${ ( 146 * l ) | 0 },${ ( 38 * l ) | 0 })` );
				ctx.fillStyle = grad;
				ctx.beginPath();
				ctx.moveTo( x0, y + stripH * 0.55 );
				ctx.lineTo( x1, y - S * 0.032 + stripH * 0.55 );
				ctx.lineTo( x1, y - S * 0.032 - stripH * 0.55 );
				ctx.lineTo( x0, y - stripH * 0.55 );
				ctx.closePath();
				ctx.fill();

				// Fine parallel transverse banana veins
				if ( s % 2 === 0 ) {

					ctx.strokeStyle = 'rgba(155,196,88,0.16)';
					ctx.lineWidth = Math.max( 0.8, S * 0.0018 );
					ctx.beginPath();
					ctx.moveTo( x0, y );
					ctx.lineTo( x1 * 0.96 + x0 * 0.04, y - S * 0.03 );
					ctx.stroke();

				}

			}

		}

		// Thick glossy pale-lime central petiole & midrib
		const ribGrad = ctx.createLinearGradient( S * 0.5, S, S * 0.5, S * 0.03 );
		ribGrad.addColorStop( 0, '#466a20' );
		ribGrad.addColorStop( 0.5, '#729e34' );
		ribGrad.addColorStop( 1, '#92bd4a' );
		ctx.fillStyle = ribGrad;
		ctx.beginPath();
		ctx.moveTo( S * 0.5 - S * 0.022, S );
		ctx.lineTo( S * 0.5 + S * 0.022, S );
		ctx.lineTo( S * 0.5 + S * 0.004, S * 0.03 );
		ctx.lineTo( S * 0.5 - S * 0.004, S * 0.03 );
		ctx.closePath();
		ctx.fill();

	}, 512 );

}

// 6. Gossamer Draped Spanish Moss Curtain Texture (top attached y=0 / UV.y=0, hanging tattered ends y=S / UV.y=1)
export function createSpanishMossTexture() {

	return makeCanvasTexture( 'floraSpanishMoss', ( ctx, S ) => {

		const rand = mulberry32( 512 );
		ctx.clearRect( 0, 0, S, S );
		ctx.lineCap = 'round';

		const strands = 34;
		for ( let i = 0; i < strands; i ++ ) {

			const u = ( i + 0.3 + rand() * 0.4 ) / strands;
			const x0 = S * ( 0.08 + u * 0.84 );
			const len = S * ( 0.42 + 0.54 * Math.sin( Math.PI * u ) * ( 0.65 + rand() * 0.45 ) );
			const segs = 16;
			let px = x0, py = S * 0.02;
			const l = 0.72 + rand() * 0.36;

			for ( let s = 0; s < segs; s ++ ) {

				const t = ( s + 1 ) / segs;
				const nx = px + ( rand() - 0.5 ) * S * 0.028;
				const ny = S * 0.02 + len * t;
				const thick = S * ( 0.011 * ( 1 - t * 0.68 ) ) * ( 0.7 + rand() * 0.6 );

				// Pale silvery-sage-olive hanging festoon
				ctx.strokeStyle = `rgba(${ ( 124 * l ) | 0 },${ ( 134 * l ) | 0 },${ ( 100 * l ) | 0 },${ ( 0.92 - t * 0.25 ).toFixed( 2 ) })`;
				ctx.lineWidth = thick;
				ctx.beginPath();
				ctx.moveTo( px, py );
				ctx.lineTo( nx, ny );
				ctx.stroke();

				// Curly wispy moss scales sticking off the filament
				for ( let w = 0; w < 2; w ++ ) {

					const side = w === 0 ? - 1 : 1;
					const wl = S * ( 0.015 + rand() * 0.022 ) * ( 1 - t * 0.5 );
					ctx.strokeStyle = `rgba(${ ( 142 * l ) | 0 },${ ( 150 * l ) | 0 },${ ( 112 * l ) | 0 },0.78)`;
					ctx.lineWidth = Math.max( 1.2, S * 0.0042 );
					ctx.beginPath();
					ctx.moveTo( nx, ny );
					ctx.quadraticCurveTo( nx + side * wl * 0.7, ny + wl * 0.4, nx + side * wl, ny + wl * 0.9 );
					ctx.stroke();

				}
				px = nx;
				py = ny;

			}

		}

	}, 256 );

}

// ---------------------------------------------------------------------------
// Bank Lean — trees along rivers, lakes, and bayous lean gracefully out over open water
// ---------------------------------------------------------------------------
const _bankFields = new WeakMap();

function bankField( world ) {

	let d = _bankFields.get( world );
	if ( d ) return d;
	const { N, cell, wet, h, inl } = world;
	d = new Float32Array( N * N ).fill( 1e9 );
	for ( let k = 0; k < N * N; k ++ ) {

		if ( wet[ k ] === 1 && h[ k ] < - 0.12 && inl[ k ] > 0.5 ) d[ k ] = 0;

	}
	const a = cell;
	const b = cell * Math.SQRT2;
	for ( let z = 1; z < N - 1; z ++ ) {

		for ( let x = 1; x < N - 1; x ++ ) {

			const k = z * N + x;
			d[ k ] = Math.min( d[ k ], d[ k - 1 ] + a, d[ k - N ] + a, d[ k - N - 1 ] + b, d[ k - N + 1 ] + b );

		}

	}
	for ( let z = N - 2; z > 0; z -- ) {

		for ( let x = N - 2; x > 0; x -- ) {

			const k = z * N + x;
			d[ k ] = Math.min( d[ k ], d[ k + 1 ] + a, d[ k + N ] + a, d[ k + N + 1 ] + b, d[ k + N - 1 ] + b );

		}

	}
	_bankFields.set( world, d );
	return d;

}

function sampleBankDist( world, d, x, z ) {

	const N = world.N;
	const fx = ( x + world.half ) / world.cell - 0.5;
	const fz = ( z + world.half ) / world.cell - 0.5;
	const x0 = Math.max( 0, Math.min( N - 2, Math.floor( fx ) ) );
	const z0 = Math.max( 0, Math.min( N - 2, Math.floor( fz ) ) );
	const u = Math.max( 0, Math.min( 1, fx - x0 ) );
	const v = Math.max( 0, Math.min( 1, fz - z0 ) );
	const k = z0 * N + x0;
	const p = Math.min( d[ k ], 400 ) + ( Math.min( d[ k + 1 ], 400 ) - Math.min( d[ k ], 400 ) ) * u;
	const q = Math.min( d[ k + N ], 400 ) + ( Math.min( d[ k + N + 1 ], 400 ) - Math.min( d[ k + N ], 400 ) ) * u;
	return p + ( q - p ) * v;

}

const LEAN_GAIN = {
	palm: 1.22,
	treefern: 0.92,
	broadleaf: 0.96,
	mangrove: 0.72,
	cypress: 0.42,
	banana: 0.80,
	calamites: 0.75,
};
const LEAN_REACH = 19;

export function leanTree( world, kind, x, z, quat ) {

	const gain = LEAN_GAIN[ kind ];
	if ( ! gain || ! world || ! world.wet || ! world.inl ) return;
	const d = bankField( world );
	const here = sampleBankDist( world, d, x, z );
	if ( here > LEAN_REACH ) return;
	const e = world.cell * 0.6;
	let gx = sampleBankDist( world, d, x + e, z ) - sampleBankDist( world, d, x - e, z );
	let gz = sampleBankDist( world, d, x, z + e ) - sampleBankDist( world, d, x, z - e );
	const g = Math.hypot( gx, gz );
	if ( g < 1e-3 ) return;
	gx = - gx / g;
	gz = - gz / g;
	const s = Math.sin( x * 12.9898 + z * 78.233 ) * 43758.5453;
	const r = s - Math.floor( s );
	const near = 1 - Math.min( 1, Math.max( 0, ( here - 1.5 ) / ( LEAN_REACH - 1.5 ) ) );
	const angle = Math.min( 0.68, gain * near * near * ( 3 - 2 * near ) * ( 0.16 + 0.56 * r ) ) * ( r < 0.12 ? 0.15 : 1 );
	if ( angle < 0.02 ) return;
	const sn = Math.sin( angle / 2 );
	const x1 = gz * sn;
	const z1 = - gx * sn;
	const w1 = Math.cos( angle / 2 );
	const x2 = quat.x, y2 = quat.y, z2 = quat.z, w2 = quat.w;
	quat.set(
		w1 * x2 + x1 * w2 - z1 * y2,
		w1 * y2 - x1 * z2 + z1 * x2,
		w1 * z2 + x1 * y2 + z1 * w2,
		w1 * w2 - x1 * x2 - z1 * z2
	);

}
