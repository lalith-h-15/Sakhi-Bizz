import "server-only";
import { join } from "node:path";
import PDFDocument from "pdfkit";
import { qrPath } from "../qr";

// Draws A4 pages in Kannada, Hindi and English. pdfkit shapes the letters with the Noto fonts in
// assets/fonts. No single font has all three scripts, so every text is split into parts first.

const FONTS = join(process.cwd(), "assets", "fonts");
type Script = "" | "Kannada" | "Devanagari";
type Weight = 400 | 700;
export const COLORS = { ink: "#17231f", soft: "#475750", leaf: "#14493f", line: "#c9d4cb", ground: "#f3f6f1", red: "#a8281f" };
const PAGE = { width: 595.28, height: 841.89, margin: 44 };
const BOTTOM = PAGE.height - 64;
export const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;

/** The rupee sign is only in the Indian fonts. Letters and digits are only in the Latin one. */
function scriptOf(char: string): Script | null {
  const code = char.codePointAt(0)!;
  if (code >= 0x0c80 && code <= 0x0cff) return "Kannada";
  if ((code >= 0x0900 && code <= 0x097f) || (code >= 0xa8e0 && code <= 0xa8ff)) return "Devanagari";
  if (char === "₹") return "Kannada";
  // Joiners belong to the letters around them.
  return char === "\u200c" || char === "\u200d" ? null : "";
}
export function splitScripts(text: string): { script: Script; text: string }[] {
  const parts: { script: Script; text: string }[] = [];
  for (const char of text) {
    const last = parts.at(-1);
    const script = scriptOf(char) ?? last?.script ?? "";
    if (last && last.script === script) last.text += char;
    else parts.push({ script, text: char });
  }
  return parts;
}

export type Style = { size?: number; weight?: Weight; color?: string; align?: "left" | "right" };
export type Column = { title: string; width: number; align?: "left" | "right" };

export class Pdf {
  readonly #doc = new PDFDocument({ size: "A4", margin: PAGE.margin, bufferPages: true, autoFirstPage: true, info: { Title: "SakhiBiz", Creator: "SakhiBiz" } });
  readonly #chunks: Buffer[] = [];
  readonly #done: Promise<Buffer>;
  y = PAGE.margin;

