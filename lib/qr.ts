import qrcode from "qrcode-generator";

/** The dark squares of a code as one drawing, in units of one square. The same drawing goes on the page and into the PDF. */
export function qrPath(text: string): { count: number; path: string } {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) if (code.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`;
  }
  return { count, path };
}
