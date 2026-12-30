// pdf.js and tesseract.js load workers, fonts and WASM at runtime, so they
// have to be served as static files.
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";

rmSync("public/pdfjs", { recursive: true, force: true });
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });
}

rmSync("public/tesseract", { recursive: true, force: true });
mkdirSync("public/tesseract", { recursive: true });
cpSync("node_modules/tesseract.js/dist/worker.min.js", "public/tesseract/worker.min.js");
const core = "node_modules/tesseract.js-core";
for (const file of readdirSync(core)) {
  if (file.endsWith("lstm.wasm.js")) cpSync(`${core}/${file}`, `public/tesseract/${file}`);
}
