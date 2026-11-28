export const longLineLimit = 20000;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export class LineMetrics {
	private readonly offsets = [0];
	private readonly widths = [0];
	private readonly context: string[] = [];
	private cachedChunk:
		| { index: number; boundaries: readonly number[] }
		| undefined;
	readonly width: number;
	constructor(
		readonly text: string,
		private readonly measure: (text: string, initial: number) => number,
	) {
		let from = 0,
			width = 0;
		while (from < text.length) {
			let to = Math.min(text.length, from + 512);
			if (
				to < text.length &&
				!/^[\x20-\x7e\t]*$/.test(text.slice(from, to + 1))
			) {
				let boundary = from;
				while (boundary === from && to < text.length) {
					if (
						/^[\uD800-\uDBFF]$/.test(text[to - 1] ?? "") &&
						/^[\uDC00-\uDFFF]$/.test(text[to] ?? "")
					)
						to--;
					const units = segmenter.segment(text.slice(from, to));
					for (const unit of units) boundary = from + unit.index;
					if (boundary === from)
						to = Math.min(text.length, from + 2 * (to - from));
				}
				if (boundary > from) to = boundary;
			}
			const prior = text.slice(Math.max(0, from - 32), from);
			const run = prior.slice(prior.lastIndexOf("\t") + 1);
			const context = run.replace(/^[\udc00-\udfff]/u, "");
			this.context.push(context);
			width += this.advance(text.slice(from, to), width, context);
			this.offsets.push(to);
			this.widths.push(width);
			from = to;
		}
		this.width = width;
	}
	private advance(text: string, initial: number, context: string): number {
		if (!context || !text) return this.measure(text, initial);
		const tab = text.indexOf("\t");
		const run = tab < 0 ? text : text.slice(0, tab);
		const width = run
			? Math.max(
					0,
					this.measure(context + run, 0) - this.measure(context, 0),
				)
			: 0;
		return (
			width +
			(tab < 0 ? 0 : this.measure(text.slice(tab), initial + width))
		);
	}
	private checkpoint(values: readonly number[], value: number): number {
		let low = 0,
			high = values.length - 1;
		while (low < high) {
			const mid = Math.ceil((low + high) / 2);
			if ((values[mid] ?? 0) <= value) low = mid;
			else high = mid - 1;
		}
		return low;
	}
	xAt(offset: number): number {
		const index = this.checkpoint(this.offsets, offset),
			from = this.offsets[index] ?? 0,
			x = this.widths[index] ?? 0;
		return (
			x +
			this.advance(
				this.text.slice(from, offset),
				x,
				this.context[index] ?? "",
			)
		);
	}
	offsetAt(x: number): number {
		const index = this.checkpoint(this.widths, Math.max(0, x)),
			from = this.offsets[index] ?? 0,
			to = this.offsets[index + 1] ?? this.text.length;
		if (this.cachedChunk?.index !== index)
			this.cachedChunk = {
				index,
				boundaries: [
					from,
					...Array.from(
						segmenter.segment(this.text.slice(from, to)),
						(unit) => from + unit.index + unit.segment.length,
					),
				],
			};
		const { boundaries } = this.cachedChunk;
		let low = 0;
		let high = boundaries.length - 1;
		while (low < high) {
			const mid = Math.floor((low + high) / 2);
			const left = this.xAt(boundaries[mid] ?? from);
			const right = this.xAt(boundaries[mid + 1] ?? to);
			if (x < (left + right) / 2) high = mid;
			else low = mid + 1;
		}
		return boundaries[low] ?? from;
	}
}
