import { access, cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const adapterRoot = resolve(import.meta.dirname, "..");
const webBuild = resolve(adapterRoot, "..", "..", "static");
const publicRoot = resolve(adapterRoot, "public");

try {
  await access(resolve(webBuild, "index.html"));
  await access(resolve(webBuild, "assets"));
} catch {
  throw new Error(
    "Missing validated Web build. Run the dsa-web production build before building the Sites adapter.",
  );
}

await mkdir(publicRoot, { recursive: true });
await rm(resolve(publicRoot, "index.html"), { force: true });
await rm(resolve(publicRoot, "assets"), { recursive: true, force: true });
await cp(resolve(webBuild, "index.html"), resolve(publicRoot, "index.html"));
await cp(resolve(webBuild, "assets"), resolve(publicRoot, "assets"), {
  recursive: true,
});
