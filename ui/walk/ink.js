import * as THREE from 'three';

const OUTS = 'layout(location = 1) out highp vec4 inkB;\nlayout(location = 2) out highp vec4 inkC;\n';
const END = '#include <emissivemap_fragment>';
const SOLID = `
  vec3 inkN = inverseTransformDirection( normalize( normal ), viewMatrix );
  float inkOpen = 1.0;
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  inkOpen = dot( wgOpen( wgWorld(), inkN ), vec4( 0.25 ) );
  #endif
  if ( diffuseColor.a < 0.5 ) discard;
  gl_FragColor = vec4( sqrt( clamp( diffuseColor.rgb, 0.0, 1.0 ) ), 0.02 + 0.98 * inkOpen );
  inkB = vec4( inkN, vViewPosition.z );
  inkC = vec4( metalnessFactor, roughnessFactor, INK_COAT, INK_KIND );
}`;
const GLASS = `
  gl_FragColor = vec4( vWgG.x, vWgG.y, vWgG.w / 4.0, 1.0 );
  inkB = vec4( inverseTransformDirection( normalize( normal ), viewMatrix ), vViewPosition.z );
  inkC = vec4( 1.0 );
}`;

const PIECE = /^wg-[spgh]$/;
const FULL = 'in vec3 position; void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
export const PAINTER = `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tA, tB, tC, tG, tH, tI, tSun;
uniform mat3 uTurn; uniform mat4 uCam, uFoot; uniform vec4 uLens; uniform vec2 uSize, uHalf; uniform float uPx, uReach, uLamps, uTubes, uPart, uGloss;
uniform vec3 uSX, uSY, uSZ, uMid, uSide, uFrom;
uniform vec3 uWarm, uCool, uDeep, uInk, uHigh, uSky, uGlow, uLand, uFloor, uShade, uUnder, uGlass, uSheen, uBeam;
uniform vec4 uSeg[ 4 ], uBulb[ 6 ]; uniform vec3 uNeon[ 4 ]; uniform vec4 uHead;
out vec4 outColor;
const float PI = 3.14159265;
float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float wave( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
vec3 ray( vec2 px ) { vec2 n = ( px / uSize * 2.0 - 1.0 + uLens.zw ) / uLens.xy; return mat3( uCam ) * vec3( n, -1.0 ); }

float sunny( vec3 p, float lift ) {
  vec3 q = p - uMid; vec2 s = vec2( dot( q, uSX ), dot( q, uSY ) ) / uReach * 0.5 + 0.5;
  if ( min( s.x, s.y ) < 0.0 || max( s.x, s.y ) > 1.0 ) return 1.0;
  return step( texture( tSun, s ).x, dot( q, uSZ ) + lift );
}

vec3 see( vec3 p, vec3 d, float soft ) {
  float up = d.y / max( length( d.xz ), 1e-3 ), az = atan( d.x, d.z );
  float roofs = 0.10 + 0.10 * hash( vec2( floor( az * 5.0 ), 3.0 ) ) + 0.05 * hash( vec2( floor( az * 13.0 ), 7.0 ) );
  vec3 sky = mix( mix( uGlow, uSky, smoothstep( 0.12, 0.75, up ) ), uHigh, smoothstep( 0.8, 2.6, up ) );
  float cloud = smoothstep( 0.52, 0.56, wave( vec2( az * 2.2, up * 5.0 ) ) ) * smoothstep( 0.25, 0.4, up ) * smoothstep( 1.6, 1.0, up );
  sky = mix( sky, uGlow, cloud * 0.55 );
  float t = min( - p.y / min( d.y, -1e-3 ), 60.0 ); vec3 g = p + d * t;
  vec3 low = mix( uFloor, uShade * uShade, 1.0 - sunny( vec3( g.x, 0.0, g.z ), 0.02 ) ); low = mix( low, uDeep + uCool * 0.10, 0.62 ); low = mix( low, uGlow * 0.6, smoothstep( 6.0, 40.0, t ) * 0.5 );
  float k = 0.006 + soft * 0.6;
  return mix( low, mix( uLand, sky, smoothstep( roofs - k, roofs + k, up ) ), smoothstep( - k, k, up ) );
}

float bulb( vec3 p ) {
  vec3 q = ( uFoot * vec4( p, 1.0 ) ).xyz; float t = 0.0;
  for ( int k = 0; k < 6; k ++ ) if ( uBulb[ k ].w > 0.0 ) t = max( t, smoothstep( 0.21, 0.05, length( ( q - uBulb[ k ].xyz ) * vec3( 1.0, 1.1, 0.5 ) ) ) );
  return t;
}
struct Spot { vec3 c, n; float open, z, metal, rough, coat, kind; };
Spot spot( ivec2 i ) {
  Spot s; vec4 a = texelFetch( tA, i, 0 ), b = texelFetch( tB, i, 0 ), c = texelFetch( tC, i, 0 );
  s.c = a.rgb * a.rgb; s.open = a.a; s.n = b.w > 0.0 ? normalize( uTurn * b.xyz ) : vec3( 0.0 ); s.z = b.w; s.metal = c.x; s.rough = c.y; s.coat = c.z; s.kind = c.w; return s;
}
vec3 paint( Spot s, vec3 p, vec3 v ) {
  vec3 n = s.n; if ( dot( n, v ) < 0.0 ) n = - n;
  float nv = clamp( dot( n, v ), 0.0, 1.0 ), nl = dot( n, uSZ ), open = clamp( s.open, 0.0, 1.0 );
  float vis = sunny( p + n * 0.012, 0.012 ), metal = s.metal * ( 1.0 - 0.65 * s.coat );
  float graze = smoothstep( 0.03, 0.07, nl ) * vis, full = smoothstep( 0.38, 0.43, nl ) * vis, most = smoothstep( 0.72, 0.77, nl ) * vis;
  float air = smoothstep( 0.10, 0.62, open ), up = n.y * 0.5 + 0.5;

  vec3 shade = mix( uDeep, uCool, 0.35 + 0.35 * smoothstep( 0.42, 0.48, up ) + 0.30 * smoothstep( 0.80, 0.86, up ) ) * ( 0.25 + 0.75 * air );

  float s2 = dot( n, uFrom ); vec3 side = uSide * ( 0.45 * smoothstep( 0.20, 0.26, s2 ) + 0.55 * smoothstep( 0.62, 0.68, s2 ) ) * ( 0.15 + 0.85 * air );

  vec3 r = reflect( - v, n ), m = see( p, r, s.rough * s.rough ); m *= mix( 0.12, 1.0, smoothstep( 0.05, 0.45, open ) );
  vec3 dull = mix( uDeep, mix( uSky, uGlow, 0.5 ), smoothstep( -0.2, 0.5, r.y ) ) * ( 0.2 + 0.8 * air );
  float wide = smoothstep( 0.18, 0.6, s.rough ); vec3 seen = mix( m, dull, wide );
  float edge = pow( 1.0 - nv, 4.0 ), lac = max( s.coat, ( 1.0 - wide ) * 0.6 );
  float g1 = dot( r, uSZ ), glint = ( 0.3 * smoothstep( 0.9965, 0.9972, g1 ) + 0.7 * smoothstep( 0.9988, 0.9993, g1 ) ) * vis;

  float top = max( s.c.r, max( s.c.g, s.c.b ) ), sat = top > 0.002 ? clamp( 1.0 - min( s.c.r, min( s.c.g, s.c.b ) ) / top, 0.0, 1.0 ) : 0.0; vec3 hue = s.c / max( lum( s.c ), 1e-4 ); hue /= max( 1.0, max( hue.r, max( hue.g, hue.b ) ) / 3.2 );

  vec3 neon = s.c * mix( side, vec3( lum( side ) * 1.2 ), max( 0.7 * sat, 0.55 * smoothstep( 0.15, 0.7, lum( s.c ) ) ) );

  vec3 dim = mix( s.c, lum( s.c ) * uCool / max( lum( uCool ), 1e-3 ), mix( 0.5, 0.2, sat ) );
  vec3 flat1 = ( dim * shade + neon + s.c * uWarm * ( 0.36 * graze + 0.44 * full + 0.22 * most ) ) * ( 1.0 - 0.75 * metal ) + uDeep * 0.05 * air;
  vec3 bare = s.c * seen * metal * ( 0.9 + 0.5 * full );
  vec3 back = mix( dull, see( p, r, 0.0 ) * mix( 0.12, 1.0, smoothstep( 0.05, 0.45, open ) ), max( s.coat, 1.0 - wide ) ) * ( mix( 0.26, 0.13, sat ) * max( lac, 0.2 ) + 0.75 * edge * max( lac, 0.2 ) ) * uGloss;
  back += ( mix( uSheen, uWarm, sat ) * ( 0.020 * graze + 0.034 * full ) * max( lac, 0.3 ) + side * 0.045 * max( lac, 0.12 ) ) * ( 1.0 - metal * 0.5 );
  back = mix( back, lum( back ) * hue, 0.72 * sat * ( 1.0 - 0.6 * edge ) );
  vec3 col = flat1 + bare + back + uWarm * glint * 2.0 * lac;

  if ( uLamps > 0.0 && s.kind > 0.1 && s.kind < 0.6 ) col = s.kind < 0.4 ? mix( col * ( 1.0 + uLamps ) + uLamps * vec3( 0.10, 0.09, 0.05 ), vec3( 1.9, 1.8, 1.5 ), uLamps * bulb( p ) ) : mix( col, vec3( 1.5, 0.07, 0.10 ), uLamps * ( 0.55 + 0.45 * smoothstep( 0.1, 0.6, nv ) ) );
  return col;
}

vec4 ground( vec3 p ) {
  vec3 q = ( uFoot * vec4( p.x, 0.0, p.z, 1.0 ) ).xyz; float rag = 0.05 * ( wave( p.xz * vec2( 3.0, 9.0 ) ) - 0.5 );
  vec2 b = abs( q.xz ) - uHalf * vec2( 0.92, 0.95 ) + 0.22; float under = length( max( b, 0.0 ) ) + min( max( b.x, b.y ), 0.0 ) - 0.22 + rag, dark = 1.0 - sunny( vec3( p.x + rag, 0.0, p.z ), 0.02 );
  vec4 c = vec4( under < 0.0 ? uUnder : uShade, max( dark, step( under, 0.0 ) ) ); c.rgb = pow( c.rgb, vec3( 2.2 ) ) * c.a;
  float a;
  if ( uLamps > 0.0 ) {
    float go = - q.z - uHalf.y + 0.15, far = go / 6.5, w = uHead.z + 0.12 + go * 0.30, off = abs( abs( q.x ) - uHead.x * smoothstep( 5.0, 0.0, go ) ) - w + rag * 2.0 * ( 1.0 + go ) + 0.25 * ( wave( q.xz * vec2( 5.0, 1.6 ) ) - 0.5 ) * min( go, 1.0 );
    float in1 = go > 0.0 ? step( off, 0.0 ) * step( far + rag, 1.0 ) : 0.0, in2 = go > 0.0 ? step( off + 0.10 + go * 0.10, 0.0 ) * step( far + rag, 0.55 ) : 0.0; a = uLamps * uHead.w * ( in1 * 0.26 + in2 * 0.26 );
    c = vec4( mix( c.rgb, uBeam, a ), c.a + ( 1.0 - c.a ) * a );
  }
  if ( uTubes > 0.0 ) {
    vec3 tube = vec3( 0.0 ); float d0 = 9.0;
    for ( int k = 0; k < 4; k ++ ) { vec2 o = q.xz - uSeg[ k ].xy, e = uSeg[ k ].zw - uSeg[ k ].xy; float d = length( o - e * clamp( dot( o, e ) / max( dot( e, e ), 1e-6 ), 0.0, 1.0 ) ); if ( d < d0 && dot( uNeon[ k ], vec3( 1.0 ) ) > 0.0 ) { d0 = d; tube = uNeon[ k ]; } }
    d0 += rag * 2.0; float gray = min( tube.r, min( tube.g, tube.b ) ) / max( max( tube.r, max( tube.g, tube.b ) ), 1e-3 );
    a = d0 >= 9.0 ? 0.0 : uTubes * mix( 1.0, 0.45, gray ) * ( 0.80 * step( d0, 0.30 ) + 0.42 * step( 0.30, d0 ) * step( d0, 0.62 ) + 0.20 * step( 0.62, d0 ) * step( d0, 1.05 ) );
    c = vec4( mix( c.rgb, tube * 1.1 + 0.06, a ), c.a + ( 1.0 - c.a ) * a );
  }
  return c;
}

vec4 look() {
  vec2 px = gl_FragCoord.xy; ivec2 i = ivec2( px );
  vec3 eye = uCam[ 3 ].xyz, d = ray( px ), v = - normalize( d );
  Spot s = spot( i ); vec4 g = texelFetch( tG, i, 0 ), gn = texelFetch( tH, i, 0 );
  vec4 res = vec4( 0.0 );

  float w = max( 1.0, uPx * 1.25 ), jump = 0.0, seam = 0.0, crest = 0.0, near = 1e3, differ = 0.0; vec3 X = uCam[ 0 ].xyz, Y = uCam[ 1 ].xyz;
  for ( int k = 0; k < 4; k ++ ) {
    float a = float( k ) * PI * 0.25; vec2 o = vec2( cos( a ), sin( a ) ) * w; vec3 od = ( X * o.x + Y * o.y ) / w;
    ivec2 j = i + ivec2( round( o ) ), l = i - ivec2( round( o ) );
    vec4 b1 = texelFetch( tB, j, 0 ), b2 = texelFetch( tB, l, 0 );
    if ( b1.w > 0.0 ) near = min( near, b1.w ); if ( b2.w > 0.0 ) near = min( near, b2.w );
    if ( s.z > 0.0 ) {
      if ( b1.w <= 0.0 || b2.w <= 0.0 ) jump = 1.0;
      else {
        jump = max( jump, smoothstep( 0.012, 0.03, abs( b1.w + b2.w - 2.0 * s.z ) / s.z ) );
        vec3 n1 = normalize( uTurn * b1.xyz ), n2 = normalize( uTurn * b2.xyz ); float turn = dot( n1 - n2, od );
        seam = max( seam, - turn ); crest = max( crest, turn );
        differ = max( differ, distance( texelFetch( tA, j, 0 ).rgb, texelFetch( tA, l, 0 ).rgb ) );
      }
    }
  }
  bool lamp = s.kind > 0.1 && s.kind < 0.6 && uLamps > 0.0; float on = 0.0;
  if ( s.z > 0.0 ) {
    vec3 p = eye + d * s.z, col = paint( s, p, v ); if ( lamp ) on = smoothstep( 0.35, 1.2, lum( col ) );
    col = mix( col, col * 0.3 + uCool * 0.12 + uWarm * 0.55 * smoothstep( 0.0, 0.3, dot( s.n, uSZ ) ) * sunny( p + s.n * 0.012, 0.012 ), smoothstep( 0.35, 0.9, crest ) * ( 1.0 - jump ) * 0.55 );
    float line = max( max( jump, smoothstep( 0.35, 0.95, seam ) ), smoothstep( 0.25, 0.5, differ ) * 0.6 );
    res = vec4( mix( col, uInk, line * ( lamp ? 0.25 : 0.9 ) ), 1.0 );
  } else if ( near < 1e3 ) res = vec4( uInk, 1.0 );
  else if ( d.y < 0.0 ) res = ground( eye - d * eye.y / d.y );

  if ( gn.w > 0.0 && ( s.z <= 0.0 || gn.w < s.z + 0.01 ) ) {
    vec3 n = normalize( uTurn * gn.xyz ), p = eye + d * gn.w, film = texelFetch( tI, i, 0 ).rgb; if ( dot( n, v ) < 0.0 ) n = - n;
    vec3 r = reflect( - v, n ), m = see( p, r, 0.0 ); float nv = clamp( dot( n, v ), 0.0, 1.0 ), f = 0.10 + 0.9 * pow( 1.0 - nv, 4.0 ), lit = g.z * 4.0;
    vec3 tint = mix( uGlass, film * 0.30, smoothstep( 0.05, 0.4, 1.0 - min( film.r, min( film.g, film.b ) ) ) );

    if ( lit < 0.5 ) { float a = mix( max( res.a, 0.72 ), 1.0, f ); vec3 in1 = res.rgb / ( 1.0 + 2.6 * lum( res.rgb ) * ( 1.0 - on ) ); res = vec4( mix( mix( in1, tint, 0.55 * ( 1.0 - on ) ), m, f * 0.8 * ( 1.0 - 0.7 * on ) ), 1.0 ) * a; }
    else {
      vec3 through = mix( res.rgb * film, m, f * 0.6 ); float b = lit < 1.5 ? bulb( p ) : 0.8 * smoothstep( 0.0, 0.7, nv );
      res = vec4( mix( through * ( 1.0 + 0.6 * uLamps ), lit < 1.5 ? vec3( 1.9, 1.8, 1.5 ) : vec3( 1.25, 0.05, 0.08 ), uLamps * b * 0.9 ), 1.0 );
    }
  }
  return res;
}
void main() {
  vec4 res = look(); vec3 c = res.rgb / max( res.a, 1e-4 );

  float y = lum( c ); if ( y > 0.45 ) { float k = 0.45 + 0.53 * ( 1.0 - exp( ( 0.45 - y ) / 0.62 ) ); c *= k / y; y = k; }
  float steps = 8.0, a = pow( max( y, 1e-5 ), 0.4545 ) * steps, b = ( floor( a ) + smoothstep( 0.38, 0.62, fract( a ) ) ) / steps;
  c *= mix( 1.0, pow( b, 2.2 ) / max( y, 1e-5 ), 0.75 );
  c = max( c, uInk * 0.9 ); c = mix( c, vec3( 1.0 ), smoothstep( 1.0, 2.5, lum( c ) ) );
  outColor = vec4( clamp( c, 0.0, 1.0 ) * res.a, res.a ) * uPart;
}`;
const LAST = `precision highp float; uniform sampler2D tSum; uniform vec2 uSize; out vec4 outColor;
void main() { vec4 c = texelFetch( tSum, ivec2( gl_FragCoord.x, uSize.y - gl_FragCoord.y ), 0 ); vec3 x = clamp( c.rgb / max( c.a, 1e-4 ), 0.0, 1.0 ); outColor = vec4( mix( x * 12.92, 1.055 * pow( x, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, x ) ), clamp( c.a, 0.0, 1.0 ) ); }`;

