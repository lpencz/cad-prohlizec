// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Shadery: tenké čáry/výplně s barvou na vrchol a silné čáry v pixelech
// (instancované obdélníky). Barva s alfou 0 = barva popředí (ACI 7).

import * as THREE from 'three';

export interface SharedUniforms {
  uFg: { value: THREE.Color };
  uMono: { value: number };
  uResolution: { value: THREE.Vector2 };
  uPxPerMm: { value: number };
  uShowLw: { value: number };
  uOpacity: { value: number };
}

export function createUniforms(): SharedUniforms {
  return {
    uFg: { value: new THREE.Color(1, 1, 1) },
    uMono: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uPxPerMm: { value: 96 / 25.4 },
    uShowLw: { value: 1 },
    uOpacity: { value: 1 },
  };
}

const COLOR_FN = /* glsl */ `
uniform vec3 uFg;
uniform float uMono;
vec3 resolveColor(vec4 c) {
  if (c.a < 0.5 || uMono > 0.5) return uFg;
  return c.rgb;
}
`;

const BASIC_VERT = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec2 position;
attribute vec4 color;
varying vec3 vColor;
${COLOR_FN}
void main() {
  vColor = resolveColor(color);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 0.0, 1.0);
}
`;

const BASIC_FRAG = /* glsl */ `
precision highp float;
uniform float uOpacity;
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, uOpacity);
}
`;

const WIDE_VERT = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec2 uResolution;
uniform float uPxPerMm;
uniform float uShowLw;
attribute vec2 position;   // x = t (0..1), y = strana (-1..1)
attribute vec2 aA;
attribute vec2 aB;
attribute vec4 aColor;
attribute float aWidth;
varying vec3 vColor;
${COLOR_FN}
void main() {
  vColor = resolveColor(aColor);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(aA, 0.0, 1.0);
  vec4 cb = projectionMatrix * modelViewMatrix * vec4(aB, 0.0, 1.0);
  vec2 sa = ca.xy / ca.w * 0.5 * uResolution;
  vec2 sb = cb.xy / cb.w * 0.5 * uResolution;
  vec2 d = sb - sa;
  float len = length(d);
  vec2 dir = len > 1e-6 ? d / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float w = uShowLw > 0.5 ? max(1.0, aWidth * uPxPerMm) : 1.0;
  if (len <= 1e-6) w = max(w, 3.0); // bod
  float half_ = w * 0.5;
  float t = position.x;
  vec2 p = mix(sa, sb, t) + dir * (t * 2.0 - 1.0) * half_ + nrm * position.y * half_;
  gl_Position = vec4(p / (0.5 * uResolution), ca.z / ca.w, 1.0);
}
`;

export function createBasicMaterial(u: SharedUniforms): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    vertexShader: BASIC_VERT,
    fragmentShader: BASIC_FRAG,
    uniforms: { uFg: u.uFg, uMono: u.uMono, uOpacity: u.uOpacity },
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    transparent: false,
  });
}

export function createWideMaterial(u: SharedUniforms): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    vertexShader: WIDE_VERT,
    fragmentShader: BASIC_FRAG,
    uniforms: {
      uFg: u.uFg,
      uMono: u.uMono,
      uResolution: u.uResolution,
      uPxPerMm: u.uPxPerMm,
      uShowLw: u.uShowLw,
      uOpacity: u.uOpacity,
    },
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
}

/** Základní obdélník pro silné čáry (2 trojúhelníky). */
export function wideQuad(): Float32Array {
  return new Float32Array([0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1]);
}
