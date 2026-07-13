/**
 * The fabric fragment shader.
 *
 * The whole architectural bet lives in this file: woven cloth is a PERIODIC
 * ANALYTIC FUNCTION of position, so we never build geometry. We draw one quad
 * and, for every pixel, ask "which end and which pick am I over, who is on top
 * here, and what does that yarn's surface look like at this exact point".
 *
 * Cost is therefore O(pixels on screen), not O(yarns). A 2000x2000 jacquard
 * repeat costs exactly what a plain weave costs, and zooming is a uniform
 * change with nothing to re-tessellate.
 *
 * Fabric space is in millimetres throughout.
 */
export const FABRIC_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

out vec4 fragColor;

uniform vec2  uResolution;    // drawing buffer size, px
uniform vec2  uOriginMm;      // fabric-space mm at pixel (0,0)
uniform float uMmPerPixel;    // zoom

uniform ivec2 uWeaveSize;     // weave repeat: ends x picks
uniform ivec2 uFabricRepeat;  // lcm(weave, colour repeat): the unit that TILES
uniform float uWarpSpacing;   // mm between warp ends  = 25.4 / EPI
uniform float uWeftSpacing;   // mm between weft picks = 25.4 / PPI

uniform vec4  uGround;        // shows through wherever no yarn covers
uniform vec3  uLightDir;

// --- weaving animation ----------------------------------------------------
// Off (uFellPick < 0) the cloth is infinite, which is what a designer wants.
// During the animation it becomes a real piece of cloth on a loom: it has two
// selvedges, and it has a FELL -- the line where woven cloth stops and bare
// warp begins. Above the fell the warp exists but no weft has crossed it yet.
uniform int   uFellPick;      // picks below this are cloth; -1 = all woven
uniform int   uClothEnds;     // ends across the cloth; -1 = infinite
uniform float uWeftEnd;       // how far the shuttle has got, in ends

// --- overlays -------------------------------------------------------------
// Drawn in the shader rather than as a second pass, because the shader already
// knows exactly where every thread and every repeat boundary is -- to the pixel,
// at any zoom. A DOM or canvas overlay would have to recompute all of it and
// would drift by a fraction of a pixel as you zoomed.
uniform int uShowGrid;        // 1 = a line between every thread
uniform int uShowRepeat;      // 1 = outline the fabric repeat

uniform sampler2D uWeave;      // R8,     weaveW x weaveH   -- the interlacement
uniform sampler2D uWarpColor;  // RGBA8,  fabricW x 1       -- colour per end (a = opacity)
uniform sampler2D uWeftColor;  // RGBA8,  fabricH x 1
uniform sampler2D uWarpParam;  // RGBA32F fabricW x 2       -- row0: diameter, twist, sheen, roughness
uniform sampler2D uWeftParam;  // RGBA32F fabricH x 2       -- row1: flatten, textureLayer, textureScale

uniform lowp sampler2DArray uYarnTex;  // per-yarn texture images, one per layer
uniform int uHasYarnTex;               // 1 when any texture is loaded

const float PI = 3.14159265;

int wrap(int i, int n) { return ((i % n) + n) % n; }

/** 1.0 = warp end passes OVER weft pick at this crossing. This is the weave. */
float warpUp(int end, int pick) {
  ivec2 t = ivec2(wrap(end, uWeaveSize.x), wrap(pick, uWeaveSize.y));
  return texelFetch(uWeave, t, 0).r > 0.5 ? 1.0 : 0.0;
}

vec4 warpColorAt(int end) {
  return texelFetch(uWarpColor, ivec2(wrap(end, uFabricRepeat.x), 0), 0);
}
vec4 weftColorAt(int pick) {
  return texelFetch(uWeftColor, ivec2(wrap(pick, uFabricRepeat.y), 0), 0);
}
vec4 warpParamAt(int end) {
  return texelFetch(uWarpParam, ivec2(wrap(end, uFabricRepeat.x), 0), 0);
}
vec4 weftParamAt(int pick) {
  return texelFetch(uWeftParam, ivec2(wrap(pick, uFabricRepeat.y), 0), 0);
}
/** Row 1 of the param texture: flatten, texture layer (-1 = none), texture scale. */
vec4 warpRow1At(int end) {
  return texelFetch(uWarpParam, ivec2(wrap(end, uFabricRepeat.x), 1), 0);
}
vec4 weftRow1At(int pick) {
  return texelFetch(uWeftParam, ivec2(wrap(pick, uFabricRepeat.y), 1), 0);
}