export const LENS = {fov: 36, eye: [0, 1.2, 0], at: [0, 0.95, -8]};
export function shotOf({w, l, h}, {turn = 36, fill = 0.6, sun, top = 0.41, low = 0.45, side = 1}, aspect = 16 / 9, outline = [{min: {x: -w / 2, z: -l / 2}, max: {x: w / 2, y: h, z: l / 2}}]) {
  const cam = new THREE.PerspectiveCamera(LENS.fov, aspect, 0.05, 80), a = turn * Math.PI / 180, t = 2 * Math.tan(LENS.fov * Math.PI / 360), up = LENS.eye[1];
  cam.position.set(...LENS.eye); cam.lookAt(new THREE.Vector3(...LENS.at)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const S = Math.abs(Math.sin(a)), C = Math.abs(Math.cos(a)), place = new THREE.Matrix4().makeRotationY(Math.PI + a), v = new THREE.Vector3(), line = v.set(0, up, -1e6).project(cam).y;
  let z = Math.max((l * S + w * C) / (t * 16 / 9 * fill), up / (t * low) + (l * C + w * S) / 2 - 0.4), x = 0, from, to, roof;
  const measure = () => {
    from = 9; to = roof = -9; place.setPosition(x, 0, -z);
    for (const {min, max} of outline) for (const X of [min.x, max.x]) for (const Z of [min.z, max.z]) for (const Y of [0, max.y]) { v.set(X, Y, Z).applyMatrix4(place).project(cam); from = Math.min(from, v.x); to = Math.max(to, v.x); roof = Math.max(roof, v.y); }
  };
  for (measure(); (to - from > 1.84 * side || roof > line + 2 * top) && z < 40; measure()) z *= 1.015;
  if (side < 1) for (let i = 0; i < 3; i++) { x -= (from + to) / 2 * z * t / 2 * aspect; measure(); }
  return {cam, place, sun: new THREE.Vector3(...sun).normalize(), z};
}

export class Ink {
  constructor(r, env) {
    this.r = r; this.env = env; this.kept = new Map(); this.bin = [];
    this.sunny = new THREE.ShaderMaterial({side: THREE.DoubleSide, uniforms: {uTo: {value: new THREE.Matrix4()}, uX: {value: new THREE.Vector3()}, uY: {value: new THREE.Vector3()}, uS: {value: new THREE.Vector3()}, uMid: {value: new THREE.Vector3()}, uReach: {value: 1}},
      vertexShader: 'uniform mat4 uTo; uniform vec3 uX, uY, uS, uMid; uniform float uReach; varying float vH;\nvoid main() { vec3 p = ( uTo * modelMatrix * vec4( position, 1.0 ) ).xyz - uMid; vH = dot( p, uS ); gl_Position = vec4( dot( p, uX ) / uReach, dot( p, uY ) / uReach, - vH / uReach * 0.5, 1.0 ); }',
      fragmentShader: 'varying float vH; void main() { gl_FragColor = vec4( vH, 0.0, 0.0, 1.0 ); }'});
    const v3 = () => ({value: new THREE.Vector3()}), t = () => ({value: null});
    this.U = {tA: t(), tB: t(), tC: t(), tG: t(), tH: t(), tI: t(), tSun: t(), uTurn: {value: new THREE.Matrix3()}, uCam: {value: new THREE.Matrix4()}, uFoot: {value: new THREE.Matrix4()}, uLens: {value: new THREE.Vector4()}, uSize: {value: new THREE.Vector2()}, uHalf: {value: new THREE.Vector2()},
      uPx: {value: 1}, uReach: {value: 1}, uLamps: {value: 0}, uTubes: {value: 0}, uPart: {value: 1}, uGloss: {value: 1}, uSX: v3(), uSY: v3(), uSZ: v3(), uMid: v3(), uFrom: v3(), uSeg: {value: [0, 1, 2, 3].map(() => new THREE.Vector4())}, uNeon: {value: [0, 1, 2, 3].map(() => new THREE.Color(0, 0, 0))}, uBulb: {value: Array.from({length: 6}, () => new THREE.Vector4())}, uHead: {value: new THREE.Vector4()}};
    for (const k of ['uWarm', 'uCool', 'uDeep', 'uInk', 'uHigh', 'uSky', 'uGlow', 'uLand', 'uFloor', 'uShade', 'uUnder', 'uGlass', 'uSheen', 'uBeam', 'uSide']) this.U[k] = v3();
    const raw = (fragmentShader, uniforms, more) => new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: FULL, fragmentShader, uniforms, ...more});
    this.painter = raw(PAINTER, this.U, {transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor});
    this.last = raw(LAST, {tSum: t(), uSize: {value: new THREE.Vector2()}});
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.sheet = new THREE.Mesh(g, this.last); this.sheet.frustumCulled = false; this.page = new THREE.Scene(); this.page.add(this.sheet); this.lens = new THREE.Camera();
  }
  flat(mesh) {
    const m = mesh.material, kind = mesh.name.slice(3);
    if (this.kept.has(m)) return this.kept.get(m);
    const p = new m.constructor(); p.copy(m);
    if (kind !== 'h') Object.assign(p, {transparent: false, blending: THREE.NoBlending, depthWrite: true, alphaToCoverage: false});
    else Object.assign(p, {polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4});
    p.onBeforeCompile = (sh, r) => {
      m.onBeforeCompile.call(m, sh, r);
      if (kind === 'h') { sh.fragmentShader = OUTS + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ninkB = vec4( 1.0 ); inkC = vec4( gl_FragColor.rgb, 1.0 ); gl_FragColor = vec4( 1.0 );'); return; }
      const put = kind === 'g' ? GLASS : SOLID.replace('INK_COAT', kind === 's' ? 'vWgF.y' : '0.0').replace('INK_KIND', kind === 's' ? '( wgCarb >= 0.0 ? 0.75 : vWgK.w * 0.25 )' : '0.0'), s = sh.fragmentShader;
      sh.fragmentShader = OUTS + s.slice(0, s.indexOf(END)) + put;
    };
    p.customProgramCacheKey = () => m.customProgramCacheKey.call(m) + '|ink' + kind;
    this.kept.set(m, p); return p;
  }
  warm(pieces) {
    const all = new THREE.Scene(), like = (o, m) => new THREE.Mesh(o.geometry, m); all.environment = this.env;
    all.children = [...pieces.filter(o => PIECE.test(o.name)).map(o => like(o, this.flat(o))), like(pieces[0], this.sunny), like(this.sheet, this.painter), like(this.sheet, this.last)]; return all;
  }
  async draw(car, at, palette, W, H, {many = 8, rest = () => {}, alive = () => true, ready = null} = {}) {
    const {r, U} = this, shot = shotOf(car.size, at, W / H, car.outline), {w, h, l} = car.size, V = THREE.Vector3, corner = new V(), box = new THREE.Box2(), sun = shot.sun;
    for (const x of [-0.5, 0.5]) for (const y of [0, 1]) for (const z of [-0.5, 0.5]) for (const s of [0, 1]) {
      corner.set(x * w * 1.1, y * h, z * l * 1.06).applyMatrix4(shot.place); if (s) corner.addScaledVector(sun, -corner.y / Math.max(sun.y, 0.2));
      corner.project(shot.cam); box.expandByPoint(new THREE.Vector2((corner.x + 1) / 2 * W, (1 - corner.y) / 2 * H));
    }
    if (at.lamps) { box.expandByVector(new THREE.Vector2(W * 0.12, 0)); box.max.y = H; }
    const more = Math.round(W * 0.075), x0 = Math.max(-more, Math.floor(box.min.x) - 8), y0 = Math.max(0, Math.floor(box.min.y) - 8), w1 = Math.min(W + more, Math.ceil(box.max.x) + 8) - x0, h1 = Math.min(H, Math.ceil(box.max.y) + 8) - y0;
    const make = (a, b, n, o) => { const x = new THREE.WebGLRenderTarget(a, b, {count: n, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, ...o}); this.bin.push(x); return x; };
    const S = 1536, solid = make(w1, h1, 3), glass = make(w1, h1, 3), high = make(S, S, 1), sum = make(w1, h1, 1, {depthBuffer: false}), out = make(w1, h1, 1, {depthBuffer: false, type: THREE.UnsignedByteType});
    const meshes = car.group.children.filter(o => o.isMesh && PIECE.test(o.name)), scene = new THREE.Scene(), into = shot.place.clone().multiply(car.group.matrixWorld.clone().invert()), cam = shot.cam;
    scene.environment = this.env; scene.matrixWorldAutoUpdate = false; scene.children = meshes;
    const eye = new THREE.PerspectiveCamera(); eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false; eye.matrixWorld.copy(into).invert().multiply(cam.matrixWorld); eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    const pass = steps => {
      const was = meshes.map(o => [o.material, o.visible, o.frustumCulled]), auto = r.autoClear, bg = new THREE.Color(), a = r.getClearAlpha(), to = r.getRenderTarget(); r.getClearColor(bg);
      const only = (re, target, m, clear = true) => { meshes.forEach(o => { o.visible = re.test(o.name); o.frustumCulled = false; if (o.visible) o.material = m || this.flat(o); }); r.setRenderTarget(target); r.autoClear = clear; r.render(scene, eye); meshes.forEach((o, i) => { [o.material, o.visible, o.frustumCulled] = was[i]; }); };
      const sheet = (m, target, clear) => { this.sheet.material = m; r.setRenderTarget(target); r.autoClear = clear; r.render(this.page, this.lens); };
      try { r.setClearColor(0, 0); steps(only, sheet); } finally { meshes.forEach((o, i) => { [o.material, o.visible, o.frustumCulled] = was[i]; }); r.setRenderTarget(to); r.setClearColor(bg, a); r.autoClear = auto; }
    };
    try {
      if (ready) { const own = this.warm(meshes); await ready(own, this.lens, own); if (!alive()) return null; }
      const u = this.sunny.uniforms, tubes = car.group.children.find(o => o.name === 'wg-neon')?.material.uniforms;
      u.uTo.value.copy(into); u.uS.value.copy(sun); u.uX.value.crossVectors(new V(0, 1, 0), sun).normalize(); u.uY.value.crossVectors(sun, u.uX.value); u.uReach.value = Math.hypot(w, h, l) * 0.56; u.uMid.value.set(0, h / 2, 0).applyMatrix4(shot.place);
      pass(only => { r.setClearColor(new THREE.Color(-1000, 0, 0), 1); only(/^wg-[sp]$/, high, this.sunny); });
      solid.textures.forEach((t, k) => { U['t' + 'ABC'[k]].value = t; }); glass.textures.forEach((t, k) => { U['t' + 'GHI'[k]].value = t; }); U.tSun.value = high.texture;
      U.uTurn.value.setFromMatrix4(into); U.uCam.value.copy(cam.matrixWorld); U.uFoot.value.copy(shot.place).invert(); U.uSize.value.set(w1, h1); U.uHalf.value.set(w / 2, l / 2); U.uPx.value = H / 1080; U.uReach.value = u.uReach.value;
      U.uSX.value.copy(u.uX.value); U.uSY.value.copy(u.uY.value); U.uSZ.value.copy(sun); U.uMid.value.copy(u.uMid.value); U.uLamps.value = at.lamps || 0; U.uTubes.value = tubes ? at.tubes || 0 : 0; U.uPart.value = 1 / many; U.uGloss.value = palette.gloss ?? 1;
      U.uSide.value.set(0, 0, 0); for (const [k, c] of Object.entries(palette)) if (Array.isArray(c)) U[k].value.set(...c);
      U.uFrom.value.normalize();
      const lamps = this.lampsOf(car, shot, W, H), heads = lamps.filter(b => !b.tail);
      U.uSeg.value.forEach((s, i) => { if (tubes) s.copy(tubes.seg.value[i]); U.uNeon.value[i].copy(tubes ? tubes.col.value[i] : new THREE.Color(0, 0, 0)); });
      U.uBulb.value.forEach((b, i) => { if (heads[i]) b.set(...heads[i].own.toArray(), 1); else b.set(0, 0, 0, 0); });
      U.uHead.value.set(heads.length ? Math.max(...heads.map(b => Math.abs(b.own.x))) : 0, 0, 0.18, heads.length ? 0.4 : 0);
      await rest(); if (!alive()) return null;
      for (let k = 0; k < many; k++) {
        const a = (k + 0.5) / many - 0.5, b = ((k * 0.61803399 + 0.31) % 1) - 0.5;
        cam.setViewOffset(W, H, x0 + a, y0 + b, w1, h1); eye.projectionMatrix.copy(cam.projectionMatrix); eye.projectionMatrixInverse.copy(cam.projectionMatrixInverse); const e = cam.projectionMatrix.elements; U.uLens.value.set(e[0], e[5], e[8], e[9]);
        pass((only, sheet) => { only(/^wg-[sp]$/, solid); only(/^wg-g$/, glass); only(/^wg-h$/, glass, null, false); r.setClearColor(0, 0); sheet(this.painter, sum, k === 0); });
        await rest(); if (!alive()) return null;
      }
      pass((only, sheet) => { this.last.uniforms.tSum.value = sum.texture; this.last.uniforms.uSize.value.set(w1, h1); sheet(this.last, out, true); });
      const pixels = new Uint8Array(w1 * h1 * 4); await r.readRenderTargetPixelsAsync(out, 0, 0, w1, h1, pixels);
      return alive() ? {x: x0, y: y0, w: w1, h: h1, pixels: new Uint8ClampedArray(pixels.buffer), lights: at.lamps ? lamps : [], z: shot.z} : null;
    } finally { for (const t of [solid, glass, high, sum, out]) { t.dispose(); this.bin.splice(this.bin.indexOf(t), 1); } }
  }
  lampsOf(car, shot, W, H) {
    const out = [], eye = shot.cam.position;
    for (const s of car.lamps?.root.children || []) {
      const own = s.position, p = own.clone().applyMatrix4(shot.place), tail = own.z > 0, way = new THREE.Vector3(0, 0, tail ? 1 : -1).transformDirection(shot.place), to = eye.clone().sub(p), far = to.length(), k = THREE.MathUtils.smoothstep(way.dot(to) / far, -0.1, 0.75);
      const under = p.clone().setY(-p.y).project(shot.cam); p.project(shot.cam);
      if (k > 0.02) out.push({x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, my: (1 - under.y) / 2 * H, far, k, tail, own: own.clone()});
    }
    return out;
  }
  dispose() { for (const m of this.kept.values()) m.dispose(); this.kept.clear(); for (const t of this.bin) t.dispose(); this.bin.length = 0; this.sunny.dispose(); this.painter.dispose(); this.last.dispose(); this.sheet.geometry.dispose(); }
}
