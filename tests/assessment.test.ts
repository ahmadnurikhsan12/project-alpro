import { describe, expect, it } from "vitest";
import { ASSESSMENT_SKILLS, FORMS, ITEMS_PER_FORM, SKILL_ITEM_COUNT, formsFor, scoreOf } from "@/lib/assessment/blueprint";
import { checkChar, generateParticipantCode, normalizeCode, normalizeCohort, validateParticipantCode } from "@/lib/assessment/participant";
import { frac } from "@/lib/math/fraction";
import { easiestVariable, formatEquation, planElimination, satisfies, solveSystem, seededRng } from "@/lib/math/spldv";
import { LESSONS } from "@/content/lessons";
import { PRACTICE_QUESTIONS } from "@/content/practice";
import { gradeAnswer } from "@/lib/questions/grade";
import { EVALUATION_QUESTIONS } from "@/server/evaluation-bank";
import { ASSESSMENT_FORMS, STORIES } from "@/server/assessment-bank";
import { PROBLEMS } from "@/server/asisten/problems";
import { gradeAssessment, publicAssessmentItems } from "@/server/assessment";

const A = ASSESSMENT_FORMS.A;
const B = ASSESSMENT_FORMS.B;

describe("kesetaraan formulir A dan B", () => {
  it("masing-masing 12 butir: 4 cerita x 3 proses literasi (4 butir per proses)", () => {
    for (const items of [A, B]) {
      expect(items).toHaveLength(ITEMS_PER_FORM);
      for (const s of ASSESSMENT_SKILLS) expect(items.filter((q) => q.skill === s)).toHaveLength(SKILL_ITEM_COUNT);
      // tiap cerita berurutan merumuskan -> menggunakan -> menafsirkan dan memuat cerita yang sama
      for (let k = 0; k < 12; k += 3) {
        expect(items.slice(k, k + 3).map((q) => q.skill)).toEqual([...ASSESSMENT_SKILLS]);
        expect(new Set(items.slice(k, k + 3).map((q) => q.story)).size).toBe(1);
      }
      expect(new Set(items.map((q) => q.story)).size).toBe(4);
    }
  });

  it("butir bernomor sama setara: kompetensi, tipe, tingkat, format, topik, dan posisi kunci", () => {
    A.forEach((a, i) => {
      const b = B[i];
      expect(b.slot, `slot ${i + 1}`).toBe(a.slot);
      expect(b.skill).toBe(a.skill);
      expect(b.type).toBe(a.type);
      expect(b.difficulty).toBe(a.difficulty);
      expect(b.format).toBe(a.format);
      expect(b.topic).toBe(a.topic);
      if (a.type === "mcq") expect(b.answer, `posisi kunci slot ${a.slot}`).toBe(a.answer);
      if (a.type === "tf") expect(b.answer, `kunci B/S slot ${a.slot}`).toBe(a.answer);
    });
  });

  it("komposisi tingkat kesulitan dan tipe jawaban identik", () => {
    const tally = (xs: string[]) => xs.sort().join(",");
    expect(tally(A.map((q) => q.difficulty))).toBe(tally(B.map((q) => q.difficulty)));
    expect(tally(A.map((q) => q.type))).toBe(tally(B.map((q) => q.type)));
  });

  it("struktur penyelesaian setara per cerita: koefisien model, operasi, beban pengali, dan besar angka", () => {
    STORIES.A.forEach((a, i) => {
      const b = STORIES.B[i];
      expect([b.e1.a, b.e1.b, b.e2.a, b.e2.b], `cerita ${i + 1}`).toEqual([a.e1.a, a.e1.b, a.e2.a, a.e2.b]);
      const pa = planElimination(a.e1, a.e2, easiestVariable(a.e1, a.e2))!;
      const pb = planElimination(b.e1, b.e2, easiestVariable(b.e1, b.e2))!;
      expect(pb.operation).toBe(pa.operation);
      expect(pb.m1 * pb.m2).toBe(pa.m1 * pa.m2);
      expect(b.interpret.type).toBe(a.interpret.type);
      if (a.interpret.type === "tf" && b.interpret.type === "tf") expect(b.interpret.answer).toBe(a.interpret.answer);
      const mag = (s: typeof a) => Math.max(s.e1.c, s.e2.c);
      expect(mag(b) / mag(a), `cerita ${i + 1}: besar angka`).toBeGreaterThan(0.5);
      expect(mag(b) / mag(a), `cerita ${i + 1}: besar angka`).toBeLessThan(2);
    });
  });

  it("bukan mengulang soal: tidak ada butir yang sama antara A dan B, maupun dengan bank lain", () => {
    const text = (q: (typeof A)[number]) => [q.story ?? "", q.prompt].join("|");
    const own = new Set([...A, ...B].map(text));
    expect(own.size).toBe(A.length + B.length);
    const others = new Set<string>();
    const add = (q: { prompt: string; context?: string[] }) => others.add([q.prompt, ...(q.context ?? [])].join("|"));
    PRACTICE_QUESTIONS.forEach(add);
    LESSONS.flatMap((l) => l.quiz).forEach(add);
    EVALUATION_QUESTIONS.forEach(add);
    for (const t of own) expect(others.has(t), t).toBe(false);
    // sistem persamaan tidak dipakai ulang pada bank latihan
    const key = (v: { e1: { a: number; b: number; c: number }; e2: { a: number; b: number; c: number } }) => JSON.stringify([v.e1, v.e2]);
    const practiceSystems = new Set(PRACTICE_QUESTIONS.flatMap((q) => (q.verify ? [key(q.verify)] : [])));
    for (const q of [...A, ...B]) if (q.verify) expect(practiceSystems.has(key(q.verify)), q.id).toBe(false);
    // tidak sama dengan soal Asisten Belajar (siswa pengguna aplikasi tidak boleh diuntungkan)
    const asisten = new Set(PROBLEMS.map((p) => key({ e1: p.eq1, e2: p.eq2 })));
    for (const q of [...A, ...B]) if (q.verify) expect(asisten.has(key(q.verify)), q.id).toBe(false);
    // A dan B tidak memakai sistem yang sama
    const aSystems = new Set(A.flatMap((q) => (q.verify ? [key(q.verify)] : [])));
    for (const q of B) if (q.verify) expect(aSystems.has(key(q.verify)), q.id).toBe(false);
  });
});

