/**
 * CETAK BIRU PRETEST / POSTTEST (client-safe: tidak memuat soal atau kunci).
 *
 * Mengukur literasi matematis SPLDV. Dua formulir paralel (A dan B): 4 cerita kontekstual x 3 butir
 * (merumuskan, menggunakan, menafsirkan) = 12 butir, 4 butir per proses. Butir bernomor sama pada A dan B
 * setara jenis, tingkat, dan koefisien modelnya; konteks dan penyelesaiannya berbeda.
 *
 * Pengimbangan (counterbalancing): formulir pretest ditentukan dari kode peserta (genap → A, ganjil → B),
 * posttest memakai formulir lainnya. Dengan begitu perbedaan kesulitan A–B tidak tercampur dengan
 * perbedaan pretest–posttest pada tingkat kelompok. Formulir dicatat pada setiap baris CSV.
 */
export const ASSESSMENT_KINDS = ["pretest", "posttest"] as const;
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number];
export const ASSESSMENT_KIND_LABEL: Record<AssessmentKind, string> = { pretest: "Pretest (evaluasi awal)", posttest: "Posttest (evaluasi akhir)" };

export const FORMS = ["A", "B"] as const;
export type FormId = (typeof FORMS)[number];

/** Proses literasi matematis (kerangka PISA) yang diukur tiap butir. */
export const ASSESSMENT_SKILLS = ["merumuskan", "menggunakan", "menafsirkan"] as const;
export type AssessmentSkill = (typeof ASSESSMENT_SKILLS)[number];

export const SKILL_LABEL: Record<AssessmentSkill, string> = {
  merumuskan: "Merumuskan (cerita menjadi model)",
  menggunakan: "Menggunakan (menyelesaikan)",
  menafsirkan: "Menafsirkan (menarik kesimpulan)",
};

export const ITEMS_PER_FORM = 12;
export const SKILL_ITEM_COUNT = 4;
/** Versi instrumen. Hasil dari instrumen lain disimpan sebagai arsip dan tidak dicampur dengan hasil instrumen ini. */
export const ASSESSMENT_INSTRUMENT = "literasi-v1";

/** Menentukan formulir dari kode peserta. Deterministik: perangkat berbeda dengan kode sama → urutan sama. */
export function formsFor(code: string): Record<AssessmentKind, FormId> {
  let sum = 0;
  for (const ch of code.toUpperCase()) sum += ch.charCodeAt(0);
  const pre: FormId = sum % 2 === 0 ? "A" : "B";
  return { pretest: pre, posttest: pre === "A" ? "B" : "A" };
}

/** Rumus penilaian (didokumentasikan): 1 poin per butir benar; tanpa nilai parsial; skor = benar ÷ 12 × 100, dibulatkan. */
export function scoreOf(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}
