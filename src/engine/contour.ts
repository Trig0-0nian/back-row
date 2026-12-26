/** Marching squares. Returns line segments in grid units for one level. */
export function contour(z: ArrayLike<number>, nx: number, ny: number, level: number): Float32Array {
  const seg: number[] = [];
  const at = (i: number, j: number): number => z[j * nx + i];
  const t = (a: number, b: number): number => (level - a) / (b - a);
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c = at(i + 1, j + 1);
      const d = at(i, j + 1);
      const k = (a > level ? 1 : 0) | (b > level ? 2 : 0) | (c > level ? 4 : 0) | (d > level ? 8 : 0);
      if (k === 0 || k === 15) continue;
      const top = (): [number, number] => [i + t(a, b), j];
      const right = (): [number, number] => [i + 1, j + t(b, c)];
      const bottom = (): [number, number] => [i + t(d, c), j + 1];
      const left = (): [number, number] => [i, j + t(a, d)];
      const add = (p: [number, number], q: [number, number]): void => {
        seg.push(p[0], p[1], q[0], q[1]);
      };
      const high = (a + b + c + d) / 4 > level;
      switch (k) {
        case 1: case 14: add(left(), top()); break;
        case 2: case 13: add(top(), right()); break;
        case 3: case 12: add(left(), right()); break;
        case 4: case 11: add(right(), bottom()); break;
        case 6: case 9: add(top(), bottom()); break;
        case 7: case 8: add(left(), bottom()); break;
        case 5: if (high) { add(left(), bottom()); add(top(), right()); } else { add(left(), top()); add(right(), bottom()); } break;
        case 10: if (high) { add(left(), top()); add(right(), bottom()); } else { add(left(), bottom()); add(top(), right()); } break;
      }
    }
  }
  return Float32Array.from(seg);
}
