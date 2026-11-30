import "server-only";
import type { AssessmentSkill, FormId } from "@/lib/assessment/blueprint";
import { formatEquation, type Difficulty, type Equation } from "@/lib/math/spldv";
import type { Question, Topic } from "@/lib/questions/types";

/**
 * BANK SOAL PRETEST / POSTTEST LITERASI MATEMATIS SPLDV — HANYA DI SERVER (`server-only`).
 *
 * Setiap formulir berisi 4 cerita kontekstual; tiap cerita memiliki 3 butir sesuai proses literasi matematis
 * (kerangka PISA): MERUMUSKAN (cerita → model), MENGGUNAKAN (menyelesaikan), MENAFSIRKAN (kesimpulan dalam konteks).
 *
 * Formulir A dan B setara: urutan proses, tipe jawaban, tingkat kesulitan, posisi kunci, dan koefisien model sama;
 * konteks dan penyelesaiannya berbeda. Kesetaraan dan kebenaran kunci diuji di `tests/assessment.test.ts`.
 * Cerita TIDAK memakai soal Asisten Belajar, Latihan, Mini Quiz, maupun Evaluasi Akhir.
 */
export interface AssessmentItem extends Question {
  slot: number;
  skill: AssessmentSkill;
  form: FormId;
}

const eq = (a: number, b: number, c: number): Equation => ({ a, b, c });
const model = (e1: Equation, e2: Equation) => `${formatEquation(e1)} dan ${formatEquation(e2)}`;
const rp = (thousand: number) => `Rp${thousand.toLocaleString("id-ID")}.000`;

type Opt = { id: string; text: string };
/** Menempatkan jawaban benar pada posisi `pos` (0–3); id opsi a–d mengikuti urutan. */
function place(correct: string, wrongs: [string, string, string], pos: number): { options: Opt[]; answer: string } {
  const texts = [...wrongs];
  texts.splice(pos, 0, correct);
  return { options: texts.map((text, i) => ({ id: "abcd"[i], text })), answer: "abcd"[pos] };
}

type Interpretation =
  | { type: "mcq"; prompt: string; correct: string; wrongs: [string, string, string]; explanation: string[] }
  | { type: "number"; prompt: string; answer: number; explanation: string[] }
  | { type: "tf"; prompt: string; answer: boolean; explanation: string[] };

export interface Story {
  text: string;
  /** Nama dua benda; x = harga benda pertama, y = harga benda kedua (ribu rupiah). */
  items: [string, string];
  e1: Equation;
  e2: Equation;
  x: number;
  y: number;
  /** Pembelian pada butir menafsirkan: banyak benda pertama dan kedua. */
  buy: [number, number];
  interpret: Interpretation;
}

const DIFFICULTY: Difficulty[] = ["mudah", "sedang", "sedang", "sulit"];
const TOPIC: Record<AssessmentSkill, Topic> = { merumuskan: "m3", menggunakan: "m5", menafsirkan: "m7" };
/** Posisi kunci pilihan ganda butir merumuskan per cerita (sama pada A dan B). */
const MODEL_KEY = [1, 3, 0, 2];

function build(form: FormId, stories: Story[]): AssessmentItem[] {
  return stories.flatMap((s, i) => {
    const slot = i * 3;
    const base = (offset: number, skill: AssessmentSkill) => ({
      id: `lit-${form}-${String(slot + offset).padStart(2, "0")}`,
      slot: slot + offset,
      skill,
      form,
      topic: TOPIC[skill],
      difficulty: DIFFICULTY[i],
      story: `Cerita ${i + 1}. ${s.text}`,
      verify: { kind: "solution" as const, e1: s.e1, e2: s.e2, x: s.x, y: s.y },
    });
    const [p, q] = s.items;
    const { e1, e2 } = s;
    const formulate: AssessmentItem = {
      ...base(1, "merumuskan"),
      type: "mcq",
      format: "model",
      prompt: `Misalkan x = harga ${p} dan y = harga ${q} (dalam ribu rupiah). Model matematika yang sesuai dengan cerita adalah ...`,
      ...place(model(e1, e2), [model(eq(e1.b, e1.a, e1.c), eq(e2.b, e2.a, e2.c)), model(eq(e1.a, e1.b, e2.c), eq(e2.a, e2.b, e1.c)), `${e1.a + e1.b}x = ${e1.c} dan ${e2.a + e2.b}y = ${e2.c}`], MODEL_KEY[i]),
      explanation: ["Setiap kejadian pembelian menjadi satu persamaan: banyak benda pertama × x + banyak benda kedua × y = total harga."],
    };
    const employ: AssessmentItem = {
      ...base(2, "menggunakan"),
      type: "pair",
      format: "cerita",
      prompt: `Berapa harga ${p} dan harga ${q}? Tulis dalam ribu rupiah.`,
      pairLabels: [p, q],
      answer: `${s.x},${s.y}`,
      explanation: ["Eliminasi salah satu variabel, lalu substitusikan untuk memperoleh variabel lainnya."],
    };
    const t = s.interpret;
    const interpretBase = { ...base(3, "menafsirkan"), format: "cerita" as const, prompt: t.prompt, explanation: t.explanation };
    const interpret: AssessmentItem =
      t.type === "mcq"
        ? { ...interpretBase, type: "mcq", ...place(t.correct, t.wrongs, i === 0 ? 2 : 0) }
        : { ...interpretBase, type: t.type, answer: String(t.answer) };
    return [formulate, employ, interpret];
  });
}

