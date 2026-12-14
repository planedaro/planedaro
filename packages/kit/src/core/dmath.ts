/**
 * Deterministic math: the same bits in every browser and in Node.
 *
 * JavaScript guarantees exact results only for +, -, *, / and Math.sqrt (IEEE 754). Math.sin,
 * cos, atan2, asin, acos and hypot are "implementation-approximated": two engines may differ in
 * the last bit, and a recipe made from a seed could then differ between devices. These versions
 * use only exact operations (polynomials from fdlibm, the library most engines started from),
 * so they give the same answer everywhere. Accuracy is about 1 ulp, plenty for placement.
 *
 * core/ and mixer/ must use these instead of Math.* (checked by `pnpm check:boundaries`).
 */

const PIO2_HI = 1.5707963267341256; // first 33 bits of pi/2
const PIO2_LO = 6.077100506506192e-11; // pi/2 - PIO2_HI
const INV_PIO2 = 6.366197723675814e-1; // 2/pi

function kernelSin(x: number): number {
  const z = x * x;
  return (
    x +
    x *
      z *
      (-1.6666666666666632e-1 +
        z *
          (8.333333333322489e-3 +
            z *
              (-1.984126982985795e-4 +
                z * (2.7557313707070068e-6 + z * (-2.5050760253406863e-8 + z * 1.58969099521155e-10)))))
  );
}

function kernelCos(x: number): number {
  const z = x * x;
  return (
    1 -
    0.5 * z +
    z *
      z *
      (4.16666666666666e-2 +
        z *
          (-1.388888888887411e-3 +
            z *
              (2.480158728947673e-5 +
                z * (-2.7557314351390663e-7 + z * (2.087572321298175e-9 + z * -1.1359647557788195e-11)))))
  );
}

/** Splits x into n quarter turns and a remainder in [-pi/4, pi/4]. Exact enough for |x| < 1e6. */
function reduce(x: number): [number, number] {
  const n = Math.round(x * INV_PIO2);
  return [n, x - n * PIO2_HI - n * PIO2_LO];
}

export function dsin(x: number): number {
  if (!Number.isFinite(x)) return Number.NaN;
  const [n, r] = reduce(x);
  switch (((n % 4) + 4) % 4) {
    case 0:
      return kernelSin(r);
    case 1:
      return kernelCos(r);
    case 2:
      return -kernelSin(r);
    default:
      return -kernelCos(r);
  }
}

/** Cosine that gives the same bits in every JavaScript engine (use it instead of `Math.cos` in recipe code). */
export function dcos(x: number): number {
  if (!Number.isFinite(x)) return Number.NaN;
  const [n, r] = reduce(x);
  switch (((n % 4) + 4) % 4) {
    case 0:
      return kernelCos(r);
    case 1:
      return -kernelSin(r);
    case 2:
      return -kernelCos(r);
    default:
      return kernelSin(r);
  }
}

const ATAN_HI = [4.636476090008061e-1, 7.853981633974483e-1, 9.827937232473291e-1, 1.5707963267948966];
const ATAN_LO = [
  2.2698777452961687e-17, 3.061616997868383e-17, 1.3903311031230998e-17, 6.123233995736766e-17,
];
const AT = [
  3.333333333333293e-1, -1.9999999999876483e-1, 1.4285714272503466e-1, -1.1111110405462356e-1,
  9.090887133436507e-2, -7.69187620504483e-2, 6.661073137387531e-2, -5.833570133790573e-2,
  4.9768779946159324e-2, -3.6531572744216916e-2, 1.6285820115365782e-2,
];

/** Arctangent that gives the same bits in every engine. */
export function datan(x: number): number {
  if (Number.isNaN(x)) return Number.NaN;
  const sign = x < 0 ? -1 : 1;
  let a = Math.abs(x);
  let id: number;
  if (a < 0.4375) id = -1;
  else if (a < 0.6875) {
    id = 0;
    a = (2 * a - 1) / (2 + a);
  } else if (a < 1.1875) {
    id = 1;
    a = (a - 1) / (a + 1);
  } else if (a < 2.4375) {
    id = 2;
    a = (a - 1.5) / (1 + 1.5 * a);
  } else {
    id = 3;
    a = -1 / a;
  }
  const z = a * a;
  const w = z * z;
  const s1 = z * (AT[0]! + w * (AT[2]! + w * (AT[4]! + w * (AT[6]! + w * (AT[8]! + w * AT[10]!)))));
  const s2 = w * (AT[1]! + w * (AT[3]! + w * (AT[5]! + w * (AT[7]! + w * AT[9]!))));
  if (id < 0) return sign * (a - a * (s1 + s2));
  return sign * (ATAN_HI[id]! - (a * (s1 + s2) - ATAN_LO[id]! - a));
}

