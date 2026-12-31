import * as THREE from 'three';
import {HALF, HIGH, HEX, HEX_GLSL, PITCH, ENDS, ARCH} from './plan.js';

const KEY = 0.36, BACK = 0.5, REST = 2.4;
const f = n => Number(n).toFixed(4);

const WG = P => `
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
uniform mat4 wgCar;
uniform vec3 wgBay, wgVolAt, wgVolBy;
uniform float wgCell, wgPale, uRows, uZ0;
uniform vec3 uNeon[ 5 ], uHexA, uHexB;
uniform sampler3D wgVol;
${HEX_GLSL}
vec4 wgO = vec4( - 1.0 );
float wgBare = 0.0, wgChrome = 0.0, wgLayer = 0.0;
vec3 wgWorld() { return cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz; }
vec3 wgNeon( float r ) {
  float x = clamp( uRows > 1.0 ? r / ( uRows - 1.0 ) : 0.0, 0.0, 0.9999 ) * 4.0; int i = int( floor( x ) );
  return mix( uNeon[ i ], uNeon[ i + 1 ], x - float( i ) );
}
float wgRow( float z ) { return clamp( floor( ( uZ0 - ${f(ENDS)} - z ) / ${f(PITCH)} ), 0.0, uRows - 1.0 ); }

vec4 wgOpen( vec3 wp, vec3 n ) {
  if ( wgO.x < 0.0 ) wgO = textureLod( wgVol, ( ( wgCar * vec4( wp + n * wgCell * 1.2, 1.0 ) ).xyz - wgVolAt ) * wgVolBy, 0.0 );
  return wgO;
}

float wgWay( vec4 o, vec3 d ) {
  vec3 k = d * d;
  return k.y * ( d.y > 0.0 ? o.x : 0.3 * ( o.y + o.z + o.w ) / 3.0 ) + k.z * ( d.z < 0.0 ? o.y : o.z ) + k.x * o.w;
}

vec3 wgEdge( vec3 a, vec3 b ) {
  float x = dot( a, b ), y = abs( x ), v = ( 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y ) / ( 3.4175940 + ( 4.1616724 + y ) * y );
  return cross( a, b ) * ( x > 0.0 ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v );
}
float wgSheet( vec3 n, vec3 wp ) {
  float h = max( ${f(HEX.y)} - wp.y, 0.05 ), w = ${f(HEX.half)};
  vec3 a = normalize( vec3( - w - wp.x, h, ${f(P.z0)} - wp.z ) ), b = normalize( vec3( - w - wp.x, h, ${f(P.z1)} - wp.z ) );
  vec3 c = normalize( vec3( w - wp.x, h, ${f(P.z1)} - wp.z ) ), d = normalize( vec3( w - wp.x, h, ${f(P.z0)} - wp.z ) );
  vec3 v = wgEdge( a, b ) + wgEdge( b, c ) + wgEdge( c, d ) + wgEdge( d, a );
  float l = length( v );
  return max( ( l * l + dot( n, v ) ) / ( l + 1.0 ), 0.0 );
}
vec3 wgWhite( vec3 c, float k ) { return mix( c, vec3( max( c.r, max( c.g, c.b ) ) * 0.94 ), k ); }
vec3 wgLight( vec3 env, vec3 n ) {
  vec3 wp = wgWorld(), cn = mat3( wgCar ) * n;
  vec4 o = wgOpen( wp, n );
  vec3 lamp = wgWhite( mix( uHexA, uHexB, smoothstep( -9.0, 9.0, wp.x ) ), wgPale );
  vec3 sum = lamp * ${f(KEY)} * wgSheet( n, wp ) * wgWay( o, normalize( cn + vec3( 0.0, 1.0, 0.0 ) ) );
  vec3 to = vec3( wgBay.y * ${f(HALF)}, 1.9, wgBay.x ) - wp; float d = length( to ); to /= d;
  sum += wgWhite( wgNeon( wgBay.z ), 0.55 ) * ${f(BACK)} * max( dot( n, to ) * 0.8 + 0.2, 0.0 ) / ( 1.0 + d * d * 0.25 ) * wgWay( o, mat3( wgCar ) * to );
  sum += wgWhite( env, 0.7 ) * ${f(REST)} * ( 0.15 + 0.85 * dot( o, vec4( 0.25 ) ) ) * mix( 0.35, 1.0, smoothstep( -1.0, 0.4, n.y ) );
  return sum;
}
vec3 wgTube( vec3 c, float e, float w, float soft ) {
  return c * ( ( 1.0 - smoothstep( max( 0.0, w - soft * 0.5 ), w + soft, e ) ) * clamp( ( w * 2.0 + 0.004 ) / ( w * 2.0 + soft * 0.55 ), 0.0, 1.0 ) );
}

vec4 wgSee( vec3 rd, vec3 n, float rough ) {
  vec3 wp = wgWorld();

  float satin = wgLayer < 0.5 ? wgBare : 0.0, chrome = wgLayer < 0.5 ? wgChrome : 0.0; wgLayer += 1.0;
  rough = mix( rough, max( rough, 0.15 ), satin );
  vec3 d = mix( rd, vec3( 1e-4 ), lessThan( abs( rd ), vec3( 1e-4 ) ) );
  float down = step( d.y, 0.0 ), dy = max( abs( d.y ), 1e-3 ), y0 = mix( wp.y, - wp.y, down );
  float tx = ( ( d.x > 0.0 ? ${f(HALF)} : ${f(-HALF)} ) - wp.x ) / d.x, tz = ( ( d.z > 0.0 ? ${f(P.z0)} : ${f(P.z1)} ) - wp.z ) / d.z;
  float t = max( min( min( tx, tz ), ( ${f(HIGH)} - y0 ) / dy ), 0.0 ), y = y0 + dy * t;

  float foot = 0.25 + t * 0.06, via = 1.0 - smoothstep( - foot, foot, wp.y + d.y * t ), give = mix( 1.0, 0.055 + 0.945 * pow( 1.0 - min( dy, 1.0 ), 5.0 ), via );
  vec3 to = vec3( wp.x + d.x * t, clamp( abs( y ), 0.01, ${f(HIGH - 0.02)} ), wp.z + d.z * t ) - vec3( ${f(P.probe.x)}, ${f(P.probe.y)}, ${f(P.probe.z)} );
  vec4 c = textureCubeUV( envMap, envMapRotation * normalize( to ), max( rough, 0.2 ) );
  c.rgb = c.rgb * give + mix( uHexA, uHexB, smoothstep( -5.0, 5.0, wp.x ) ) * 0.0022 * via;

  float h = ( ${f(HEX.y)} - y0 ) / dy;
  vec2 hp = wp.xz + d.xz * h, wq = vec2( wp.z + d.z * tx, y0 + dy * tx );
  float hpx = min( length( fwidth( hp ) ), 1.2 ), wpx = min( length( fwidth( wq ) ), 0.8 );
  float sharp = 1.0 - smoothstep( 0.14, 0.34, rough );
  wq.y = abs( wq.y );
  float worn = via * 0.3;
  if ( sharp > 0.0 ) {
    if ( dy > 0.03 ) {

      vec2 b = abs( hp ) - vec2( ${f(HEX.half)}, ${f(P.z0 - HEX.end)} );
      float out1 = max( b.x, b.y ), rail = abs( length( max( b, 0.0 ) ) + min( out1, 0.0 ) ), e = wgHex( hp, ${f(HEX.r)} ), soft = hpx * 0.75 + rough * rough * h * 1.1 + 0.004;
      vec3 tube = mix( uHexA, uHexB, smoothstep( -5.0, 5.0, hp.x ) ), even = tube * ${f(HEX.line * 2 * 1.1547 / HEX.r)};
      vec3 roof = vec3( 0.02, 0.018, 0.028 ) + mix( tube * 0.014 * exp( - e * 9.0 ) + wgTube( tube, e, ${f(HEX.line)}, soft ), even, smoothstep( 0.03, 0.14, hpx ) );
      roof = roof * ( 1.0 - smoothstep( -0.03, 0.03, out1 ) ) + wgTube( tube * 0.5, rail, 0.012, soft ) + tube * 0.005 / ( 1.0 + rail * 14.0 );
      roof = mix( roof, even * give * ( 1.0 - smoothstep( -1.4, 0.8, out1 ) ), down );
      c.rgb = mix( c.rgb, roof, sharp * step( h, min( tx, tz ) ) );
    }
    if ( t == tx && wq.y < ${f(HEX.y)} ) {

      float r = wgRow( wq.x ); vec2 p = vec2( wq.x - ( uZ0 - ${f(ENDS)} - ${f(PITCH)} * ( r + 0.5 ) ), wq.y );
      float e = abs( p.y > ${f(ARCH.s)} ? length( p - vec2( 0.0, ${f(ARCH.s)} ) ) - ${f(ARCH.a)} : abs( p.x ) - ${f(ARCH.a)} );
      vec3 own = wgNeon( r ), flow = wgNeon( clamp( ( uZ0 - ${f(ENDS)} - wq.x ) / ${f(PITCH)} - 0.5, 0.0, uRows - 1.0 ) );
      vec3 wall = own * 0.075 * 0.115 / ( e + 0.045 ) * exp( - e * 0.28 ) + flow * 0.004 / ( wq.y + 0.1 );

      wall += wgWhite( flow, 0.6 ) * 0.08 * ( 1.0 - satin ) * smoothstep( 0.2, 1.3, wq.y ) * smoothstep( 3.8, 2.2, wq.y );
      float soft = wpx * 0.75 + rough * rough * t * 1.1 + 0.004 + worn;

      wall += mix( wgTube( own + dot( own, vec3( 0.33 ) ) * 0.55, e, 0.030, soft ), own * 0.04, smoothstep( 0.05, 0.16, wpx ) ) + wgTube( flow * 0.75, abs( wq.y - 0.055 ), 0.012, soft );
      c.rgb = mix( c.rgb, wall * give, sharp );
    }
  }
  if ( down > 0.5 ) c.rgb *= mix( 0.25, 1.0, smoothstep( 0.05, 1.3, wp.y / dy ) );
  if ( satin > 0.0 ) c.rgb = mix( c.rgb, textureCubeUV( envMap, envMapRotation * rd, 0.55 ).rgb, satin * 0.4 ) * ( 1.0 - 0.45 * chrome );
  float open = mix( 0.05, 1.0, smoothstep( 0.05, 0.75, wgWay( wgOpen( wp, n ), mat3( wgCar ) * rd ) ) );
  c.rgb *= open;

  float wide = smoothstep( 0.16, 0.62, rough );
  if ( wide > 0.0 ) c.rgb = mix( c.rgb, wgLight( textureCubeUV( envMap, envMapRotation * rd, 1.0 ).rgb, rd ) * ( 0.3 + 0.7 * open ), wide );
  return c;
}
#endif
`;
const SEEN = 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );';
const SOFT = 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );';

