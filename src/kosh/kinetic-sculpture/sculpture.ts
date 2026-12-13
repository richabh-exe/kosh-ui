// One rounded, bevelled plate instanced along a closed curve. No scene
// framework, textures or frame loop while the sculpture is at rest.
function plate() {
  const mesh: number[] = [];
  const steps = 7,
    n = 4 * (steps + 1);
  function point(i: number, angle: number, side: number) {
    const corner = Math.floor(i / (steps + 1)) % 4;
    const a = ((corner + (i % (steps + 1)) / steps) * Math.PI) / 2;
    const x = Math.cos(a),
      y = Math.sin(a);
    const radius = 0.135 + 0.014 * Math.cos(angle);
    return [
      (corner === 0 || corner === 3 ? 1 : -1) * 0.363 + x * radius,
      (corner < 2 ? 1 : -1) * 0.252 + y * radius,
      side * (0.008 + 0.014 * Math.sin(angle)),
      x * Math.cos(angle),
      y * Math.cos(angle),
      side * Math.sin(angle),
    ];
  }
  for (let i = 0; i < n; i++) {
    const a = point(i, 0, 1),
      b = point(i + 1, 0, 1),
      c = point(i, 0, -1),
      d = point(i + 1, 0, -1);
    mesh.push(...a, ...b, ...c, ...b, ...d, ...c);
    for (const side of [-1, 1]) {
      let p = point(i, 0, side),
        q = point(i + 1, 0, side);
      for (let j = 1; j <= 4; j++) {
        const r = point(i, (j * Math.PI) / 8, side),
          s = point(i + 1, (j * Math.PI) / 8, side);
        mesh.push(...p, ...q, ...r, ...q, ...s, ...r);
        p = r;
        q = s;
      }
      mesh.push(...p, ...q, 0, 0, side * 0.022, 0, 0, side);
    }
  }
  return new Float32Array(mesh);
}

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
out vec3 N,P;
out vec2 uv;
out float shade;
uniform float turn,tilt,shape;
mat2 rot(float theta){float c=cos(theta),s=sin(theta);return mat2(c,s,-s,c);}
void main(){
 float t=float(gl_InstanceID)*6.2831853/80.;
 float m=clamp(shape,0.,1.),b=max(0.,shape-1.);
 vec3 p=position;
 vec3 n=normal;
 float twist=t*.5+.63+turn*.68+.29*sin(t*2.+1.)+ m*.43*sin(t*4.) + b*.44*cos(3.*t);
 float lobe=sin(t*3.+.7);
 float w=.95 + .17*cos(t*2.-.8) + .08*sin(3.*t)+m*(.17*sin(t*5.)-.06)+b*(.12-.12*lobe);
 p.xy*=vec2(w,1.-.36*m);
 p.xy=rot(twist)*p.xy;
 n.xy=rot(twist)*n.xy;
 p.x+=.89+.055*lobe+.07*m*cos(t*5.)+b*.11*sin(t*2.);
 p.y+=(.18+.19*b)*sin(2.*t-.4)+.08*m*cos(t*5.);
 p.xz=rot(t)*p.xz;
 n.xz=rot(t)*n.xz;
 p.xz=rot(turn)*p.xz;
 n.xz=rot(turn)*n.xz;
 p.yz=rot(.91+tilt)*p.yz;
 n.yz=rot(.91+tilt)*n.yz;
 p.xy=rot(.59)*p.xy;
 n.xy=rot(.59)*n.xy;
 N=n;P=p;uv=position.xy;
 shade=.5+.5*cos(t*2.+.4);
 gl_Position=vec4(p.xy*vec2(.586,.586),-p.z*.35,1.-p.z*.07);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 N,P;in vec2 uv;in float shade;
uniform float shape;
out vec4 color;
float light(float u,float width){return exp(-u*u/width);}
void main(){
 vec3 n=normalize(N);
 if(n.z<0.)n=-n;
 vec3 v=normalize(vec3(0.,0.,9.)-P);
 vec3 r=reflect(-v,n);
 float f=pow(1.-max(dot(n,v),0.),3.);
 float edge=length(uv*vec2(1.75,2.25));
 float bright=clamp(.18+.55*P.y+.27*P.z+.42*edge+.38*n.x+.1*shade,0.,1.);
 float bands=light(r.x+.24*r.y-.55,.015)+.56*light(r.y+.5,.04);
 float strip=light(r.y-.57-.4*r.x,.003)+.75*light(r.x+.63,.004)+.65*light(r.z+.05,.003);
 float rim=light(edge-1.,.005);
 float face=clamp(.36+.65*P.z+.16*P.x+.36*shade,0.,1.);
 vec3 deep=vec3(.009,.017,.135), base=vec3(.048,.176,1.),clear=vec3(.19,.82,1.);
 if(shape==1.){deep=vec3(.2,.012,.11);base=vec3(1.,.097,.29);clear=vec3(1.,.69,.36);}
 if(shape==2.){deep=vec3(.05,.016,.15);base=vec3(.42,.18,.95);clear=vec3(.36,.97,.95);}
 vec3 col=mix(deep,base,bright*.8+.18*shade);
 col=mix(col,clear,.48*bands+.18*rim+f*.27);
 col*=.16+.56*face+.36*edge;
 col+=vec3(.65,.8,1.)*(.58*strip+.46*f+.09*bands)*(.36+.64*bright);
 col+=.16*clear*light(edge-.83,.01)*face;
 color=vec4(col,1.);
}`;

export function makeSculpture(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    depth: true,
  });
  if (!gl) return;
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? "Shader error");
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? "WebGL unavailable");
  gl.useProgram(program);
  const data = plate(),
    buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
  }
  const uniforms = ["turn", "tilt", "shape"].map((k) =>
    gl.getUniformLocation(program, k),
  );
  gl.enable(gl.DEPTH_TEST);
  return {
    draw(turn: number, tilt: number, shape: number) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      [turn, tilt, shape].forEach((value, i) =>
        gl.uniform1f(uniforms[i], value),
      );
      gl.drawArraysInstanced(gl.TRIANGLES, 0, data.length / 6, 80);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.useProgram(null);
      gl.deleteProgram(program);
    },
  };
}
