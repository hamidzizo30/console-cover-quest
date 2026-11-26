import { copyFileSync, cpSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const clientOutput = resolve(root, ".pages-build/client");
const docs = resolve(root, "docs");

if (!existsSync(resolve(clientOutput, "index.html"))) {
  throw new Error("Static Pages build is missing .pages-build/client/index.html");
}

rmSync(docs, { recursive: true, force: true });
cpSync(clientOutput, docs, { recursive: true });
writeFileSync(resolve(docs, ".nojekyll"), "");
// A copy of the SPA shell lets GitHub Pages serve direct/deep links as a fallback.
copyFileSync(resolve(docs, "index.html"), resolve(docs, "404.html"));

console.log(`Prepared GitHub Pages site in ${docs}`);
