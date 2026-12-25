import * as T from 'three'

// World-space strata on the distant Alps, not screen-space grain. Low quality
// uses only the existing terrain colours and vertex lighting.
export function limestone(mat:T.MeshStandardMaterial){
  mat.customProgramCacheKey=()=> 'alpine-strata-1'
  mat.onBeforeCompile=sh=>{
    sh.vertexShader='varying vec3 ridgePoint;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      ridgePoint = position;
    `)
    sh.fragmentShader=`
      varying vec3 ridgePoint;
      float ridgeHash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float ridgeNoise(vec2 uv){
        vec2 i=floor(uv), f=fract(uv);
        f=f*f*(3.-2.*f);
        return mix(mix(ridgeHash(i),ridgeHash(i+vec2(1,0)),f.x),
                   mix(ridgeHash(i+vec2(0,1)),ridgeHash(i+vec2(1,1)),f.x),f.y);
      }
    `+sh.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 r=ridgePoint.xz+vec2(.32,-.56)*ridgePoint.y;
      float fold=ridgeNoise(r*.008)*.55+ridgeNoise(r*.031)*.3+ridgeNoise(r*.09)*.15;
      float shelf=ridgeNoise(vec2(r.x*.024,ridgePoint.y*.11+fold*7.));
      float cliff=smoothstep(.41,.79,fold*.72+shelf*.28);
      vec3 pine=vec3(.055,.096,.069);
      diffuseColor.rgb=mix(pine,diffuseColor.rgb*vec3(.96,.97,1.12),.31+.69*cliff);
      diffuseColor.rgb*=.74+fold*.44+.31*shelf;
      diffuseColor.rgb+=vec3(.055,.073,.11)*smoothstep(400.,2800.,length(cameraPosition-ridgePoint));
    `)
  }
}

export function palmBreeze(mat:T.MeshStandardMaterial,clock:{value:number}){
  mat.customProgramCacheKey=()=> 'palm-breeze-2'
  mat.onBeforeCompile=sh=>{
    sh.uniforms.seaBreeze=clock
    // Relax the cutout at distance to preserve coverage as small leaflets mip away.
    sh.fragmentShader=sh.fragmentShader.replace('#include <alphatest_fragment>',`
      #ifdef USE_ALPHATEST
        float leafThreshold=mix(.39,.20,smoothstep(16.,95.,length(vViewPosition)));
        if(diffuseColor.a<leafThreshold) discard;
      #endif
    `)
    sh.vertexShader='uniform float seaBreeze;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
      float phase=seaBreeze*1.12+dot(instanceMatrix[3].xz,vec2(.061,.039));
      float flex=smoothstep(.4,4.1,length(position.xz-vec2(.9,0.)))*smoothstep(4.,6.,position.y);
      transformed.x+=flex*(.14*sin(phase)+.048*sin(phase*2.2+position.z));
      transformed.y+=flex*.105*cos(phase*1.63+position.x);
      #endif
    `)
  }
}