/** Two-argument arctangent (angle of the point x, y) that gives the same bits in every engine. */
export function datan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return Number.NaN;
  if (x === 0) return y > 0 ? Math.PI / 2 : y < 0 ? -Math.PI / 2 : 0;
  const t = datan(y / x);
  if (x > 0) return t;
  return y >= 0 ? t + Math.PI : t - Math.PI;
}

/** Arcsine that gives the same bits in every engine; the input is clamped to [-1, 1]. */
export function dasin(x: number): number {
  const c = Math.max(-1, Math.min(1, x));
  // (1 - c)(1 + c) instead of 1 - c²: near ±1 the subtraction would cancel most digits.
  return datan2(c, Math.sqrt((1 - c) * (1 + c)));
}

/** Arccosine that gives the same bits in every engine; the input is clamped to [-1, 1]. */
export function dacos(x: number): number {
  const c = Math.max(-1, Math.min(1, x));
  return datan2(Math.sqrt((1 - c) * (1 + c)), c);
}

/** Length of a vector (Math.sqrt is exact; Math.hypot is not). */
export function dhypot(...v: number[]): number {
  let s = 0;
  for (const x of v) s += x * x;
  return Math.sqrt(s);
}

// ---------------------------------------------------------------------------------------------
// exp, log, pow, cbrt (K6): ports of fdlibm's e_exp.c, e_log.c and s_cbrt.c. Like the functions
// above they use only exact operations, plus reading and writing the two 32-bit halves of a
// double through a DataView with a fixed byte order, so the result is the same in every engine.

const bits = new DataView(new ArrayBuffer(8));
const hiWord = (x: number): number => {
  bits.setFloat64(0, x);
  return bits.getInt32(0);
};
const loWord = (x: number): number => {
  bits.setFloat64(0, x);
  return bits.getUint32(4);
};
const withHi = (x: number, hi: number): number => {
  bits.setFloat64(0, x);
  bits.setInt32(0, hi | 0);
  return bits.getFloat64(0);
};
const fromWords = (hi: number, lo: number): number => {
  bits.setInt32(0, hi | 0);
  bits.setUint32(4, lo >>> 0);
  return bits.getFloat64(0);
};

const LN2_HI = 0.6931471803691238;
const LN2_LO = 1.9082149292705877e-10;
const TWO54 = 1.8014398509481984e16;
const LG = [
  0.6666666666666735, 0.3999999999940942, 0.2857142874366239, 0.22222198432149784, 0.1818357216161805,
  0.15313837699209373, 0.14798198605116586,
];

/** Natural logarithm, deterministic (fdlibm). */
export function dlog(x: number): number {
  let hx = hiWord(x);
  const lx = loWord(x);
  let k = 0;
  if (hx < 0x00100000) {
    if (((hx & 0x7fffffff) | lx) === 0) return -Infinity;
    if (hx < 0) return Number.NaN;
    k -= 54;
    x *= TWO54;
    hx = hiWord(x);
  }
  if (hx >= 0x7ff00000) return x + x;
  k += (hx >> 20) - 1023;
  hx &= 0x000fffff;
  let i = (hx + 0x95f64) & 0x100000;
  x = withHi(x, hx | (i ^ 0x3ff00000));
  k += i >> 20;
  const f = x - 1;
  const dk = k;
  if ((0x000fffff & (2 + hx)) < 3) {
    if (f === 0) return k === 0 ? 0 : dk * LN2_HI + dk * LN2_LO;
    const R = f * f * (0.5 - 0.3333333333333333 * f);
    return k === 0 ? f - R : dk * LN2_HI - (R - dk * LN2_LO - f);
  }
  const s = f / (2 + f);
  const z = s * s;
  i = hx - 0x6147a;
  const w = z * z;
  const j = 0x6b851 - hx;
  const t1 = w * (LG[1]! + w * (LG[3]! + w * LG[5]!));
  const t2 = z * (LG[0]! + w * (LG[2]! + w * (LG[4]! + w * LG[6]!)));
  i |= j;
  const R = t2 + t1;
  if (i > 0) {
    const hfsq = 0.5 * f * f;
    return k === 0 ? f - (hfsq - s * (hfsq + R)) : dk * LN2_HI - (hfsq - (s * (hfsq + R) + dk * LN2_LO) - f);
  }
  return k === 0 ? f - s * (f - R) : dk * LN2_HI - (s * (f - R) - dk * LN2_LO - f);
}