describe("kebenaran kunci", () => {
  for (const q of [...A, ...B]) {
    it(`${q.id}: kunci benar secara matematis dan bentuk soal valid`, () => {
      expect(gradeAnswer(q, q.answer)).toBe(true);
      expect(q.explanation.length).toBeGreaterThan(0);
      if (q.type === "mcq") {
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options!.map((o) => o.text)).size).toBe(4);
        expect(q.options!.some((o) => o.id === q.answer)).toBe(true);
      }
      const v = q.verify;
      if (v?.kind === "solution") {
        expect(solveSystem(v.e1, v.e2)).toEqual({ kind: "unique", x: frac(v.x), y: frac(v.y) });
        if (q.type === "pair") expect(q.answer).toBe(`${v.x},${v.y}`);
      }
      if (v?.kind === "pairCheck") {
        const ok = satisfies(v.e1, frac(v.x), frac(v.y)) && satisfies(v.e2, frac(v.x), frac(v.y));
        expect(String(ok)).toBe(q.answer);
      }
    });
  }

  it("cerita konsisten: angka pada cerita sama dengan model, dan kesimpulan butir menafsirkan benar", () => {
    for (const f of FORMS) {
      STORIES[f].forEach((s, i) => {
        const text = s.text.replace(/\./g, "");
        for (const e of [s.e1, s.e2]) {
          for (const n of [e.a, e.b]) if (n !== 1) expect(text, `${f}${i + 1}`).toContain(String(n));
          expect(text).toContain(`Rp${e.c}000`);
          expect(e.a * s.x + e.b * s.y).toBe(e.c);
        }
        const cost = s.buy[0] * s.x + s.buy[1] * s.y;
        const t = s.interpret;
        const money = Number(/Rp(\d+)000/.exec(t.prompt.replace(/\./g, ""))![1]);
        if (t.type === "number") expect(t.answer).toBe(money - cost);
        if (t.type === "tf") expect(t.answer).toBe(money >= cost);
        if (t.type === "mcq") {
          // cerita 1: uang vs biaya; cerita 4: paket vs toko pertama
          expect(t.correct.replace(/\./g, ""), `${f}${i + 1}: selisih`).toContain(`Rp${Math.abs(money - cost)}000`);
          expect(cost, `${f}${i + 1}`).toBeGreaterThan(money);
          expect(t.correct).toMatch(i === 0 ? /tidak cukup, kurang/ : /Paket toko lain, hemat/);
        }
      });
    }
  });

  it("kunci merumuskan menunjuk model yang benar", () => {
    for (const f of FORMS) {
      ASSESSMENT_FORMS[f]
        .filter((q) => q.skill === "merumuskan")
        .forEach((q, i) => {
          const s = STORIES[f][i];
          expect(q.options!.find((o) => o.id === q.answer)!.text).toBe(`${formatEquation(s.e1)} dan ${formatEquation(s.e2)}`);
        });
    }
  });
});

