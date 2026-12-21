import type { ScreenPassOptions } from '@aether3d/rendering';

const SCREEN_VERTEX_SHADER = `#version 300 es
out vec2 vUV;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUV = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

interface CachedScreenProgram {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
}

export interface ScreenPassTargets {
  framebuffer: WebGLFramebuffer;
  colorTexture: WebGLTexture | null;
  depthTexture: WebGLTexture | null;
}

/**
 * Executes cache-backed fullscreen-triangle post-processing and screen-space passes
 * against a WebGL2 context using zero vertex buffer overhead (`gl_VertexID`).
 */
export class ScreenPassRunner {
  private readonly programs = new Map<string, CachedScreenProgram>();
  private vao: WebGLVertexArrayObject | null = null;

  run(
    gl: WebGL2RenderingContext,
    linkProgram: (vertexSource: string, fragmentSource: string) => WebGLProgram,
    options: ScreenPassOptions,
    inputResource: ScreenPassTargets | null,
    outputResource: ScreenPassTargets | null,
    depthResource: ScreenPassTargets | null,
    secondaryResource: ScreenPassTargets | null,
    surfaceWidth: number,
    surfaceHeight: number,
    shadowResource: ScreenPassTargets | null = null,
  ): void {
    const { inputTarget, outputTarget, fragmentShader } = options;
    if (inputTarget && outputTarget && inputTarget === outputTarget) {
      throw new Error('renderScreenPass outputTarget cannot equal inputTarget (feedback loop).');
    }
    if (options.depthTarget && outputTarget && options.depthTarget === outputTarget) {
      throw new Error('renderScreenPass outputTarget cannot equal depthTarget (feedback loop).');
    }
    if (options.secondaryTarget && outputTarget && options.secondaryTarget === outputTarget) {
      throw new Error('renderScreenPass outputTarget cannot equal secondaryTarget (feedback loop).');
    }
    if (options.shadowTarget && outputTarget && options.shadowTarget === outputTarget) {
      throw new Error('renderScreenPass outputTarget cannot equal shadowTarget (feedback loop).');
    }

    if (!this.vao) {
      const created = gl.createVertexArray();
      if (!created) throw new Error('WebGL2 failed to allocate fullscreen pass VAO.');
      this.vao = created;
    }

    let entry = this.programs.get(fragmentShader);
    if (!entry) {
      const program = linkProgram(SCREEN_VERTEX_SHADER, fragmentShader);
      entry = { program, uniforms: new Map() };
      this.programs.set(fragmentShader, entry);
    }

    const outWidth = outputTarget?.width ?? surfaceWidth;
    const outHeight = outputTarget?.height ?? surfaceHeight;
    if (outWidth < 1 || outHeight < 1) return;

    const getUniform = (name: string): WebGLUniformLocation | null => {
      if (!entry!.uniforms.has(name)) {
        entry!.uniforms.set(name, gl.getUniformLocation(entry!.program, name));
      }
      return entry!.uniforms.get(name)!;
    };

    gl.bindFramebuffer(gl.FRAMEBUFFER, outputResource?.framebuffer ?? null);
    gl.viewport(0, 0, outWidth, outHeight);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(false);

    gl.useProgram(entry.program);

    const inputTex = inputResource?.colorTexture ?? null;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTex);
    gl.uniform1i(getUniform('uInput'), 0);

    const resolvedDepthTex = depthResource?.depthTexture ?? inputResource?.depthTexture ?? null;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, resolvedDepthTex);
    gl.uniform1i(getUniform('uDepth'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, secondaryResource?.colorTexture ?? null);
    gl.uniform1i(getUniform('uSecondary'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, shadowResource?.depthTexture ?? null);
    gl.uniform1i(getUniform('uShadowMap'), 3);

    const srcW = inputTarget?.width ?? outWidth;
    const srcH = inputTarget?.height ?? outHeight;
    gl.uniform2f(getUniform('uResolution'), outWidth, outHeight);
    gl.uniform2f(getUniform('uTexelSize'), 1 / Math.max(1, srcW), 1 / Math.max(1, srcH));

    if (options.uniforms) {
      for (const [name, value] of Object.entries(options.uniforms)) {
        const loc = getUniform(name);
        if (loc === null) continue;
        if (typeof value === 'number') {
          gl.uniform1f(loc, value);
        } else if ('kind' in value) {
          if (value.kind === 'int') {
            gl.uniform1i(loc, typeof value.value === 'number' ? Math.round(value.value) : Math.round(value.value[0] ?? 0));
          } else {
            const arr = value.value instanceof Float32Array
              ? value.value
              : Float32Array.from(typeof value.value === 'number' ? [value.value] : value.value);
            if (value.kind === 'floatv') gl.uniform1fv(loc, arr);
            else if (value.kind === 'vec3v') gl.uniform3fv(loc, arr);
            else if (value.kind === 'vec4v') gl.uniform4fv(loc, arr);
            else if (value.kind === 'mat4v') gl.uniformMatrix4fv(loc, false, arr);
          }
        } else if (value.length === 2) {
          gl.uniform2f(loc, value[0]!, value[1]!);
        } else if (value.length === 3) {
          gl.uniform3f(loc, value[0]!, value[1]!, value[2]!);
        } else if (value.length === 4) {
          gl.uniform4f(loc, value[0]!, value[1]!, value[2]!, value[3]!);
        } else if (value.length === 16) {
          gl.uniformMatrix4fv(
            loc,
            false,
            value instanceof Float64Array ? Float32Array.from(value) : (value as Float32Array | number[]),
          );
        }
      }
    }

    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
  }

  dispose(gl: WebGL2RenderingContext | null, lost: boolean): void {
    if (gl && !lost) {
      for (const { program } of this.programs.values()) {
        gl.deleteProgram(program);
      }
      if (this.vao) gl.deleteVertexArray(this.vao);
    }
    this.programs.clear();
    this.vao = null;
  }
}