/**
 * The yarn's own colour, tinted by its texture image if it has one.
 *
 *   axis  position ALONG the thread (mm), so the image repeats down its length
 *   cross position ACROSS it, -1..1, so the image wraps around the cylinder
 *
 * The texture MULTIPLIES the albedo rather than replacing it, so a white melange
 * image on a red yarn gives a red melange, not a grey one -- the colour repeat
 * still means something.
 */
vec3 texturedAlbedo(vec3 albedo, float layer, float scale, float axis, float cross) {
  if (uHasYarnTex == 0 || layer < 0.0) return albedo;
  float u = fract((cross * 0.5 + 0.5));
  float v = fract(axis * scale);
  vec3 tex = texture(uYarnTex, vec3(u, v, layer)).rgb;
  return albedo * (tex * 1.6); // 1.6 so a mid-grey texture leaves the colour roughly itself
}

/**
 * Crimp. A yarn does not lie flat: it rides up over the threads it crosses and
 * dips under the ones that cross it. Sampling the neighbouring crossings and
 * smoothing between them makes the yarn undulate CONTINUOUSLY along its length,
 * which is what reads as depth. Without this the fabric looks like a chessboard.
 */
float undulate(float sPrev, float sCur, float sNext, float t) {
  float a = 0.5 * (sPrev + sCur);   // height at the start of this crossing
  float b = sCur;                   // height at its middle
  float c = 0.5 * (sCur + sNext);   // height at its end
  return t < 0.5
    ? mix(a, b, smoothstep(0.0, 0.5, t))
    : mix(b, c, smoothstep(0.5, 1.0, t));
}

/**
 * Shade a point on a yarn as a lit cylinder.
 *   nAcross  -1..1 across the yarn's width (0 = the crown)
 *   axisPos  position along the yarn, mm (drives the twist bands)
 *   slope    the yarn's undulation slope, tilting the surface toward/away
 */
vec3 shadeYarn(vec3 albedo, float nAcross, float axisPos, float slope,
               float twistTpi, float sheen, float roughness, bool warpwise) {
  // Cylinder normal: the cross-section is a circle, so the surface normal
  // leans out with the offset from the crown and the height falls off as
  // sqrt(1 - x^2).
  float nx = clamp(nAcross, -1.0, 1.0);
  float nz = sqrt(max(1.0 - nx * nx, 1e-4));

  // Twist. A real yarn is fibres wound helically, so the highlight is not a
  // clean stripe: it is broken into diagonal bands leaning with the twist.
  // S and Z twist lean opposite ways, and you can see it on real cloth.
  float pitchMm = 25.4 / max(abs(twistTpi), 0.5);
  float dir = twistTpi >= 0.0 ? 1.0 : -1.0;   // sign carries S vs Z
  float phase = axisPos / pitchMm + dir * nx * 0.5;
  float bands = sin(2.0 * PI * phase);
  float fibre = bands * 0.12 * roughness;

  vec3 n = warpwise
    ? normalize(vec3(nx + fibre, slope, nz))
    : normalize(vec3(slope, nx + fibre, nz));

  vec3 L = normalize(uLightDir);
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);

  float diff = max(dot(n, L), 0.0);
  float shine = mix(120.0, 8.0, roughness);
  float spec = pow(max(dot(n, H), 0.0), shine) * sheen;

  // Yarns are not lit in isolation: light bounces around inside the weave, so
  // the shadowed side of a yarn is never black.
  float ambient = 0.32;

  vec3 c = albedo * (ambient + 0.78 * diff) + vec3(spec) * mix(0.6, 1.0, sheen);

  // The yarn's own body shadows its edges (the sides curve away from the light).
  c *= mix(0.72, 1.0, nz);
  return c;
}