const CORNER = livery => `
attribute vec4 wgC, wgF, wgS;${livery ? '\nattribute vec2 wgL; varying vec2 vWgL;' : ''}
varying vec4 vWgC, vWgF, vWgS, vWgK; varying vec3 vWgP, vWgN;
uniform float wgSize;
`;
const CORNER_SET = livery => `#include <begin_vertex>
vWgC = vec4( wgC.rgb * wgC.rgb, wgC.a ); vWgF = wgF; vWgS = vec4( wgS.rgb * wgS.rgb, wgS.a );
{ float k = floor( wgF.a * 255.0 + 0.5 ), l = floor( k / 64.0 ), d = floor( ( k - l * 64.0 ) / 32.0 ), fl = floor( ( k - l * 64.0 - d * 32.0 ) / 8.0 ); vWgK = vec4( ( k - l * 64.0 - d * 32.0 - fl * 8.0 ) * 0.5, fl, d, l ); }
vWgP = position * wgSize; vWgN = normal;${livery ? ' vWgL = wgL;' : ''}`;
const PIXEL = livery => `
varying vec4 vWgC, vWgF, vWgS, vWgK; varying vec3 vWgP, vWgN;
uniform float wgOn;${livery ? '\nvarying vec2 vWgL; uniform sampler2D wgDec; uniform vec4 wgDecXf;' : ''}
`;
const WEAVE = `
float wgCarb = -1.0;
vec3 wgDx = dFdx( vWgP ), wgDy = dFdy( vWgP );
if ( vWgK.x > 0.75 ) {
  vec3 A = abs( vWgN );
  int ax = A.x > A.y && A.x > A.z ? 0 : A.y > A.z ? 1 : 2;
  float T = floor( vWgK.x + 0.01 ), big = fract( vWgK.x ) > 0.25 ? ( T > 1.5 && T < 2.5 ? 56.0 : 70.0 ) : 140.0;
  vec2 Q = ( ax == 0 ? vWgP.zy : ax == 1 ? vWgP.xz : vWgP.xy ) * big;
  float w = max( length( ax == 0 ? wgDx.zy : ax == 1 ? wgDx.xz : wgDx.xy ), length( ax == 0 ? wgDy.zy : ax == 1 ? wgDy.xz : wgDy.xy ) ) * big, see = 1.0 - smoothstep( 0.1, 0.28, w ), v;
  if ( T > 2.5 ) {
    vec2 G = Q * 0.3, I = floor( G ), F = fract( G ), id = vec2( 0.0 );
    float best = 9.0, next = 9.0;
    for ( int j = -1; j <= 1; j ++ ) for ( int k = -1; k <= 1; k ++ ) {
      vec2 o = vec2( float( k ), float( j ) ), c = I + o, p = fract( sin( vec2( dot( c, vec2( 127.1, 311.7 ) ), dot( c, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 );
      float a = fract( sin( dot( c, vec2( 74.7, 173.3 ) ) ) * 43758.5453 ) * 3.14159;
      vec2 dv = o + p - F, r = vec2( cos( a ) * dv.x + sin( a ) * dv.y, cos( a ) * dv.y - sin( a ) * dv.x );
      float ds = length( r * vec2( 0.5, 3.2 ) );
      if ( ds < best ) { next = best; best = ds; id = c; } else if ( ds < next ) next = ds;
    }
    float h = fract( sin( dot( id, vec2( 74.7, 173.3 ) ) ) * 43758.5453 ) * 3.14159, h2 = fract( sin( dot( id, vec2( 41.3, 289.1 ) ) ) * 43758.5453 );
    v = ( 0.02 + 0.97 * ( smoothstep( 0.84, 0.97, h2 ) + 0.06 * h2 ) ) * ( 0.8 + 0.2 * sin( dot( G, vec2( cos( h ), sin( h ) ) ) * 55.0 ) ) * ( 0.35 + 0.65 * smoothstep( 0.0, 0.07, next - best ) );
    see = 1.0 - smoothstep( 0.35, 0.9, w * 0.3 );
  } else {
    vec2 I = floor( Q ), F = fract( Q );
    float m = T > 1.5 ? mod( I.x + I.y, 2.0 ) : step( 2.0, mod( I.x + I.y, 4.0 ) ), tow = sin( ( m > 0.5 ? F.x : F.y ) * 3.14159 );
    v = m > 0.5 ? 0.35 + 0.65 * tow : 0.05 + 0.25 * tow;
  }
  wgCarb = mix( T > 2.5 ? 0.12 : 0.4, v, see );
  diffuseColor.rgb = mix( vec3( 0.004 ), vec3( T > 2.5 ? 0.2 : 0.055 ), wgCarb );
}
`;
const FLAKES = `
if ( vWgK.y > 0.5 ) {
  float cell = 0.0011 * vWgK.y, see = smoothstep( 0.4, 1.6, cell / max( max( length( wgDx ), length( wgDy ) ), 1e-6 ) );
  vec3 q = floor( vWgP / cell );
  normal = normalize( normal + ( fract( sin( vec3( dot( q, vec3( 127.1, 311.7, 74.7 ) ), dot( q, vec3( 269.5, 183.3, 246.1 ) ), dot( q, vec3( 113.5, 271.9, 124.6 ) ) ) ) * 43758.5453 ) - 0.5 ) * ( 0.16 + 0.07 * vWgK.y ) * see );
}
`;
const COAT = `
{
  float coat = vWgF.y;
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  wgBare = metalnessFactor; wgChrome = metalnessFactor * ( 1.0 - coat ) * step( 0.012, vWgF.z );
  #endif
  #ifdef USE_CLEARCOAT
  material.clearcoat = coat; material.clearcoatRoughness = min( max( vWgF.z, 0.0525 ) + geometryRoughness, 1.0 );
  #endif
  float dull = mix( 1.0 - 0.75 * smoothstep( 0.45, 0.85, roughnessFactor ), 0.3, coat );

  material.diffuseColor *= 1.0 - 0.4 * smoothstep( 0.74, 0.86, roughnessFactor ) * smoothstep( 0.09, 0.04, max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ) ) * ( 1.0 - coat );
  material.specularColor = mix( vec3( 0.04 * dull ), diffuseColor.rgb, metalnessFactor ); material.specularF90 = mix( dull, 1.0, metalnessFactor );
  if ( vWgS.a > 0.002 ) {
    float edge = pow( 1.0 - clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 ), 2.3 ), pearl = clamp( ( vWgS.a * 255.0 - 1.0 ) / 254.0 * 4.0 * 0.26 * edge, 0.0, 0.8 );
    material.specularColor = mix( material.specularColor, vWgS.rgb, clamp( metalnessFactor * 0.3 + pearl, 0.0, 1.0 ) );
    material.diffuseColor = mix( material.diffuseColor, vWgS.rgb * ( 1.0 - metalnessFactor * 0.5 ), pearl );
  }
}
`;
const NET = `
float wgWire = 0.0;
for ( int i = 0; i < 5; i ++ ) wgWire = max( wgWire, length( texture2D( normalMap, vNormalMapUv + ( i == 0 ? vec2( 0.0 ) : i == 1 ? vec2( 0.022, 0.0 ) : i == 2 ? vec2( - 0.022, 0.0 ) : i == 3 ? vec2( 0.0, 0.022 ) : vec2( 0.0, - 0.022 ) ) ).xy - 0.5 ) );
wgWire = mix( smoothstep( 0.03, 0.09, wgWire ), 0.4, smoothstep( 0.1, 0.4, length( fwidth( vNormalMapUv ) ) ) );
diffuseColor.rgb *= mix( 0.015, 1.25, wgWire );
`;
const HOLES = `
{
#ifdef USE_ALPHAMAP
  vec2 px = fwidth( vAlphaMapUv ) * vec2( textureSize( alphaMap, 0 ) );
#elif defined( USE_MAP )
  vec2 px = fwidth( vMapUv ) * vec2( textureSize( map, 0 ) );
#else
  vec2 px = vec2( 0.0 );
#endif
  float a = clamp( ( diffuseColor.a - alphaTest ) / max( fwidth( diffuseColor.a ), 1e-3 ) + 0.5, 0.0, 1.0 );
  diffuseColor.a = mix( a, diffuseColor.a, smoothstep( 1.5, 5.0, max( px.x, px.y ) ) );
  if ( diffuseColor.a < 0.02 ) discard;
}
`;
const LAMPS = `
if ( vWgK.w > 0.5 && wgOn > 0.0 ) {
  float toEye = clamp( dot( normalize( vNormal ), normalize( vViewPosition ) ), 0.0, 1.0 );
  totalEmissiveRadiance += ( vWgK.w < 1.5 ? vec3( 14.0, 13.2, 11.8 ) : vec3( 2.6, 0.12, 0.05 ) ) * wgOn * ( 0.015 + pow( toEye, 6.0 ) * 1.2 );
}
`;

