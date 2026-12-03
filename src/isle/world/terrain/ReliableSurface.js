import { srgb } from './TerrainShading.js';

// Compact, branch-free, mobile-safe WebGPU terrain shader with rich tropical
// biome fidelity: radiant coral beaches, lush emerald coastal rainforest floors,
// moody dark-peat & sphagnum-moss dread swamp hummocks, and dramatic volcanic
// rock strata draped with tropical shelf moss.
export const GROUND_LIGHTING = /* wgsl */`
fn materialSunModulation( P: vec3f, N: vec3f ) -> vec3f {
  return vec3f( terrainSunShadowAt( P ) );
}
`;

export const GROUND_SURFACE = /* wgsl */`
  let xz = in.P.xz;
  let h = in.P.y;
  let nr = terrainNormalRock( xz );
  let sp = terrainSplat( xz );
  let inland = terrainInland( xz );
  let n = normalize( vec3f( nr.x, sqrt( max( 0.0025, 1.0 - dot( nr.xy, nr.xy ) ) ), nr.y ) );
  let slope = 1.0 - n.y;

  // All 4 tileable detail samples remain in uniform control flow (fast & mobile-safe).
  let broad = textureSample( terrainDetailTex, smpLinearRepeat, xz / 176.0 ).w;
  let pattern = textureSample( terrainDetailTex, smpLinearRepeat, xz / 38.0 + 0.37 ).y;
  let grain = textureSample( terrainDetailTex, smpAniso4Repeat, xz / 2.6 ).z;
  let fleck = textureSample( terrainDetailTex, smpAniso4Repeat, xz / 0.58 + 0.23 ).x;
  let variation = clamp( 0.78 + broad * 0.24 + pattern * 0.20 + ( grain - 0.5 ) * 0.11, 0.70, 1.16 );

  // ---- 1. Radiant pale coral sand (strictly coastal, NEVER bleeding into swamps or inland lakes)
  let sandDry = mix( ${ srgb( 0.85, 0.79, 0.65 ) }, ${ srgb( 0.96, 0.92, 0.81 ) }, clamp( broad * 0.75 + smoothstep( 1.2, 4.0, h ) * 0.25, 0.0, 1.0 ) );
  let sandRipple = 1.0 + ( grain - 0.5 ) * 0.10 + ( fleck - 0.5 ) * 0.06;
  let sand = sandDry * sandRipple;

  // ---- 2. Rich tropical meadow & deep emerald coastal/upland rainforest floor
  let meadowLush = mix( ${ srgb( 0.12, 0.22, 0.052 ) }, ${ srgb( 0.25, 0.35, 0.105 ) }, pattern );
  let meadowWarm = mix( meadowLush, ${ srgb( 0.39, 0.40, 0.155 ) }, smoothstep( 0.52, 0.84, broad * 0.65 + pattern * 0.35 ) * 0.55 );
  let jungleFloor = mix( ${ srgb( 0.075, 0.145, 0.042 ) }, ${ srgb( 0.175, 0.255, 0.078 ) }, broad );
  let litter = mix( jungleFloor, ${ srgb( 0.19, 0.145, 0.085 ) }, smoothstep( 0.56, 0.82, pattern ) * 0.48 );
  let forestBand = clamp( smoothstep( 7.0, 48.0, h + ( broad - 0.5 ) * 22.0 ) + slope * 1.15 + sp.z * 0.42, 0.0, 1.0 );
  var earth = mix( meadowWarm, litter, forestBand );
  earth = mix( earth, ${ srgb( 0.26, 0.20, 0.13 ) }, sp.y * 0.72 );

  // ---- 3. Sculpted volcanic/karst cliffs with horizontal strata, rain stains & lush tropical shelf moss
  let strata = sin( h * 0.52 + broad * 5.2 + pattern * 2.1 ) * 0.5 + 0.5;
  var rock = mix( ${ srgb( 0.18, 0.175, 0.165 ) }, ${ srgb( 0.44, 0.415, 0.375 ) }, broad * 0.58 + pattern * 0.24 + strata * 0.18 );
  rock = mix( rock, ${ srgb( 0.46, 0.39, 0.31 ) }, smoothstep( 0.58, 0.82, strata ) * 0.22 );
  // Dark coastal splash zone on wave-beaten lower sea cliffs
  let splashBand = smoothstep( 2.6, 0.4, h + pattern * 0.8 ) * ( 1.0 - inland.w );
  rock = mix( rock, ${ srgb( 0.09, 0.095, 0.085 ) }, splashBand * 0.52 );
  // Vibrant emerald shelf moss & clinging tropical ferns crowning ledges & humid cliff faces
  let ledgeMoss = smoothstep( 0.28, 0.72, n.y + ( broad - 0.42 ) * 0.35 ) * smoothstep( 2.4, 9.5, h ) * smoothstep( 0.26, 0.68, pattern * 0.65 + broad * 0.35 );
  let cliffMossCol = mix( ${ srgb( 0.10, 0.21, 0.052 ) }, ${ srgb( 0.22, 0.33, 0.092 ) }, grain );
  rock = mix( rock, cliffMossCol, ledgeMoss * 0.82 );

  // Suppress beach sand completely near swamps & inland waterways (zero beige ring artifact!)
  let inlandSuppress = clamp( inland.w * 2.8 + inland.z * 3.5, 0.0, 1.0 );
  let beach = clamp( sp.x * ( 1.0 - smoothstep( 2.6, 8.8, h ) ) * ( 1.0 - inlandSuppress ), 0.0, 1.0 );
  let bare = clamp( nr.z * 0.88 + smoothstep( 0.21, 0.52, slope ) * 0.68, 0.0, 1.0 ) * ( 1.0 - clamp( inland.z * 1.4, 0.0, 0.85 ) );

  var color = mix( earth, sand, beach );
  color = mix( color, rock, bare );

  // ---- 4. Glossy wet swash band along ocean beaches
  let wet = ( 1.0 - smoothstep( 0.08, 1.38, h ) ) * beach;
  color = mix( color, sand * vec3f( 0.54, 0.58, 0.58 ), wet * 0.74 );

  // ---- 5. Moody dark peat, humus & velvety sphagnum moss around swamp hummocks, rivers & lakes
  let swampWeight = clamp( inland.z * 1.5, 0.0, 1.0 );
  let bankBand = clamp( inland.w * 1.35, 0.0, 1.0 ) * ( 1.0 - smoothstep( -0.05, 2.4, h ) ) * ( 1.0 - beach );
  let dampCap = clamp( inland.w * 1.6, 0.0, 1.0 ) * ( 1.0 - smoothstep( -0.05, 0.62 + swampWeight * 0.35, h ) ) * ( 1.0 - beach );
  let riverBankCol = mix( ${ srgb( 0.13, 0.11, 0.075 ) }, ${ srgb( 0.24, 0.20, 0.13 ) }, pattern );
  let swampPeatCol = mix( ${ srgb( 0.065, 0.062, 0.042 ) }, ${ srgb( 0.13, 0.11, 0.068 ) }, pattern );
  var bankCol = mix( riverBankCol, swampPeatCol, swampWeight );
  // Velvety emerald-olive sphagnum moss cushions carpeting swamp hummocks & creek banks
  let hummockMoss = smoothstep( 0.05, 0.42, h ) * ( 1.0 - smoothstep( 1.2, 2.8, h ) ) * smoothstep( 0.28, 0.72, pattern * 0.55 + broad * 0.45 );
  let mossTone = mix( ${ srgb( 0.085, 0.165, 0.045 ) }, ${ srgb( 0.195, 0.275, 0.082 ) }, grain );
  bankCol = mix( bankCol, mossTone, hummockMoss * ( 0.48 + 0.42 * swampWeight ) );
  // Wet capillary waterline darkening binds swamp hummocks seamlessly to dark blackwater
  bankCol *= mix( 1.0, 0.56, dampCap );
  color = mix( color, bankCol, clamp( bankBand * ( 0.85 + 0.15 * swampWeight ), 0.0, 1.0 ) );

  // ---- 6. Ocean seabed & freshwater beds (lakes, rocky creeks, blackwater swamp peat)
  var seabed = mix( ${ srgb( 0.88, 0.84, 0.70 ) }, ${ srgb( 0.56, 0.62, 0.54 ) }, smoothstep( 1.0, 28.0, -h ) );
  seabed = mix( seabed, ${ srgb( 0.12, 0.22, 0.11 ) }, sp.z * 0.78 );
  seabed = mix( seabed, ${ srgb( 0.38, 0.35, 0.30 ) }, sp.w * 0.58 );
  let lakeBed = mix( ${ srgb( 0.60, 0.58, 0.44 ) }, ${ srgb( 0.18, 0.25, 0.19 ) }, smoothstep( 1.8, 11.0, -h ) * 0.72 + pattern * 0.28 );
  let riverBed = mix( ${ srgb( 0.36, 0.33, 0.25 ) }, ${ srgb( 0.19, 0.22, 0.16 ) }, pattern );
  let peat = mix( ${ srgb( 0.055, 0.068, 0.038 ) }, ${ srgb( 0.135, 0.125, 0.065 ) }, broad * 0.6 + pattern * 0.4 );
  let freshTotal = max( inland.x + inland.y + inland.z, 0.001 );
  let freshBed = ( lakeBed * inland.x + riverBed * inland.y + peat * inland.z ) / freshTotal;
  seabed = mix( seabed, freshBed, inland.w );
  color = mix( color, seabed, 1.0 - smoothstep( -0.32, 0.16, h ) );

  s.albedo = color * variation;

  // Crisp surface micro-relief: sandy grain on beaches, mossy loam on land, rugged crags on cliffs
  let distFade = 1.0 - smoothstep( 28.0, 125.0, length( in.P - frame.cameraPos ) );
  let reliefAmp = mix( 0.14, 0.26, bare ) * distFade;
  s.normal = normalize( n + vec3f( ( grain - 0.5 ) * reliefAmp, 0.0, ( fleck - 0.5 ) * reliefAmp ) );
  s.roughness = clamp( mix( mix( 0.90, 0.78, bare ), 0.28, max( wet, dampCap * 0.85 ) ) + ledgeMoss * bare * 0.12, 0.22, 0.95 );
  s.ao = clamp( nr.w * ( 0.86 + pattern * 0.18 ) * ( 1.0 - bare * ( 1.0 - strata ) * 0.16 ), 0.42, 1.0 );
`;

// Runs in materialOutput AFTER shadeSurface, discarding the CDLOD sand floor wherever
// isle20's procedural seakelp terrain is the seabed (no z-fight under the kelp).
export const GROUND_OUTPUT = /* wgsl */`
  if ( in.P.y < -2.35 ) {
    let inl = terrainInland( in.P.xz );
    if ( inl.w < 0.02 ) {
      let vxz = in.P.xz + mat.worldOffset;
      let sc = vec2i( floor( vxz / 72.0 ) ) - mat.seakelpOrigin;
      if ( sc.x >= 0 && sc.x < 11 && sc.y >= 0 && sc.y < 11 ) {
        let idx = u32( sc.y * 11 + sc.x );
        let wIdx = idx >> 5u;
        let bIdx = idx & 31u;
        var word = mat.seakelpBits.x;
        if ( wIdx == 1u ) { word = mat.seakelpBits.y; }
        else if ( wIdx == 2u ) { word = mat.seakelpBits.z; }
        else if ( wIdx == 3u ) { word = mat.seakelpBits.w; }
        if ( ( ( word >> bIdx ) & 1u ) != 0u ) {
          discard;
        }
      }
    }
  }
`;
