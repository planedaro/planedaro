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

export function datan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return Number.NaN;
  if (x === 0) return y > 0 ? Math.PI / 2 : y < 0 ? -Math.PI / 2 : 0;
  const t = datan(y / x);
  if (x > 0) return t;
  return y >= 0 ? t + Math.PI : t - Math.PI;
}

export function dasin(x: number): number {
  const c = Math.max(-1, Math.min(1, x));
  // (1 - c)(1 + c) instead of 1 - c²: near ±1 the subtraction would cancel most digits.
  return datan2(c, Math.sqrt((1 - c) * (1 + c)));
}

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
