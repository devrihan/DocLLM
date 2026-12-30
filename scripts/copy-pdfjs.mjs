// pdf.js loads fonts, character maps and image decoders at runtime, so they
// have to be served as static files.
import { cpSync, rmSync } from "node:fs";

rmSync("public/pdfjs", { recursive: true, force: true });
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });
}
