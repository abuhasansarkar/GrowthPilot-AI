// Sky, water, the light of the lighthouse and the dashed line behind a plane.
// How much of the warm horizon is seen in a direction: all of it at the sun.
export const glowAt = `float glowAt(vec3 d, vec3 sun){
  float a = dot(normalize(d.xz + 1e-5), normalize(sun.xz));
  return .03 + .97 * pow(smoothstep(.3, 1.0, a), 2.0);
}
`;
export const skyShader = {
  vertexShader: `varying vec3 dir;
void main(){ dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * .9999; }`,
  fragmentShader: `uniform vec3 top, mid, low, shine, sunDir; uniform float night, time; varying vec3 dir;
${glowAt}float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec3 d = normalize(dir);
  float h = max(d.y, 0.0);
  float s = max(dot(d, sunDir), 0.0);
  vec3 day = mix(mix(low, mid, smoothstep(0.0, .17, h)), top, smoothstep(.1, .62, h));
  // Before dawn the warm light is added around the sun. Mixing it in would turn the sky brown.
  vec3 dark = mix(mid, top, smoothstep(-.05, .42, h));
  dark = 1.0 - (1.0 - dark) * (1.0 - low * glowAt(d, sunDir) * exp(-h * 15.0));
  vec3 c = mix(day, dark, smoothstep(0.0, .75, night));
  c += shine * (pow(s, 9.0) * .1 * (1.0 - night) + pow(s, 60.0) * .2);
  c = mix(c, mix(shine, vec3(1.0), .45), smoothstep(.9983, .9987, s) * smoothstep(-.004, .004, d.y));
  vec2 g = vec2(atan(d.x, -d.z) * 62.0, d.y * 62.0);
  float star = hash(floor(g));
  float twinkle = .6 + .4 * sin(time * 1.4 + star * 90.0);
  c += vec3(1.0, .96, .86) * step(.98, star) * smoothstep(.24, .0, length(fract(g) - .5)) * smoothstep(.16, .5, h) * night * twinkle;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
};
export const seaShader = {
  vertexShader: `uniform float time; varying vec3 at;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  float far = smoothstep(70.0, 20.0, length(w.xz));
  w.y += (sin(w.x * .55 + time * .9) * .07 + sin(w.z * .8 - time * 1.1 + w.x * .25) * .07 + sin(w.x * 1.6 - w.z * 1.1 + time * 1.5) * .045 + sin(w.z * 2.1 + w.x * .7 - time * 1.2) * .035) * far;
  at = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`,
  fragmentShader: `uniform vec3 sea, low, mid, shine, sunDir, lampAt, lampColor; uniform float night, lamp; varying vec3 at;
${glowAt}void main(){
  vec3 n = normalize(cross(dFdx(at), dFdy(at)));
  if (n.y < 0.0) n = -n;
  vec3 v = normalize(cameraPosition - at);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float warm = mix(1.0, glowAt(-v, sunDir), smoothstep(0.0, .75, night));
  vec3 air = 1.0 - (1.0 - mid) * (1.0 - low * warm * .8);
  vec3 c = mix(sea, mix(mid, air, .55), fres * .6);
  c += sea * (n.x * 1.6 + n.z * .9) * .55;
  vec3 r = reflect(-v, n);
  float s = max(dot(r, normalize(sunDir + vec3(0.0, .05, 0.0))), 0.0);
  c += shine * (pow(s, 30.0) * .42 + pow(s, 240.0) * 1.1);
  // Light of the lamp on the water next to the rocks.
  float d = length(at.xz - lampAt.xz);
  c += lampColor * lamp * .5 / (1.0 + d * d * .09) * night;
  float dist = length(cameraPosition - at);
  vec3 edge = mix(mix(low, mid, .1), air, smoothstep(0.0, .75, night));
  c = mix(c, edge, smoothstep(26.0, 92.0, dist));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
};
export const beamShader = {
  vertexShader: `varying float along; varying vec3 n, v;
void main(){ along = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform vec3 color; uniform float power; varying float along; varying vec3 n, v;
void main(){
  float edge = pow(abs(dot(normalize(n), normalize(v))), 1.4);
  gl_FragColor = vec4(color, pow(along, 2.1) * edge * power);
  #include <colorspace_fragment>
}`,
};
export const trailShader = {
  vertexShader: `varying float u; void main(){ u = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform float head, shown, dashes; uniform vec3 color; varying float u;
void main(){
  if (u > head || fract(u * dashes) > .52) discard;
  gl_FragColor = vec4(color, shown * smoothstep(0.0, .05, u));
  #include <colorspace_fragment>
}`,
};