  constructor() {
    for (const script of ["", "Kannada", "Devanagari"]) {
      for (const weight of [400, 700]) this.#doc.registerFont(`${script}${weight}`, join(FONTS, `NotoSans${script}-${weight}.ttf`));
    }
    this.#doc.on("data", (chunk: Buffer) => this.#chunks.push(chunk));
    this.#done = new Promise((resolve, reject) => {
      this.#doc.on("end", () => resolve(Buffer.concat(this.#chunks)));
      this.#doc.on("error", reject);
    });
  }

  #width(text: string, size: number, weight: Weight): number {
    return splitScripts(text).reduce((sum, part) => sum + this.#doc.font(`${part.script}${weight}`).fontSize(size).widthOfString(part.text), 0);
  }

  /** Lines that fit. A single word that is too long is cut into pieces. */
  #lines(text: string, width: number, size: number, weight: Weight): string[] {
    const lines: string[] = [];
    let line = "";
    for (const word of text.replace(/\s+/g, " ").trim().split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (this.#width(longer, size, weight) <= width) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      while (this.#width(line, size, weight) > width) {
        const letters = [...new Intl.Segmenter("kn", { granularity: "grapheme" }).segment(line)].map(({ segment }) => segment);
        let fits = letters.length - 1;
        while (fits > 1 && this.#width(letters.slice(0, fits).join(""), size, weight) > width) fits--;
        if (fits < 1) break;
        lines.push(letters.slice(0, fits).join(""));
        line = letters.slice(fits).join("");
      }
    }
    return [...lines, line];
  }

  #draw(line: string, x: number, y: number, size: number, weight: Weight, color: string) {
    // All parts stand on one base line, although the fonts have different heights.
    let at = x;
    for (const part of splitScripts(line)) {
      this.#doc.font(`${part.script}${weight}`).fontSize(size).fillColor(color);
      this.#doc.text(part.text, at, y + size, { lineBreak: false, baseline: "alphabetic" });
      at += this.#doc.widthOfString(part.text);
    }
  }

  /** Writes a text at a place and returns how high it became. */
  textAt(text: string, x: number, y: number, width: number, { size = 10, weight = 400, color = COLORS.ink, align = "left" }: Style = {}): number {
    const lines = this.#lines(text, width, size, weight);
    const step = size * 1.55;
    lines.forEach((line, n) => this.#draw(line, align === "right" ? x + width - this.#width(line, size, weight) : x, y + n * step, size, weight, color));
    return lines.length * step;
  }

  room(height: number) {
    if (this.y + height <= BOTTOM) return;
    this.#doc.addPage();
    this.y = PAGE.margin;
  }
  gap(height: number) {
    this.y += height;
  }
  text(text: string, style: Style = {}) {
    const size = style.size ?? 10;
    this.room(size * 1.55 * this.#lines(text, CONTENT_WIDTH, size, style.weight ?? 400).length);
    this.y += this.textAt(text, PAGE.margin, this.y, CONTENT_WIDTH, style);
  }
  rule() {
    this.#doc.moveTo(PAGE.margin, this.y).lineTo(PAGE.width - PAGE.margin, this.y).lineWidth(0.7).strokeColor(COLORS.line).stroke();
    this.y += 6;
  }

  header(title: string, lines: string[]) {
    this.#doc.rect(0, 0, PAGE.width, 74).fill(COLORS.leaf);
    this.textAt("SakhiBiz", PAGE.margin, 24, 180, { size: 20, weight: 700, color: "#ffffff" });
    this.textAt(title, PAGE.margin + 180, 28, CONTENT_WIDTH - 180, { size: 14, weight: 700, color: "#ffffff", align: "right" });
    this.y = 92;
    for (const line of lines) this.text(line, { size: 11, color: COLORS.soft });
    this.gap(8);
  }

  /** A mark that cannot be overlooked, for made-up records. */
  stamp(text: string) {
    this.#doc.rect(PAGE.margin, this.y, CONTENT_WIDTH, 26).fill("#fbf1d9");
    this.textAt(text, PAGE.margin + 8, this.y + 5, CONTENT_WIDTH - 16, { size: 11, weight: 700, color: COLORS.red });
    this.y += 34;
  }

  /** A code to scan on the left, and lines of text beside it. */
  code(address: string, lines: string[]) {
    const size = 132;
    this.room(size + 12);
    const top = this.y;
    const { count, path } = qrPath(address);
    this.#doc.save().translate(PAGE.margin, top).scale(size / count).path(path).fill(COLORS.ink).restore();
    let y = top;
    for (const line of lines) y += this.textAt(line, PAGE.margin + size + 16, y, CONTENT_WIDTH - size - 16, { size: 8.5 });
    this.y = Math.max(top + size, y) + 8;
  }
  attach(name: string, text: string) {
    this.#doc.file(Buffer.from(text, "utf8"), { name, type: "application/json" });
  }

  /** Name on the left, value on the right. */
  facts(rows: { name: string; value: string; help?: string; strong?: boolean }[]) {
    for (const row of rows) {
      const size = row.strong ? 13 : 10.5;
      this.room(size * 1.55 * 2 + 8);
      const half = CONTENT_WIDTH * 0.58;
      const left = this.textAt(row.name, PAGE.margin, this.y, half, { size, weight: row.strong ? 700 : 400 });
      const right = this.textAt(row.value, PAGE.margin + half, this.y, CONTENT_WIDTH - half, { size, weight: 700, align: "right" });
      this.y += Math.max(left, right);
      if (row.help) this.y += this.textAt(row.help, PAGE.margin, this.y, CONTENT_WIDTH, { size: 8.5, color: COLORS.soft });
      this.gap(3);
      this.rule();
    }
  }

  heading(text: string) {
    this.room(60);
    this.gap(10);
    this.text(text, { size: 13, weight: 700, color: COLORS.leaf });
    this.gap(3);
  }

  table(columns: Column[], rows: string[][]) {
    const pad = 4;
    const drawRow = (cells: string[], head: boolean) => {
      const size = head ? 8.5 : 9;
      const weight = head ? 700 : 400;
      const height = Math.max(...cells.map((cell, n) => this.#lines(cell, columns[n]!.width - pad * 2, size, weight).length)) * size * 1.55 + 6;
      if (!head && this.y + height > BOTTOM) {
        this.#doc.addPage();
        this.y = PAGE.margin;
        drawRow(columns.map(({ title }) => title), true);
      }
      if (head) this.#doc.rect(PAGE.margin, this.y - 2, CONTENT_WIDTH, height).fill(COLORS.ground);
      let x = PAGE.margin;
      cells.forEach((cell, n) => {
        const column = columns[n]!;
        this.textAt(cell, x + pad, this.y, column.width - pad * 2, { size, weight, align: column.align ?? "left", color: head ? COLORS.soft : COLORS.ink });
        x += column.width;
      });
      this.y += height;
      this.#doc.moveTo(PAGE.margin, this.y - 3).lineTo(PAGE.width - PAGE.margin, this.y - 3).lineWidth(0.4).strokeColor(COLORS.line).stroke();
    };
    this.room(50);
    drawRow(columns.map(({ title }) => title), true);
    for (const row of rows) drawRow(row, false);
    this.gap(6);
  }

  /** Puts the note and the page number on every page. */
  finish(note: string, pageText: (n: number, total: number) => string): Promise<Buffer> {
    const { count } = this.#doc.bufferedPageRange();
    for (let n = 0; n < count; n++) {
      this.#doc.switchToPage(n);
      // Below the margin pdfkit would otherwise start another page.
      this.#doc.page.margins.bottom = 0;
      this.textAt(note, PAGE.margin, PAGE.height - 50, CONTENT_WIDTH - 90, { size: 7.5, color: COLORS.soft });
      this.textAt(pageText(n + 1, count), PAGE.width - PAGE.margin - 90, PAGE.height - 50, 90, { size: 7.5, color: COLORS.soft, align: "right" });
    }
    this.#doc.end();
    return this.#done;
  }
}
