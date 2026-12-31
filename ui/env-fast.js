// Environment map lookup based on three.js r170 (MIT, see ui/vendor/three/LICENSE).
import * as THREE from 'three';

const LOOK = `
#ifdef ENVMAP_TYPE_CUBE_UV
	#define cubeUV_minMipLevel 4.0
	#define cubeUV_minTileSize 16.0
	#define cubeUV_r0 1.0
	#define cubeUV_m0 - 2.0
	#define cubeUV_r1 0.8
	#define cubeUV_m1 - 1.0
	#define cubeUV_r4 0.4
	#define cubeUV_m4 2.0
	#define cubeUV_r5 0.305
	#define cubeUV_m5 3.0
	#define cubeUV_r6 0.21
	#define cubeUV_m6 4.0
	highp vec4 vvSide( vec3 d ) {
		vec3 a = abs( d );
		float z = step( a.x, a.z ) * ( 1.0 - step( a.z, a.y ) ), x = ( 1.0 - step( a.x, a.z ) ) * ( 1.0 - step( a.x, a.y ) ), y = 1.0 - x - z;
		vec3 up = step( vec3( 1e-30 ), d ), s = up * 2.0 - 1.0;
		vec2 q = x * vec2( s.x * d.z, d.y ) + y * vec2( - d.x, - s.y * d.z ) + z * vec2( - s.z * d.x, d.y );
		return vec4( 0.5 * ( q / ( x * a.x + y * a.y + z * a.z ) + 1.0 ), y + 2.0 * z, 1.0 - dot( vec3( x, y, z ), up ) );
	}
	vec3 vvRead( sampler2D envMap, highp vec4 at, float mipInt ) {
		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
		float faceSize = exp2( max( mipInt, cubeUV_minMipLevel ) );
		highp vec2 uv = at.xy * ( faceSize - 2.0 ) + 1.0 + at.zw * faceSize;
		uv += vec2( filterInt * 3.0 * cubeUV_minTileSize, 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize ) );
		return textureLod( envMap, uv * vec2( CUBEUV_TEXEL_WIDTH, CUBEUV_TEXEL_HEIGHT ), 0.0 ).rgb;
	}
	vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) { return vvRead( envMap, vvSide( direction ), mipInt ); }
	float roughnessToMip( float roughness ) {
		return roughness >= cubeUV_r1 ? ( cubeUV_r0 - roughness ) * ( cubeUV_m1 - cubeUV_m0 ) / ( cubeUV_r0 - cubeUV_r1 ) + cubeUV_m0
			: roughness >= cubeUV_r4 ? ( cubeUV_r1 - roughness ) * ( cubeUV_m4 - cubeUV_m1 ) / ( cubeUV_r1 - cubeUV_r4 ) + cubeUV_m1
			: roughness >= cubeUV_r5 ? ( cubeUV_r4 - roughness ) * ( cubeUV_m5 - cubeUV_m4 ) / ( cubeUV_r4 - cubeUV_r5 ) + cubeUV_m4
			: roughness >= cubeUV_r6 ? ( cubeUV_r5 - roughness ) * ( cubeUV_m6 - cubeUV_m5 ) / ( cubeUV_r5 - cubeUV_r6 ) + cubeUV_m5
			: - 2.0 * log2( 1.16 * roughness );
	}
	vec3 vvSoft( sampler2D envMap, vec3 d ) {
		highp vec4 at = vvSide( d );
		highp vec2 uv = at.xy * 14.0 + 1.0 + at.zw * 16.0 + vec2( 288.0, 4.0 * ( exp2( CUBEUV_MAX_MIP ) - 16.0 ) );
		return textureLod( envMap, uv * vec2( CUBEUV_TEXEL_WIDTH, CUBEUV_TEXEL_HEIGHT ), 0.0 ).rgb;
	}
	vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness ) {
		if ( roughness == 1.0 ) return vec4( vvSoft( envMap, sampleDir ), 1.0 );
		float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP ), mipInt = floor( mip );
		highp vec4 at = vvSide( sampleDir );
		return vec4( mix( vvRead( envMap, at, mipInt ), vvRead( envMap, at, mipInt + 1.0 ), mip - mipInt ), 1.0 );
	}
#endif
`;

let off = false; try { off = /[?&]envfast=0/.test(location.search); } catch {}
export const fast = !off && THREE.REVISION === '170';
if (fast) THREE.ShaderChunk.cube_uv_reflection_fragment = LOOK;