export const STORIES: Record<FormId, Story[]> = {
  A: [
    {
      text: `Di koperasi sekolah, Lina membeli 3 buku tulis dan 1 pulpen seharga ${rp(14)}. Raka membeli 1 buku tulis dan 1 pulpen seharga ${rp(6)}.`,
      items: ["buku tulis", "pulpen"],
      e1: eq(3, 1, 14), e2: eq(1, 1, 6), x: 4, y: 2, buy: [5, 3],
      interpret: {
        type: "mcq",
        prompt: `Dina memiliki uang ${rp(25)} dan ingin membeli 5 buku tulis serta 3 pulpen. Kesimpulan yang tepat adalah ...`,
        correct: `Uangnya tidak cukup, kurang ${rp(1)}`,
        wrongs: [`Uangnya cukup, tersisa ${rp(1)}`, "Uangnya pas, tidak ada sisa", `Uangnya tidak cukup, kurang ${rp(7)}`],
        explanation: ["Biaya = 5(4) + 3(2) = 26 ribu, lebih besar dari 25 ribu."],
      },
    },
    {
      text: `Tiket pentas seni: keluarga Andi membayar ${rp(95)} untuk 2 tiket dewasa dan 3 tiket pelajar. Keluarga Bayu membayar ${rp(115)} untuk 4 tiket dewasa dan 1 tiket pelajar.`,
      items: ["tiket dewasa", "tiket pelajar"],
      e1: eq(2, 3, 95), e2: eq(4, 1, 115), x: 25, y: 15, buy: [3, 4],
      interpret: {
        type: "number",
        prompt: `Keluarga Citra membeli 3 tiket dewasa dan 4 tiket pelajar, lalu membayar dengan uang ${rp(150)}. Berapa uang kembaliannya? Tulis dalam ribu rupiah.`,
        answer: 15,
        explanation: ["Biaya = 3(25) + 4(15) = 135 ribu; kembalian 150 − 135 = 15 ribu."],
      },
    },
    {
      text: `Di sebuah kios buah, Ibu Sari membayar ${rp(96)} untuk 3 kg jeruk dan 2 kg apel. Ibu Wati membayar ${rp(119)} untuk 2 kg jeruk dan 5 kg apel.`,
      items: ["1 kg jeruk", "1 kg apel"],
      e1: eq(3, 2, 96), e2: eq(2, 5, 119), x: 22, y: 15, buy: [2, 4],
      interpret: {
        type: "tf",
        prompt: `Pernyataan: "Uang ${rp(100)} cukup untuk membeli 2 kg jeruk dan 4 kg apel di kios itu."`,
        answer: false,
        explanation: ["Biaya = 2(22) + 4(15) = 104 ribu, lebih besar dari 100 ribu."],
      },
    },
    {
      text: `Toko sablon mencatat dua pesanan: 5 kaus dan 3 topi seharga ${rp(275)}; 3 kaus dan 4 topi seharga ${rp(220)}.`,
      items: ["1 kaus", "1 topi"],
      e1: eq(5, 3, 275), e2: eq(3, 4, 220), x: 40, y: 25, buy: [10, 10],
      interpret: {
        type: "mcq",
        prompt: `Panitia membutuhkan 10 kaus dan 10 topi. Toko lain menawarkan paket 10 kaus dan 10 topi seharga ${rp(620)}. Pilihan yang lebih hemat adalah ...`,
        correct: `Paket toko lain, hemat ${rp(30)}`,
        wrongs: [`Toko sablon pertama, hemat ${rp(30)}`, `Paket toko lain, hemat ${rp(345)}`, "Keduanya sama mahal"],
        explanation: ["Di toko pertama: 10(40) + 10(25) = 650 ribu; paket 620 ribu lebih murah 30 ribu."],
      },
    },
  ],
  B: [
    {
      text: `Di toko kue, Maya membeli 3 donat dan 1 susu kotak seharga ${rp(17)}. Tono membeli 1 donat dan 1 susu kotak seharga ${rp(7)}.`,
      items: ["donat", "susu kotak"],
      e1: eq(3, 1, 17), e2: eq(1, 1, 7), x: 5, y: 2, buy: [5, 4],
      interpret: {
        type: "mcq",
        prompt: `Gilang memiliki uang ${rp(32)} dan ingin membeli 5 donat serta 4 susu kotak. Kesimpulan yang tepat adalah ...`,
        correct: `Uangnya tidak cukup, kurang ${rp(1)}`,
        wrongs: [`Uangnya cukup, tersisa ${rp(1)}`, "Uangnya pas, tidak ada sisa", `Uangnya tidak cukup, kurang ${rp(8)}`],
        explanation: ["Biaya = 5(5) + 4(2) = 33 ribu, lebih besar dari 32 ribu."],
      },
    },
    {
      text: `Tiket museum: rombongan Dewi membayar ${rp(120)} untuk 2 tiket dewasa dan 3 tiket pelajar. Rombongan Eko membayar ${rp(140)} untuk 4 tiket dewasa dan 1 tiket pelajar.`,
      items: ["tiket dewasa", "tiket pelajar"],
      e1: eq(2, 3, 120), e2: eq(4, 1, 140), x: 30, y: 20, buy: [3, 4],
      interpret: {
        type: "number",
        prompt: `Rombongan Fajar membeli 3 tiket dewasa dan 4 tiket pelajar, lalu membayar dengan uang ${rp(200)}. Berapa uang kembaliannya? Tulis dalam ribu rupiah.`,
        answer: 30,
        explanation: ["Biaya = 3(30) + 4(20) = 170 ribu; kembalian 200 − 170 = 30 ribu."],
      },
    },
    {
      text: `Di sebuah warung, Pak Hadi membayar ${rp(82)} untuk 3 kg telur dan 2 kg gula. Pak Joni membayar ${rp(106)} untuk 2 kg telur dan 5 kg gula.`,
      items: ["1 kg telur", "1 kg gula"],
      e1: eq(3, 2, 82), e2: eq(2, 5, 106), x: 18, y: 14, buy: [2, 4],
      interpret: {
        type: "tf",
        prompt: `Pernyataan: "Uang ${rp(90)} cukup untuk membeli 2 kg telur dan 4 kg gula di warung itu."`,
        answer: false,
        explanation: ["Biaya = 2(18) + 4(14) = 92 ribu, lebih besar dari 90 ribu."],
      },
    },
    {
      text: `Toko suvenir mencatat dua pesanan: 5 tas dan 3 gantungan kunci seharga ${rp(235)}; 3 tas dan 4 gantungan kunci seharga ${rp(185)}.`,
      items: ["1 tas", "1 gantungan kunci"],
      e1: eq(5, 3, 235), e2: eq(3, 4, 185), x: 35, y: 20, buy: [10, 10],
      interpret: {
        type: "mcq",
        prompt: `Panitia membutuhkan 10 tas dan 10 gantungan kunci. Toko lain menawarkan paket 10 tas dan 10 gantungan kunci seharga ${rp(520)}. Pilihan yang lebih hemat adalah ...`,
        correct: `Paket toko lain, hemat ${rp(30)}`,
        wrongs: [`Toko suvenir pertama, hemat ${rp(30)}`, `Paket toko lain, hemat ${rp(285)}`, "Keduanya sama mahal"],
        explanation: ["Di toko pertama: 10(35) + 10(20) = 550 ribu; paket 520 ribu lebih murah 30 ribu."],
      },
    },
  ],
};

export const ASSESSMENT_FORMS: Record<FormId, AssessmentItem[]> = { A: build("A", STORIES.A), B: build("B", STORIES.B) };
