import type { DiffChange } from "../api/diff";

interface Candidate {
	readonly change: DiffChange;
	readonly from: number;
	readonly to: number;
	readonly grams: ReadonlySet<string>;
}
interface BestMatch {
	candidate: Candidate;
	score: number;
	runnerUp: number;
}

function candidates(
	lines: readonly string[],
	flags: Uint8Array,
	changes: readonly DiffChange[],
	original: boolean,
	step: () => boolean,
): Candidate[] {
	const result: Candidate[] = [];
	for (const change of changes) {
		const from = original ? change.originalStart : change.modifiedStart,
			to = original ? change.originalEnd : change.modifiedEnd;
		if (to - from < 2 || to - from > 200) continue;
		let size = 0;
		for (let line = from; line < to; line++) {
			if (!step()) return result;
			if (flags[line] !== 1) {
				size = Infinity;
				break;
			}
			size += (lines[line]?.length ?? 0) + 1;
		}
		if (size > 16000) continue;
		const grams = new Set<string>();
		for (let line = from; line < to; line++) {
			const source = lines[line] ?? "";
			for (let i = 0; i < source.length; i += 64)
				if (!step()) return result;
			const words = source.match(/[\p{L}\p{N}_$]+/gu) ?? [];
			for (let index = 2; index < words.length; index++)
				grams.add(words.slice(index - 2, index + 1).join(" "));
			if (words.length === 2) grams.add(words.join(" "));
		}
		if (grams.size >= 3) result.push({ change, from, to, grams });
	}
	return result;
}

function uniqueSeeds(candidates: readonly Candidate[], step: () => boolean) {
	const seeds = new Map<string, Candidate | null>();
	for (const candidate of candidates)
		for (const gram of candidate.grams) {
			if (!step()) return seeds;
			seeds.set(gram, seeds.has(gram) ? null : candidate);
		}
	return seeds;
}

function offer(
	matches: Map<Candidate, BestMatch>,
	from: Candidate,
	to: Candidate,
	score: number,
): void {
	const best = matches.get(from);
	if (!best) matches.set(from, { candidate: to, score, runnerUp: 0 });
	else if (score > best.score) {
		best.runnerUp = best.score;
		best.candidate = to;
		best.score = score;
	} else best.runnerUp = Math.max(best.runnerUp, score);
}

export function editedMovePairs(
	original: readonly string[],
	modified: readonly string[],
	changes: readonly DiffChange[],
	oldFlags: Uint8Array,
	newFlags: Uint8Array,
	step: () => boolean,
): readonly (readonly [Candidate, Candidate])[] {
	const old = candidates(original, oldFlags, changes, true, step);
	const next = candidates(modified, newFlags, changes, false, step);
	const oldSeeds = uniqueSeeds(old, step);
	const nextSeeds = uniqueSeeds(next, step);
	const forward = new Map<Candidate, BestMatch>();
	const reverse = new Map<Candidate, BestMatch>();
	for (const a of old) {
		const pairs = new Map<Candidate, number>();
		for (const gram of a.grams) {
			if (!step()) return [];
			if (oldSeeds.get(gram) !== a) continue;
			const b = nextSeeds.get(gram);
			if (b && a.change !== b.change && a.from !== b.from)
				pairs.set(b, (pairs.get(b) ?? 0) + 1);
		}
		for (const [b, seeds] of pairs) {
			if (
				seeds < 2 ||
				Math.max(a.to - a.from, b.to - b.from) >
					2 * Math.min(a.to - a.from, b.to - b.from)
			)
				continue;
			let shared = 0;
			for (const gram of a.grams) {
				if (!step()) return [];
				if (b.grams.has(gram)) shared++;
			}
			const score = (2 * shared) / (a.grams.size + b.grams.size);
			if (score < 0.55) continue;
			offer(forward, a, b, score);
			offer(reverse, b, a, score);
		}
	}
	const result: [Candidate, Candidate][] = [];
	for (const [a, best] of forward) {
		const back = reverse.get(best.candidate);
		if (
			back?.candidate === a &&
			best.score - best.runnerUp >= 0.1 &&
			back.score - back.runnerUp >= 0.1
		)
			result.push([a, best.candidate]);
	}
	return result;
}