describe("penilaian", () => {
  const perfect = (form: "A" | "B") => Object.fromEntries(ASSESSMENT_FORMS[form].map((q) => [q.id, q.answer]));

  it("semua benar = 100; semua kosong = 0 dan dicatat tidak dijawab", () => {
    for (const f of FORMS) {
      const r = gradeAssessment(f, perfect(f));
      expect(r).toMatchObject({ correct: 12, total: 12, score: 100 });
      expect(r.items.every((i) => i.correct === 1 && i.answered === 1)).toBe(true);
      const empty = gradeAssessment(f, {});
      expect(empty).toMatchObject({ correct: 0, total: 12, score: 0 });
      expect(empty.items.every((i) => i.answered === 0)).toBe(true);
    }
  });

  it("per proses literasi dan tanpa nilai parsial/pengurangan", () => {
    const answers = perfect("A");
    answers["lit-A-01"] = "a"; // salah (merumuskan)
    answers["lit-A-02"] = "1,1"; // salah (menggunakan)
    delete answers["lit-A-12"]; // kosong (menafsirkan)
    const r = gradeAssessment("A", answers);
    expect(r.correct).toBe(9);
    expect(r.score).toBe(75);
    expect(r.bySkill.merumuskan).toEqual({ correct: 3, total: 4 });
    expect(r.bySkill.menggunakan).toEqual({ correct: 3, total: 4 });
    expect(r.bySkill.menafsirkan).toEqual({ correct: 3, total: 4 });
    expect(r.items.find((i) => i.id === "lit-A-12")).toMatchObject({ correct: 0, answered: 0 });
  });

  it("pecahan setara diterima pada isian; pasangan harus tepat", () => {
    const r = gradeAssessment("A", { ...perfect("A"), "lit-A-06": "30/2", "lit-A-02": "2,4" });
    expect(r.items.find((i) => i.id === "lit-A-06")!.correct).toBe(1);
    expect(r.items.find((i) => i.id === "lit-A-02")!.correct).toBe(0);
  });

  it("skor dibulatkan konsisten; id butir dari formulir lain diabaikan", () => {
    expect(scoreOf(7, 12)).toBe(58);
    expect(scoreOf(5, 12)).toBe(42);
    expect(gradeAssessment("A", perfect("B")).correct).toBe(0);
  });

  it("butir publik tidak memuat kunci, pembahasan, verifikasi, atau metadata kompetensi", () => {
    for (const f of FORMS) {
      const pub = publicAssessmentItems(f);
      expect(pub).toHaveLength(12);
      for (const q of pub) {
        const json = JSON.stringify(q);
        expect(q.story, q.id).toContain("Cerita ");
        for (const field of ["answer", "explanation", "verify", "hints", "skill", "slot"]) expect(json, `${q.id}.${field}`).not.toContain(`"${field}"`);
      }
    }
  });

  it("konsisten pada 200 pengisian acak: nilai selalu 0–100 dan sama jika diulang", () => {
    const rng = seededRng(42);
    for (let i = 0; i < 200; i++) {
      const f = rng() < 0.5 ? "A" : "B";
      const ans: Record<string, string> = {};
      for (const q of ASSESSMENT_FORMS[f]) if (rng() < 0.6) ans[q.id] = rng() < 0.5 ? q.answer : "999";
      const r1 = gradeAssessment(f, ans);
      expect(r1).toEqual(gradeAssessment(f, ans));
      expect(r1.score).toBeGreaterThanOrEqual(0);
      expect(r1.score).toBeLessThanOrEqual(100);
      expect(Object.values(r1.bySkill).reduce((s, v) => s + v.correct, 0)).toBe(r1.correct);
    }
  });
});

describe("pengimbangan formulir & kode peserta", () => {
  it("posttest selalu memakai formulir lain dari pretest, dan deterministik", () => {
    for (const code of ["MQ-ABC234", "KLS1-07", "X1Y", "MQ-ZZZZZ9"]) {
      const f = formsFor(code);
      expect(f.pretest).not.toBe(f.posttest);
      expect(formsFor(code)).toEqual(f);
      expect(formsFor(code.toLowerCase())).toEqual(f);
    }
  });

  it("kedua formulir terbagi kira-kira seimbang pada banyak kode otomatis", () => {
    const rng = seededRng(7);
    let a = 0;
    for (let i = 0; i < 400; i++) if (formsFor(generateParticipantCode(rng)).pretest === "A") a++;
    expect(a).toBeGreaterThan(140);
    expect(a).toBeLessThan(260);
  });

  it("kode otomatis valid, unik hampir pasti, dan tanpa karakter ambigu", () => {
    const rng = seededRng(11);
    const codes = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const c = generateParticipantCode(rng);
      expect(c).toMatch(/^MQ-[A-HJ-KM-NP-Z2-9]{6}$/);
      expect(validateParticipantCode(c)).toEqual({ ok: true, code: c, auto: true });
      codes.add(c);
    }
    expect(codes.size).toBeGreaterThan(495);
  });

  it("salah ketik satu karakter pada kode otomatis terdeteksi", () => {
    const c = generateParticipantCode(seededRng(5));
    const swapped = c.slice(0, 4) + (c[4] === "A" ? "B" : "A") + c.slice(5);
    expect(validateParticipantCode(swapped).ok).toBe(false);
    expect(checkChar("ABCDE")).toHaveLength(1);
  });

  it("kode dari guru: dinormalisasi; yang tidak valid ditolak", () => {
    expect(validateParticipantCode(" kls1 - 07 ")).toEqual({ ok: true, code: "KLS1-07", auto: false });
    expect(validateParticipantCode("ab").ok).toBe(false);
    expect(validateParticipantCode("a".repeat(20)).ok).toBe(false);
    expect(validateParticipantCode("budi!!").ok).toBe(true); // simbol dibuang; aplikasi tidak menilai isi
    expect(normalizeCode("budi!!")).toBe("BUDI");
    expect(normalizeCohort("viii-a-super-panjang")).toBe("VIII-A-S");
  });
});
