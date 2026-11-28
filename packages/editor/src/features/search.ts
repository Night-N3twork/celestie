import type { Range } from "../api/types";
import { isWholeWord } from "../languages/word-pattern";
import { TextBuffer } from "../model/text-buffer";

export interface SearchMatch {
	readonly from: number;
	readonly to: number;
	readonly range: Range;
	readonly captures?: readonly (string | undefined)[];
	readonly groups?: Readonly<Record<string, string | undefined>>;
}

export interface SearchScope {
	readonly from: number;
	readonly to: number;
}

export interface SearchOptions {
	readonly matchCase?: boolean;
	readonly wholeWord?: boolean;
	readonly scope?: SearchScope;
	readonly scopes?: readonly SearchScope[];
	readonly wordPattern?: RegExp;
}

export function mergeSearchScopes(
	scopes: readonly SearchScope[],
): SearchScope[] {
	const ordered = [...scopes].sort((a, b) => a.from - b.from || a.to - b.to);
	const result: SearchScope[] = [];
	for (const scope of ordered) {
		const previous = result.at(-1);
		if (previous && scope.from <= previous.to) {
			result[result.length - 1] = {
				from: previous.from,
				to: Math.max(previous.to, scope.to),
			};
		} else result.push(scope);
	}
	return result;
}

export function findLiteralMatches(
	text: string,
	query: string,
	options: SearchOptions = {},
	limit = 10000,
): {
	matches: readonly SearchMatch[];
	truncated: boolean;
} {
	if (!query) return { matches: [], truncated: false };
	const pattern = new RegExp(
		query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
		options.matchCase === false ? "giu" : "gu",
	);
	return findPatternMatches(text, pattern, options, limit);
}

export function findPatternMatches(
	text: string,
	pattern: RegExp,
	options: SearchOptions,
	limit = 10000,
	capture = false,
): { matches: readonly SearchMatch[]; truncated: boolean } {
	const buffer = new TextBuffer(text);
	const matches: SearchMatch[] = [];
	let payloadSize = 0;
	const scopes = options.scopes
		? mergeSearchScopes(options.scopes)
		: [options.scope ?? { from: 0, to: text.length }];
	const advance = (from: number) =>
		from + ((text.codePointAt(from) ?? 0) > 0xffff ? 2 : 1);
	let truncated = false;
	let hit: RegExpExecArray | null | undefined;
	scan: for (const scope of scopes) {
		if (!hit || hit.index < scope.from) {
			pattern.lastIndex = scope.from;
			hit = pattern.exec(text);
		}
		while (hit && hit.index <= scope.to) {
			const from = hit.index;
			const to = from + hit[0].length;
			if (from < scope.from || to > scope.to) {
				pattern.lastIndex = advance(from);
			} else {
				if (from === to) pattern.lastIndex = advance(from);
				if (
					!options.wholeWord ||
					isWholeWord(text, from, to, options.wordPattern)
				) {
					if (capture)
						payloadSize += hit.reduce(
							(size, value) => size + (value?.length ?? 0),
							0,
						);
					if (matches.length >= limit || payloadSize > 2000000) {
						truncated = true;
						break scan;
					}
					const start = buffer.getPositionAt(from);
					const end = buffer.getPositionAt(to);
					matches.push({
						from,
						to,
						...(capture
							? {
									captures: hit.slice(1),
									...(hit.groups
										? { groups: { ...hit.groups } }
										: {}),
								}
							: {}),
						range: {
							startLine: start.line,
							startColumn: start.column,
							endLine: end.line,
							endColumn: end.column,
						},
					});
				}
			}
			hit = pattern.exec(text);
		}
		if (!hit) break;
	}
	return { matches, truncated };
}

export { expandRegexReplacement } from "./replacement-text";
