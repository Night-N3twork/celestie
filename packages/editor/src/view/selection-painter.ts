import type { EditorOptions } from "../api/editor-options";
import type { Position, TextSelection } from "../api/types";
import { columnBoundary } from "../features/column-selection";
import type { TextModel } from "../model/text-model";
import { type BracketGuide, paintBracketGuides } from "./bracket-guides";
import { columnPoint } from "./column-geometry";
import { activeIndentationGuide } from "./indentation-guides";
import type { TextGeometry, TextPoint } from "./text-geometry";
import type { VisualLayout, VisualRow } from "./visual-layout";

interface paintSelectionLayersState {
	readonly root: HTMLElement;
	readonly visible: readonly VisualRow[];
	readonly accessible: boolean;
	readonly selections: readonly TextSelection[];
	readonly bracketGuides: readonly BracketGuide[];
	readonly model: TextModel;
	readonly geometry: TextGeometry;
	readonly originY: number;
	readonly originX: number;
	readonly lineHeight: number;
	readonly layout: VisualLayout;
	readonly dropOffset: number | undefined;
	readonly options: EditorOptions;
	readonly columnWidth: number;
	readonly padding: number;
	readonly viewport: HTMLElement;
	readonly selectionLayer: HTMLElement;
	readonly rulerLayer: HTMLElement;
	readonly input: HTMLTextAreaElement | undefined;
	readonly point: (
		position: Position,
		affinity?: "before" | "after",
	) => TextPoint;
}
export function paintSelectionLayers(state: paintSelectionLayersState): void {
	const fragment = state.root.ownerDocument.createDocumentFragment();
	const rectangle = (
		name: string,
		x: number,
		y: number,
		width: number,
		height: number,
	) => {
		const left = state.accessible ? 0 : state.viewport.scrollLeft,
			top = state.accessible ? 0 : state.viewport.scrollTop;
		const right = Math.min(x + width, left + state.viewport.clientWidth);
		x = Math.max(x, left);
		if (
			right <= x ||
			y + height < top ||
			y > top + state.viewport.clientHeight
		)
			return;
		width = right - x;
		const node = state.root.ownerDocument.createElement("div");
		node.className = name;
		node.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
		fragment.append(node);
	};
	const pointAtColumn = (
		line: number,
		content: string,
		cell: number,
		affinity?: TextSelection["affinity"],
	) =>
		columnPoint(
			line,
			content,
			cell,
			state.options.tabSize,
			state.columnWidth,
			(position, edge) => state.geometry.point(position, edge),
			affinity,
		);
	const paintBetween = (a: TextPoint, b: TextPoint) =>
		rectangle(
			"editor-custom-selection",
			Math.min(a.x, b.x),
			a.y,
			Math.abs(b.x - a.x),
			a.height,
		);
	const lines = new Set(state.visible.map((row) => row.line));
	for (const selection of state.accessible
		? state.selections.filter(
				(selection, index) => index > 0 || selection.columns,
			)
		: state.selections) {
		if (selection.columns) {
			const line = state.model.getPositionAtInputOffset(
				selection.start,
			).line;
			if (!lines.has(line)) continue;
			const text = state.model.getLineContent(line);
			const start = selection.columns.start;
			const end = selection.columns.end;
			const a = pointAtColumn(line, text, start, selection.affinity);
			const b = pointAtColumn(line, text, end, selection.affinity);
			if (end > start) {
				const left = columnBoundary(text, start, state.options.tabSize);
				const right = columnBoundary(text, end, state.options.tabSize);
				if (left.offset === right.offset) paintBetween(a, b);
				else {
					const from = left.offset + (left.tab && left.inset ? 1 : 0);
					for (const rect of state.geometry.rectangles(
						line,
						from,
						right.offset,
					))
						rectangle(
							"editor-custom-selection",
							rect.x,
							rect.y,
							rect.width,
							rect.height,
						);
					if (left.tab && left.inset) {
						const tabEnd = state.geometry.point(
							{ line, column: left.offset + 2 },
							"before",
						);
						paintBetween(a, tabEnd);
					}
					if (right.inset) {
						const edge = state.geometry.point(
							{ line, column: right.offset + 1 },
							right.tab ? "after" : selection.affinity,
						);
						paintBetween(edge, b);
					}
				}
			}
			const active = selection.direction === "backward" ? a : b;
			rectangle(
				"editor-custom-caret",
				active.x,
				active.y,
				2,
				active.height,
			);
			continue;
		}
		const start = state.model.getPositionAtInputOffset(selection.start),
			end = state.model.getPositionAtInputOffset(selection.end);
		if (selection.start !== selection.end)
			for (const line of lines) {
				if (line < start.line || line > end.line) continue;
				const content = state.model.getLineContent(line),
					from = line === start.line ? start.column - 1 : 0,
					to = line === end.line ? end.column - 1 : content.length;
				for (const rect of state.geometry.rectangles(line, from, to))
					if (rect.width > 0)
						rectangle(
							"editor-custom-selection",
							rect.x,
							rect.y,
							rect.width,
							rect.height,
						);
				if (line < end.line) {
					const point = state.geometry.point({
						line,
						column: content.length + 1,
					});
					rectangle(
						"editor-custom-selection",
						point.x,
						point.y,
						8,
						state.lineHeight,
					);
				}
			}
		const active = selection.direction === "backward" ? start : end,
			visual = state.layout.position(
				active.line,
				active.column,
				selection.affinity,
			);
		if (state.visible.some((row) => row.index === visual.index)) {
			const point = state.geometry.point(active, selection.affinity);
			rectangle("editor-custom-caret", point.x, point.y, 2, point.height);
		}
	}
	if (state.dropOffset !== undefined) {
		const point = state.geometry.point(
			state.model.getPositionAtInputOffset(state.dropOffset),
		);
		rectangle(
			"editor-custom-caret editor-drop-caret",
			point.x,
			point.y,
			2,
			point.height,
		);
	}
	const primary = state.selections[0];
	const activeGuide =
		state.options.indentGuides && state.options.activeIndentGuide && primary
			? activeIndentationGuide(
					state.model,
					state.model.getPositionAtInputOffset(
						primary.direction === "backward"
							? primary.start
							: primary.end,
					).line,
					state.options.tabSize,
					{
						first: state.visible[0]?.line ?? 1,
						last: state.visible.at(-1)?.line ?? 1,
					},
				)
			: undefined;
	if (state.options.indentGuides)
		for (const row of state.visible) {
			if (row.from || row.kind) continue;
			const text = state.model.getLineContent(row.line),
				leading = text.match(/^[\t ]*/)?.[0] ?? "",
				width =
					!text.trim() &&
					activeGuide &&
					row.line >= activeGuide.first &&
					row.line <= activeGuide.last
						? (activeGuide.column + state.options.tabSize) *
							state.columnWidth
						: state.geometry.measure(leading),
				tab = state.columnWidth * state.options.tabSize;
			for (
				let x = Math.max(
					0,
					Math.floor(
						(state.viewport.scrollLeft +
							state.originX -
							state.padding) /
							tab,
					) * tab,
				);
				x <
				Math.min(
					width,
					state.viewport.scrollLeft +
						state.originX +
						state.viewport.clientWidth,
				);
				x += tab
			)
				rectangle(
					`editor-indent-guide${activeGuide && row.line >= activeGuide.first && row.line <= activeGuide.last && Math.abs(x - activeGuide.column * state.columnWidth) < 0.5 ? " editor-indent-guide-active" : ""}`,
					state.padding + x - state.originX,
					state.padding +
						state.layout.rowTop(row.index) -
						state.originY -
						(state.accessible ? state.viewport.scrollTop : 0),
					1,
					state.lineHeight,
				);
		}
	paintBracketGuides(
		{
			...state,
			pairs: state.bracketGuides,
			offset: primary
				? primary.direction === "backward"
					? primary.start
					: primary.end
				: 0,
		},
		rectangle,
	);
	state.selectionLayer.replaceChildren(fragment);
	const rulerFragment = state.root.ownerDocument.createDocumentFragment();
	for (const column of state.options.rulers) {
		const x = state.padding + column * state.columnWidth - state.originX;
		if (
			x < state.viewport.scrollLeft ||
			x > state.viewport.scrollLeft + state.viewport.clientWidth
		)
			continue;
		const ruler = state.root.ownerDocument.createElement("div");
		ruler.className = "editor-ruler";
		ruler.style.left = `${x}px`;
		rulerFragment.append(ruler);
	}
	state.rulerLayer.replaceChildren(rulerFragment);
	if (state.input && !state.accessible && state.selections[0]) {
		const selection = state.selections[0],
			line = state.model.getPositionAtInputOffset(selection.start).line,
			point = selection.columns
				? columnPoint(
						line,
						state.model.getLineContent(line),
						selection.direction === "backward"
							? selection.columns.start
							: selection.columns.end,
						state.options.tabSize,
						state.columnWidth,
						state.point,
						selection.affinity,
					)
				: state.point(
						state.model.getPositionAtInputOffset(
							selection.direction === "backward"
								? selection.start
								: selection.end,
						),
						selection.affinity,
					);
		state.input.style.left = `${Math.max(state.viewport.scrollLeft, Math.min(point.x - state.originX, state.viewport.scrollLeft + state.viewport.clientWidth - 4))}px`;
		state.input.style.top = `${Math.max(state.viewport.scrollTop, Math.min(point.y - state.originY, state.viewport.scrollTop + state.viewport.clientHeight - state.lineHeight))}px`;
		state.input.style.height = `${state.lineHeight}px`;
	}
}
