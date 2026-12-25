// Draws a dungeon's floors with its map laid over them.
import type { FloorMesh } from './floor-mesh.ts';

/** Draws the floors through the lens with this matrix. */
type DrawFloors = (matrix: Float32Array<ArrayBuffer>) => void;

const VERTEX_SHADER = `
attribute vec4 corner;
uniform mat4 matrix;
uniform vec2 size;
varying vec2 place;
varying float light;
void main() {
  gl_Position = matrix * vec4(corner.xyz, 1.);
  place = corner.xy / size;
  light = corner.w;
}`;
/** The ground only shows where the map has a picture. */
const FRAGMENT_SHADER = `
precision mediump float;
varying vec2 place;
varying float light;
uniform sampler2D picture;
void main() {
  vec4 color = texture2D(picture, place);
  if (light < .48 && color.a < .5) discard;
  gl_FragColor = vec4(pow(mix(vec3(.2, .22, .24), color.rgb, color.a), vec3(.8)) * light, 1.);
}`;
const GROUND_CORNERS = 6;

const compileShader = (gl: WebGLRenderingContext, type: number, source: string): WebGLShader => {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('The browser has no more room for a 3D view.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
};

const createProgram = (gl: WebGLRenderingContext): WebGLProgram => {
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`The 3D view doesn't work here: ${gl.getProgramInfoLog(program)}`);
  return program;
};

const loadCorners = (gl: WebGLRenderingContext, program: WebGLProgram, corners: Float32Array<ArrayBuffer>): void => {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 4, gl.FLOAT, false, 0, 0);
};

const loadPicture = (gl: WebGLRenderingContext, picture: HTMLImageElement): void => {
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
};

const createFloorView = (canvas: HTMLCanvasElement, { corners, floorCount }: FloorMesh, picture: HTMLImageElement, size: readonly [number, number]): DrawFloors => {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) throw new Error('The 3D view needs WebGL.');
  const program = createProgram(gl);
  gl.useProgram(program);
  loadCorners(gl, program, corners);
  loadPicture(gl, picture);
  gl.enable(gl.DEPTH_TEST);
  gl.uniform2f(gl.getUniformLocation(program, 'size'), ...size);
  const place = gl.getUniformLocation(program, 'matrix');
  return (matrix) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(place, false, matrix);
    gl.drawArrays(gl.TRIANGLES, floorCount, GROUND_CORNERS);
    gl.drawArrays(gl.TRIANGLES, 0, floorCount);
  };
};

export { createFloorView };
export type { DrawFloors };