const P = [
  0.16666666666666602, -0.0027777777777015593, 6.613756321437934e-5, -1.6533902205465252e-6,
  4.1381367970572385e-8,
];
const INV_LN2 = 1.4426950408889634;

/** e to the power x, deterministic (fdlibm). */
export function dexp(x: number): number {
  let hx = hiWord(x);
  const xsb = (hx >>> 31) & 1;
  hx &= 0x7fffffff;
  if (hx >= 0x40862e42) {
    if (hx >= 0x7ff00000) {
      if (((hx & 0xfffff) | loWord(x)) !== 0) return x + x;
      return xsb === 0 ? x : 0;
    }
    if (x > 709.782712893384) return Infinity;
    if (x < -745.1332191019411) return 0;
  }
  let hi = 0;
  let lo = 0;
  let k = 0;
  if (hx > 0x3fd62e42) {
    if (hx < 0x3ff0a2b2) {
      hi = x - (xsb === 0 ? LN2_HI : -LN2_HI);
      lo = xsb === 0 ? LN2_LO : -LN2_LO;
      k = 1 - xsb - xsb;
    } else {
      k = Math.trunc(INV_LN2 * x + (xsb === 0 ? 0.5 : -0.5));
      hi = x - k * LN2_HI;
      lo = k * LN2_LO;
    }
    x = hi - lo;
  } else if (hx < 0x3e300000) {
    return 1 + x;
  }
  const t = x * x;
  const c = x - t * (P[0]! + t * (P[1]! + t * (P[2]! + t * (P[3]! + t * P[4]!))));
  if (k === 0) return 1 - ((x * c) / (c - 2) - x);
  const y = 1 - (lo - (x * c) / (2 - c) - hi);
  if (k >= -1021) return withHi(y, hiWord(y) + (k << 20));
  return withHi(y, hiWord(y) + ((k + 1000) << 20)) * 9.332636185032189e-302;
}

/**
 * x to the power y for x >= 0, deterministic. Computed as exp(y · log x): a few ulps less exact
 * than a correctly rounded pow, plenty for colour and shading. For whole powers multiply instead.
 */
export function dpow(x: number, y: number): number {
  if (Number.isNaN(x) || Number.isNaN(y) || x < 0) return Number.NaN;
  if (y === 0) return 1;
  if (x === 0) return y > 0 ? 0 : Infinity;
  if (x === 1) return 1;
  return dexp(y * dlog(x));
}

/** Cube root, deterministic (fdlibm). */
export function dcbrt(x: number): number {
  let hx = hiWord(x);
  const sign = hx & 0x80000000;
  hx ^= sign;
  if (hx >= 0x7ff00000) return x + x;
  if ((hx | loWord(x)) === 0) return x;
  x = withHi(x, hx);
  let t: number;
  if (hx < 0x00100000) {
    t = fromWords(0x43500000, 0) * x;
    t = withHi(t, Math.trunc((hiWord(t) >>> 0) / 3) + 696219795);
  } else {
    t = fromWords(Math.trunc(hx / 3) + 715094163, 0);
  }
  let r = (t * t) / x;
  let s = 0.5428571428571428 + r * t;
  t *= 0.35714285714285715 + 1.6071428571428572 / (s + 1.4142857142857144 + -0.7053061224489796 / s);
  t = fromWords(hiWord(t) + 1, 0);
  s = t * t;
  r = x / s;
  const w = t + t;
  r = (r - t) / (w + r);
  t = t + t * r;
  return sign ? -t : t;
}
