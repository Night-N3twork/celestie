import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import ts from "typescript";

export async function normalizeDeclarationSpecifiers(directory) {
	const entries = await readdir(directory, {
		recursive: true,
		withFileTypes: true,
	});
	const declarations = new Set(
		entries
			.filter((entry) => entry.isFile() && entry.name.endsWith(".d.ts"))
			.map((entry) => join(entry.parentPath, entry.name)),
	);
	for (const path of declarations) {
		const text = await readFile(path, "utf8");
		const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
		const insertions = [];

		function visit(node) {
			let specifier;
			if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
				specifier = node.moduleSpecifier;
			else if (
				ts.isImportTypeNode(node) &&
				ts.isLiteralTypeNode(node.argument)
			)
				specifier = node.argument.literal;
			if (specifier && ts.isStringLiteral(specifier)) {
				const name = specifier.text;
				if (
					(name === "." ||
						name === ".." ||
						name.startsWith("./") ||
						name.startsWith("../")) &&
					!extname(name)
				) {
					const base = resolve(dirname(path), name);
					const direct = declarations.has(`${base}.d.ts`);
					if (
						!direct &&
						!declarations.has(join(base, "index.d.ts"))
					) {
						throw new Error(
							`Cannot resolve declaration ${name} from ${path}`,
						);
					}
					const suffix = direct ? ".js" : "/index.js";
					insertions.push({ at: specifier.getEnd() - 1, suffix });
				}
			}
			ts.forEachChild(node, visit);
		}

		visit(source);
		if (!insertions.length) continue;
		let updated = text;
		for (const { at, suffix } of insertions.sort((a, b) => b.at - a.at))
			updated = `${updated.slice(0, at)}${suffix}${updated.slice(at)}`;
		await writeFile(path, updated);
	}
}
