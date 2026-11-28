import type { DiffChange } from "../api/diff";

interface Side {
	readonly lineCount: number;
	readonly lineHeight: number;
	lineTop(line: number): number;
}
interface Padding {
	readonly side: "original" | "modified";
	readonly afterLine: number;
	readonly rows: number;
}

export function wrappedAlignment(
	original: Side,
	modified: Side,
	changes: readonly DiffChange[],
): readonly Padding[] | undefined {
	if (original.lineCount + modified.lineCount > 100_000) return;
	const pads: Padding[] = [];
	let originalAt = 0;
	let modifiedAt = 0;
	let originalTop = original.lineTop(1);
	let modifiedTop = modified.lineTop(1);
	let totalRows = 0;
	const alignThrough = (oldEnd: number, newEnd: number): boolean => {
		if (oldEnd === originalAt && newEnd === modifiedAt) return true;
		const oldBottom =
			oldEnd === originalAt ? originalTop : original.lineTop(oldEnd + 1);
		const newBottom =
			newEnd === modifiedAt ? modifiedTop : modified.lineTop(newEnd + 1);
		const difference = oldBottom - originalTop - (newBottom - modifiedTop);
		originalTop = oldBottom;
		modifiedTop = newBottom;
		originalAt = oldEnd;
		modifiedAt = newEnd;
		if (Math.abs(difference) < 0.001) return true;
		const pad: Padding =
			difference > 0
				? {
						side: "modified",
						afterLine: newEnd,
						rows: difference / modified.lineHeight,
					}
				: {
						side: "original",
						afterLine: oldEnd,
						rows: -difference / original.lineHeight,
					};
		const last = pads.at(-1);
		totalRows += pad.rows;
		if (last?.side === pad.side && last.afterLine === pad.afterLine)
			pads[pads.length - 1] = { ...last, rows: last.rows + pad.rows };
		else pads.push(pad);
		return pads.length <= 12_000 && totalRows <= 250_000;
	};
	for (const change of changes) {
		while (
			originalAt < change.originalStart &&
			modifiedAt < change.modifiedStart
		)
			if (!alignThrough(originalAt + 1, modifiedAt + 1)) return;
		if (!alignThrough(change.originalEnd, change.modifiedEnd)) return;
	}
	while (originalAt < original.lineCount && modifiedAt < modified.lineCount)
		if (!alignThrough(originalAt + 1, modifiedAt + 1)) return;
	if (!alignThrough(original.lineCount, modified.lineCount)) return;
	return pads;
}
