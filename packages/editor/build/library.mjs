import { spawnSync } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { normalizeDeclarationSpecifiers } from "./declaration-specifiers.mjs";

const root = new URL("../", import.meta.url);
const require = createRequire(import.meta.url);
await build({
	configFile: fileURLToPath(new URL("vite.library.config.ts", root)),
});
const result = spawnSync(
	process.execPath,
	[
		require.resolve("typescript/bin/tsc"),
		"--project",
		fileURLToPath(new URL("tsconfig.declarations.json", root)),
	],
	{ stdio: "inherit" },
);
if (result.status !== 0) process.exit(result.status ?? 1);
const distribution = new URL("dist/", root);
await mkdir(distribution, { recursive: true });
await normalizeDeclarationSpecifiers(fileURLToPath(distribution));
await Promise.all([
	writeFile(new URL("editor.css.d.ts", distribution), "export {};\n"),
	copyFile(new URL("../../LICENSE", root), new URL("dist/LICENSE", root)),
	copyFile(
		require.resolve("prismjs/LICENSE"),
		new URL("dist/PRISM-LICENSE", root),
	),
	copyFile(
		new URL("build/licenses/Unicode-3.0.txt", root),
		new URL("dist/UNICODE-LICENSE", root),
	),
]);
