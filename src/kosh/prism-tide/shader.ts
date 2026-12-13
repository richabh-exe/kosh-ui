// One full-screen triangle, with no geometry buffers or textures.
const vertex = `#version 300 es
void main(){
 vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform vec2 resolution, cursor;
uniform float phase, ripple;
uniform vec3 dark, mid, bright;
out vec4 color;
float band(float d, float width){return exp(-abs(d)*width);}
void main(){
 vec2 uv=gl_FragCoord.xy/resolution;
 vec2 p=uv-.5;
 p.x*=min(2.,resolution.x/resolution.y);
 float t=phase*6.2831853;
 float a=sin(t)*.26+cursor.x*.72;
 p.y+=cursor.y*.24;
 p.x+=a*.17;
 p.y+=.075*sin(3.1*p.x-t)+.065*sin(3.6*p.y+2.*p.x+a);
 float z=p.y-.34*p.x-.19*sin(3.*p.x+1.1+a);
 z+=.04*sin(p.x*8.+2.*z+cursor.y*2.)+.02*sin(p.x*14.+t);
 z+=.048*sin(12.*length(p)-ripple*5.)*(1.-ripple);
 vec3 c=dark;
 for(int i=0;i<4;i++){
   float f=float(i);
   float d=z+.13*f+.036*sin(f*1.6+6.*p.x+cursor.y);
   float face=band(d,6.)*(.48+.38*sin(p.x*3.+f+t*.7));
   c=mix(c,mid,face*.94);
   float groove=.5+.5*sin(d*390.+f);
   c+=mid*band(d,12.)*groove*.20;
   c+=bright*(band(d,65.)*.60+band(d+.014,135.)*.47+band(d+.025,210.)*.29);
   c+=vec3(1.,.87,1.)*band(d-.004,320.)*.72;
   c=mix(c,dark,.62*band(d-.05,18.));
 }
 float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.54);
 c+=.03*(grain-.5);
 color=vec4(c,1.);
}`;
export function makeTide(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!gl) return;
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const loc = (name: string) => gl.getUniformLocation(program, name);
  const size = loc("resolution"),
    cursor = loc("cursor"),
    phase = loc("phase"),
    ripple = loc("ripple");
  const palette = ["dark", "mid", "bright"].map(loc);
  return {
    colors(hex: string[]) {
      hex.forEach((s, i) => {
        const n = parseInt(s.slice(1), 16);
        gl.uniform3f(
          palette[i],
          (n >> 16) / 255,
          ((n >> 8) & 255) / 255,
          (n & 255) / 255,
        );
      });
    },
    draw(x: number, y: number, t: number, progress: number) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform2f(cursor, x, y);
      gl.uniform1f(phase, t);
      gl.uniform1f(ripple, progress);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.useProgram(null);
      gl.deleteProgram(program);
    },
  };
}
