import type { GradeSystem } from './types';

export const V_GRADES = ['VB', ...Array.from({ length: 18 }, (_, i) => `V${i}`)];

export const FONT_GRADES = [
  '3', '4', '4+', '5', '5+',
  '6A', '6A+', '6B', '6B+', '6C', '6C+',
  '7A', '7A+', '7B', '7B+', '7C', '7C+',
  '8A', '8A+', '8B', '8B+', '8C', '8C+', '9A',
];

/** Approximate V-scale equivalent of each Font grade, used only to rank grades. */
const FONT_TO_V: Record<string, number> = {
  '3': -1.5, '4': -1, '4+': -0.5, '5': 1, '5+': 2,
  '6A': 3, '6A+': 3.5, '6B': 4, '6B+': 4.5, '6C': 5, '6C+': 5.5,
  '7A': 6, '7A+': 7, '7B': 8, '7B+': 8.5, '7C': 9, '7C+': 10,
  '8A': 11, '8A+': 12, '8B': 13, '8B+': 14, '8C': 15, '8C+': 16, '9A': 17,
};

export function gradesFor(system: GradeSystem): string[] {
  return system === 'font' ? FONT_GRADES : V_GRADES;
}

/** A sortable difficulty number for a grade label; -Infinity if unknown. */
export function gradeScore(grade: string | null): number {
  if (!grade) return -Infinity;
  if (grade === 'VB') return -1;
  const v = /^V(\d{1,2})$/.exec(grade);
  if (v) return Number(v[1]);
  return FONT_TO_V[grade] ?? -Infinity;
}

/** The hardest of the given grades, or null. */
export function hardestGrade(grades: Array<string | null>): string | null {
  let best: string | null = null;
  for (const g of grades) {
    if (g && gradeScore(g) > gradeScore(best)) best = g;
  }
  return best;
}