void main() {
  // --- 1. where are we, in millimetres of cloth? ---------------------------
  vec2 mm = uOriginMm + gl_FragCoord.xy * uMmPerPixel;

  float ei = mm.x / uWarpSpacing;
  float pj = mm.y / uWeftSpacing;
  int   end  = int(floor(ei));
  int   pick = int(floor(pj));
  float fe = fract(ei);            // 0..1 across this end's cell
  float fp = fract(pj);
  float u = fe * 2.0 - 1.0;        // -1..1
  float v = fp * 2.0 - 1.0;

  // --- 2. yarn properties at this end / pick ------------------------------
  vec4 wCol = warpColorAt(end);
  vec4 fCol = weftColorAt(pick);
  vec4 wPar = warpParamAt(end);    // x diameter mm, y twist tpi (signed), z sheen, w roughness
  vec4 fPar = weftParamAt(pick);

  vec4 wRow1 = warpRow1At(end);
  vec4 fRow1 = weftRow1At(pick);

  // A yarn presents a flattened ellipse to the face: WIDER than it is thick.
  // Width governs coverage (do the yarns touch?); thickness governs the
  // cylinder's height, its shading and the shadow it throws. Conflating the two
  // is what makes rendered cloth look like a mesh.
  float wWidth = wPar.x * wRow1.x;
  float fWidth = fPar.x * fRow1.x;

  // How much of its slot the yarn fills. Below 1 you get gaps (an open weave);
  // at or above 1 the yarns touch and the cloth closes up.
  float rw = clamp(wWidth / uWarpSpacing, 0.02, 1.0);
  float rf = clamp(fWidth / uWeftSpacing, 0.02, 1.0);

  // --- 2b. is there cloth here yet? ---------------------------------------
  bool animating = uFellPick >= 0;

  // Outside the selvedges there is simply nothing: no warp, no weft, no cloth.
  // Below pick 0 there is nothing either -- the loom starts empty, and cloth
  // that existed before the first pick was woven would be a lie.
  if (animating && (end < 0 || end >= uClothEnds || pick < 0)) {
    fragColor = uGround;
    return;
  }

  // A pick is cloth once it has been beaten up. The pick at the fell is only
  // present as far as the shuttle has carried it.
  bool woven    = !animating || pick < uFellPick;
  bool inFlight = animating && pick == uFellPick && float(end) <= uWeftEnd;
  bool hasWeft  = woven || inFlight;

  // --- 3. coverage, anti-aliased analytically -----------------------------
  // fwidth() gives the footprint of this pixel in yarn units, so the edge
  // softens by exactly one pixel at ANY zoom. No MSAA, no supersampling.
  float awu = fwidth(u) * 0.7;
  float awv = fwidth(v) * 0.7;
  float covW = 1.0 - smoothstep(rw - awu, rw + awu, abs(u));
  float covF = 1.0 - smoothstep(rf - awv, rf + awv, abs(v));
  covW *= wCol.a;
  covF *= fCol.a;

  // Above the fell the warp is stretched bare on the loom: it is there, but no
  // weft has crossed it, so it cannot be interlaced and it cannot be crimped.
  if (!hasWeft) covF = 0.0;

  // --- 4. crimp: how high does each yarn ride here? -----------------------
  float here = warpUp(end, pick);
  float sCur = here * 2.0 - 1.0;                                  // +1 warp over, -1 warp under
  float wPrev = warpUp(end, pick - 1) * 2.0 - 1.0;
  float wNext = warpUp(end, pick + 1) * 2.0 - 1.0;
  float fPrev = warpUp(end - 1, pick) * 2.0 - 1.0;
  float fNext = warpUp(end + 1, pick) * 2.0 - 1.0;

  // Bare warp lies flat: crimp is what the weft PUTS there, so there is none
  // until a pick has been beaten up against it.
  float amp = hasWeft ? 0.25 * (wPar.x + fPar.x) : 0.0;
  float zWarpMid =  amp * undulate(wPrev, sCur, wNext, fp);
  float zWeftMid = -amp * undulate(fPrev, sCur, fNext, fe);

  // Slope of that undulation -> the yarn surface tilts, catching the light.
  float slopeW = (wNext - wPrev) * 0.30 * (1.0 - abs(u));
  float slopeF = -(fNext - fPrev) * 0.30 * (1.0 - abs(v));

  // --- 5. shade both yarns -------------------------------------------------
  // The warp runs along y (mm.y), the weft along x (mm.x): that is the axis the
  // texture repeats down. u and v are the positions across each yarn.
  vec3 warpAlbedo = texturedAlbedo(wCol.rgb, wRow1.y, wRow1.z, mm.y, u / rw);
  vec3 weftAlbedo = texturedAlbedo(fCol.rgb, fRow1.y, fRow1.z, mm.x, v / rf);

  vec3 warpShade = shadeYarn(warpAlbedo, u / rw, mm.y, slopeW, wPar.y, wPar.z, wPar.w, true);
  vec3 weftShade = shadeYarn(weftAlbedo, v / rf, mm.x, slopeF, fPar.y, fPar.z, fPar.w, false);

  // Height of each yarn's surface at this pixel (mm above the cloth midplane).
  float zW = zWarpMid + 0.5 * wPar.x * sqrt(max(1.0 - pow(clamp(u / rw, -1.0, 1.0), 2.0), 0.0));
  float zF = zWeftMid + 0.5 * fPar.x * sqrt(max(1.0 - pow(clamp(v / rf, -1.0, 1.0), 2.0), 0.0));

  // --- 6. the crossing shadow ---------------------------------------------
  // The yarn on top casts onto the one beneath, right where it crosses it.
  // This single term is most of what sells the illusion of depth: without it
  // the two yarn systems look painted on the same plane.
  float depth = clamp((zW - zF) / max(amp, 1e-4), -1.0, 1.0);
  float shadeUnder = 1.0 - 0.45 * smoothstep(0.0, 1.0, abs(depth));
  if (here > 0.5) weftShade *= shadeUnder;   // warp is over -> weft is in shadow
  else            warpShade *= shadeUnder;

  // --- 7. composite: top yarn over bottom yarn over ground -----------------
  vec3 col = uGround.rgb;
  float alpha = uGround.a;

  float topCov    = here > 0.5 ? covW : covF;
  vec3  topShade  = here > 0.5 ? warpShade : weftShade;
  float botCov    = here > 0.5 ? covF : covW;
  vec3  botShade  = here > 0.5 ? weftShade : warpShade;

  col = mix(col, botShade, botCov);
  alpha = alpha + botCov * (1.0 - alpha);
  col = mix(col, topShade, topCov);
  alpha = alpha + topCov * (1.0 - alpha);

  // --- 8. level of detail --------------------------------------------------
  // Zoomed out far enough that a thread is thinner than a pixel, per-pixel
  // shading is not just wasted, it ALIASES: you get moire instead of cloth.
  // Fade to the average colour of the weave, weighted by how much of the face
  // each yarn system actually occupies.
  float threadPx = min(uWarpSpacing, uWeftSpacing) / uMmPerPixel;
  float lod = 1.0 - smoothstep(1.2, 3.0, threadPx);   // 1 = far away, 0 = close
  if (lod > 0.001) {
    // Face-average over the weave repeat is expensive to do properly here; the
    // crossing state at this texel is an unbiased sample of it, and averaging
    // over the pixel footprint is what fwidth already gives us.
    vec3 flat_ = mix(fCol.rgb, wCol.rgb, here);
    vec3 avg = mix(flat_, 0.5 * (wCol.rgb + fCol.rgb), 0.5);
    float cover = clamp(rw + rf - rw * rf, 0.0, 1.0);
    col = mix(col, mix(uGround.rgb, avg, cover), lod);
    alpha = mix(alpha, mix(uGround.a, 1.0, cover), lod);
  }

  // --- 9. overlays ---------------------------------------------------------
  // Lines are drawn one PIXEL wide, not one millimetre wide: a guide that
  // thickens as you zoom in stops being a guide and starts being a stripe.
  float pxW = fwidth(ei); // one pixel, measured in thread-widths
  float pxH = fwidth(pj);

  if (uShowGrid == 1) {
    // The gap between threads, in thread units. Fades out when the threads get
    // too small to sit lines between -- otherwise the grid becomes solid ink.
    float gx = min(fe, 1.0 - fe) / pxW;
    float gy = min(fp, 1.0 - fp) / pxH;
    float line = 1.0 - smoothstep(0.0, 1.0, min(gx, gy));

    float visible = smoothstep(3.0, 8.0, min(1.0/pxW, 1.0/pxH)); // px per thread
    col = mix(col, vec3(0.55, 0.58, 0.65), line * 0.35 * visible);
    alpha = max(alpha, line * 0.35 * visible);
  }

  if (uShowRepeat == 1) {
    // Where the FABRIC repeat starts over -- which is not the weave repeat when
    // a colour repeat extends it. This is the boundary a designer actually needs
    // to see, because it is the tile that will be printed and matched.
    float re = mod(ei, float(uFabricRepeat.x));
    float rp = mod(pj, float(uFabricRepeat.y));
    float ex = min(re, float(uFabricRepeat.x) - re) / pxW;
    float ey = min(rp, float(uFabricRepeat.y) - rp) / pxH;

    float edge = 1.0 - smoothstep(0.0, 1.5, min(ex, ey));
    col = mix(col, vec3(0.79, 0.64, 0.15), edge * 0.9); // the accent gold
    alpha = max(alpha, edge * 0.9);
  }

  fragColor = vec4(col, alpha);
}
`;

export const FABRIC_VERT = /* glsl */ `#version 300 es
precision highp float;

/**
 * One fullscreen triangle. There is no fabric geometry -- there is nothing to
 * tessellate, so there is nothing to rebuild when the weave or the zoom change.
 */
void main() {
  vec2 p = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  gl_Position = vec4(p, 0.0, 1.0);
}
`;
