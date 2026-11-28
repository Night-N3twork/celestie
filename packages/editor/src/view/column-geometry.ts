import type { Position, TextSelection } from "../api/types";
import { columnBoundary, displayColumn } from "../features/column-selection";
import type { TextPoint } from "./text-geometry";

type Point = (
	position: Position,
	affinity?: TextSelection["affinity"],
) => TextPoint;

export function columnPoint(
	line: number,
	text: string,
	cell: number,
	tabSize: number,
	space: number,
	point: Point,
	affinity?: TextSelection["affinity"],
): TextPoint {
	const boundary = columnBoundary(text, cell, tabSize);
	const start = point(
		{ line, column: boundary.offset + 1 },
		boundary.tab ? "after" : affinity,
	);
	if (!boundary.inset) return start;
	if (!boundary.tab) return { ...start, x: start.x + boundary.inset * space };
	const end = point({ line, column: boundary.offset + 2 }, "before");
	return {
		...start,
		x: start.x + ((end.x - start.x) * boundary.inset) / boundary.width,
	};
}

export function columnAtPoint(
	line: number,
	text: string,
	rowFrom: number,
	rowTo: number,
	offset: number,
	x: number,
	tabSize: number,
	space: number,
	point: Point,
): number {
	const column = displayColumn(text.slice(0, offset), tabSize);
	for (const from of [offset - 1, offset]) {
		if (from < rowFrom || from >= rowTo || text[from] !== "\t") continue;
		const a = point({ line, column: from + 1 }, "after").x;
		const b = point({ line, column: from + 2 }, "before").x;
		if (a === b || x < Math.min(a, b) || x > Math.max(a, b)) continue;
		const start =
			from === offset
				? column
				: displayColumn(text.slice(0, from), tabSize);
		const cells = tabSize - (start % tabSize);
		return start + Math.round(((x - a) / (b - a)) * cells);
	}
	if (offset === text.length && rowTo === text.length) {
		const end = point({ line, column: offset + 1 }, "before").x;
		return column + Math.max(0, Math.round((x - end) / space));
	}
	return column;
}