const MIX = 'uniform float wgMix;\n';
const MIXED = `void main() {
{ float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( wgMix > 0.0 ? n >= wgMix : n < - wgMix ) discard; }`;
const HOLD = `gl_FragColor.rgb = gl_FragColor.rgb / ( 1.0 + max( gl_FragColor.rgb - 1.0, 0.0 ) * 0.42 );`;

export class Skins {
  constructor({P, env = null, light, anisotropy = 4}) {
    this.env = env; this.light = light; this.head = WG(P); this.anisotropy = Math.max(1, Math.min(8, anisotropy || 1));
    this.pool = new Map(); this.all = new Set();
  }
  pic(t, colour) {
    const key = [t.source.uuid, t.wrapS, t.wrapT, t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.rotation, t.channel, colour ? 'c' : 'n'].join();
    let p = this.pool.get(key);
    if (!p) {
      p = t.clone(); p.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; p.anisotropy = this.anisotropy;
      p.generateMipmaps = true; p.magFilter = THREE.LinearFilter; p.minFilter = THREE.LinearMipmapLinearFilter;
      this.pool.set(key, p);
    }
    return p;
  }
  keep(m) { if (this.env && m.isMeshStandardMaterial) m.envMap = this.env; this.all.add(m); return m; }
  room(sh, own) {
    Object.assign(sh.uniforms, this.light, own);
    const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
    sh.fragmentShader = MIX + sh.fragmentShader.replace('void main() {', MIXED).replace('#include <envmap_physical_pars_fragment>', () => this.head + chunk.replace(SEEN, 'vec4 envMapColor = wgSee( reflectVec, inverseTransformDirection( normal, viewMatrix ), roughness );')
      .replace(SOFT, SOFT + '\n envMapColor.rgb = wgLight( envMapColor.rgb, worldNormal );'));
  }
  solid(look, own, {coat = false, livery = null} = {}) {
    const m = coat ? new THREE.MeshPhysicalMaterial({clearcoat: 1}) : new THREE.MeshStandardMaterial();
    Object.assign(m, {roughness: 1, metalness: 1, alphaTest: look.cut, side: look.both ? THREE.DoubleSide : THREE.FrontSide});
    for (const [k, t] of Object.entries(look.pics)) m[k] = this.pic(t, k === 'map');
    if (look.normalScale) m.normalScale.copy(look.normalScale);
    if (look.net) m.normalScale.multiplyScalar(1.6);
    if (look.cut) m.alphaToCoverage = true;
    if (look.see) Object.assign(m, {transparent: true, opacity: look.see, depthWrite: false, polygonOffset: true, polygonOffsetFactor: look.over[0], polygonOffsetUnits: look.over[1]});
    const more = livery ? {wgDec: {value: this.pic(livery.tex, true)}, wgDecXf: {value: new THREE.Vector4(...livery.xf)}} : {};
    m.userData.pics = Object.values(more).map(u => u.value).filter(x => x.isTexture);
    m.onBeforeCompile = sh => {
      this.room(sh, own); Object.assign(sh.uniforms, more);
      sh.vertexShader = CORNER(livery) + sh.vertexShader.replace('#include <begin_vertex>', CORNER_SET(livery));
      sh.fragmentShader = PIXEL(livery) + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vWgC.rgb;\n' + (livery ? '{ vec4 d = texture2D( wgDec, vWgL * wgDecXf.xy + wgDecXf.zw ); diffuseColor.rgb = mix( diffuseColor.rgb, d.rgb, d.a * step( 0.5, vWgK.z ) ); }\n' : '') + WEAVE + (look.net ? NET : ''))
        .replace('#include <alphatest_fragment>', look.cut ? HOLES : '')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vWgF.x; if ( wgCarb >= 0.0 ) roughnessFactor = clamp( roughnessFactor + ( 0.4 - wgCarb ) * 0.14, 0.05, 1.0 );' + (look.net ? '\nroughnessFactor = mix( 1.0, 0.45, wgWire );' : ''))
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vWgC.a;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FLAKES)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + LAMPS)
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\nif ( ! ( vWgK.w > 0.5 && wgOn > 0.0 ) ) ' + HOLD)
        .replace('#include <lights_physical_fragment>', 'diffuseColor.rgb += mix( 0.007, 0.004, vWgF.y ) * ( 1.0 - metalnessFactor ) * ( 1.0 - diffuseColor.rgb );\n#include <lights_physical_fragment>\n' + COAT + (look.net ? 'material.specularColor *= wgWire; material.specularF90 *= wgWire; material.diffuseColor *= wgWire;\n' : ''));
    };
    m.customProgramCacheKey = () => 'wg-solid' + (livery ? 'l' : '') + (look.net ? 'n' : '') + (look.cut ? 'c' : '');
    return this.keep(m);
  }
  glass(own) {
    const m = new THREE.MeshStandardMaterial({color: 0x000000, roughness: 0.03, metalness: 0, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor});
    m.onBeforeCompile = sh => {
      this.room(sh, own);
      sh.vertexShader = 'attribute vec4 wgF; varying vec4 vWgG;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWgG = vec4( wgF.xyz, floor( wgF.a * 255.0 / 64.0 + 0.01 ) );');
      sh.fragmentShader = 'varying vec4 vWgG; uniform float wgOn;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        float wgFace = clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 );
        vec3 wgShine = ( reflectedLight.directSpecular + reflectedLight.indirectSpecular ) * mix( 1.0, 0.8, vWgG.y );
        if ( vWgG.w > 0.5 ) wgShine += ( vWgG.w < 1.5 ? vec3( 0.09, 0.085, 0.076 ) : vec3( 0.05, 0.002, 0.001 ) ) * wgOn;
        gl_FragColor = vec4( wgShine, vWgG.x * mix( 1.0, wgFace, vWgG.y ) );
        ${HOLD}`);
    };
    m.customProgramCacheKey = () => 'wg-glass';
    return this.keep(m);
  }
  hue(rgb, own) {
    const m = new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, toneMapped: false, fog: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor});
    m.color.setRGB(...rgb, THREE.LinearSRGBColorSpace);
    m.onBeforeCompile = sh => { sh.uniforms.wgMix = own.wgMix; sh.fragmentShader = MIX + sh.fragmentShader.replace('void main() {', MIXED); };
    m.customProgramCacheKey = () => 'wg-hue';
    return this.keep(m);
  }
  print(m, own) {
    const was = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => { was.call(m, sh, r); this.room(sh, own); };
    m.customProgramCacheKey = () => key.call(m) + '|wg';
    m.userData.pics = [m.userData.mmPr.mmPrTex.value];
    return this.keep(m);
  }
  setEnv(env) { this.env = env; for (const m of this.all) if (m.isMeshStandardMaterial) m.envMap = env; }
  drop(m) { this.all.delete(m); m.dispose(); }
  dispose() { for (const m of this.all) m.dispose(); for (const t of this.pool.values()) t.dispose(); this.all.clear(); this.pool.clear(); }
}
