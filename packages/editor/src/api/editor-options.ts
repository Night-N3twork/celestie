import type { IndentationOptions } from "../features/indentation-options";
import { hasTheme } from "../features/themes";
import type { LanguageConfiguration } from "../languages/configuration";
import { isFontFeatureSettings } from "../view/text-shaping";
import type { TextSelection } from "./types";
import {
	type UnicodeHighlightOptions,
	validateUnicodeHighlightOptions,
} from "./unicode-highlights";

export interface EditorOptions extends IndentationOptions {
	readonly largeFileOptimizations: boolean;
	readonly completionAcceptOnEnter: boolean;
	readonly completionAcceptOnCommitCharacter: boolean;
	readonly inlineAcceptOnTab: boolean;
	readonly completionInsertMode: "insert" | "replace";
	readonly linkedEditing: boolean;
	readonly onTypeFormatting: boolean;
	readonly unicodeHighlight: boolean;
	readonly unicodeHighlightOptions: UnicodeHighlightOptions;
	readonly autoClosingBrackets: boolean;
	readonly autoClosingQuotes: boolean;
	readonly autoClosingComments: boolean;
	readonly autoClosingDelete: boolean;
	readonly autoClosingOvertype: boolean;
	readonly autoSurround: boolean;
	readonly autoIndentOnPaste: boolean;
	readonly autoIndentOnMove: boolean;
	readonly readOnly: boolean;
	readonly tabFocusMode: boolean;
	readonly accessibilitySupport: "auto" | "on" | "off";
	readonly wordWrap: "off" | "on" | "wordWrapColumn" | "bounded";
	readonly wordWrapColumn: number;
	readonly wrapIndent: "none" | "same" | "indent";
	readonly fontFamily: string;
	readonly fontSize: number;
	readonly lineHeight: number;
	readonly fontLigatures: boolean | string;
	readonly mouseWheelZoom: boolean;
	readonly theme: string;
	readonly minimap: boolean;
	readonly inlayHints: boolean;
	readonly codeLens: boolean;
	readonly stickyScroll: boolean;
	readonly lineNumbers: "on" | "off" | "relative";
	readonly renderWhitespace:
		| "none"
		| "all"
		| "boundary"
		| "selection"
		| "trailing";
	readonly indentGuides: boolean;
	readonly bracketGuides: "none" | "active" | "all";
	readonly activeIndentGuide: boolean;
	readonly rulers: readonly number[];
}

export interface EditorViewOptions extends Partial<EditorOptions> {
	readonly languageWorkspace?: import("./language-contributions").ProviderWorkspace;
	readonly onOpenLink?: (uri: string) => void;
	readonly onWorkspaceEdit?: (
		edit: import("./languages").WorkspaceEdit,
		signal: AbortSignal,
	) => void | Promise<void>;
	readonly ariaLabel?: string;
	readonly onOpenLocation?: (
		location: import("./languages").Location,
	) => void;
	readonly languageConfiguration?: LanguageConfiguration;
	readonly detectIndentation?: boolean;
}

export interface EditorViewState {
	readonly modelUri?: string;
	readonly selection: TextSelection;
	readonly selections?: readonly TextSelection[];
	readonly scrollTop: number;
	readonly scrollLeft: number;
}

export const defaultViewOptions = {
	largeFileOptimizations: true,
	completionInsertMode: "insert",
	completionAcceptOnEnter: true,
	completionAcceptOnCommitCharacter: true,
	inlineAcceptOnTab: true,
	linkedEditing: false,
	onTypeFormatting: false,
	unicodeHighlight: true,
	unicodeHighlightOptions: {},
	autoClosingBrackets: true,
	autoClosingQuotes: true,
	autoClosingComments: true,
	autoClosingDelete: true,
	autoClosingOvertype: true,
	autoSurround: true,
	autoIndentOnPaste: true,
	autoIndentOnMove: true,
	wordWrap: "off",
	wordWrapColumn: 80,
	wrapIndent: "same",
	fontFamily: "monospace",
	fontSize: 16,
	lineHeight: 24,
	fontLigatures: false,
	mouseWheelZoom: false,
	theme: "dark",
	minimap: false,
	inlayHints: false,
	codeLens: false,
	stickyScroll: true,
	lineNumbers: "on",
	renderWhitespace: "none",
	indentGuides: true,
	bracketGuides: "none",
	activeIndentGuide: true,
	rulers: [],
} as const;
export function validateViewOptions(options: EditorOptions): void {
	validateUnicodeHighlightOptions(options.unicodeHighlightOptions);
	if (options.theme !== "auto" && !hasTheme(options.theme))
		throw new Error(`Unknown editor theme: ${options.theme}`);
	for (const flag of [
		options.largeFileOptimizations,
		options.completionAcceptOnEnter,
		options.completionAcceptOnCommitCharacter,
		options.inlineAcceptOnTab,
		options.linkedEditing,
		options.onTypeFormatting,
		options.unicodeHighlight,
		options.autoClosingBrackets,
		options.autoClosingQuotes,
		options.autoClosingComments,
		options.autoClosingDelete,
		options.autoClosingOvertype,
		options.autoSurround,
		options.autoIndentOnPaste,
		options.autoIndentOnMove,
		options.readOnly,
		options.tabFocusMode,
		options.minimap,
		options.inlayHints,
		options.codeLens,
		options.stickyScroll,
		options.indentGuides,
		options.activeIndentGuide,
		options.mouseWheelZoom,
	])
		if (typeof flag !== "boolean")
			throw new TypeError("Editor flags must be booleans.");
	if (
		!["insert", "replace"].includes(options.completionInsertMode) ||
		!["off", "on", "wordWrapColumn", "bounded"].includes(
			options.wordWrap,
		) ||
		!["none", "same", "indent"].includes(options.wrapIndent) ||
		!["on", "off", "relative"].includes(options.lineNumbers) ||
		!["none", "all", "boundary", "selection", "trailing"].includes(
			options.renderWhitespace,
		) ||
		!["none", "active", "all"].includes(options.bracketGuides)
	)
		throw new TypeError("Invalid layout option.");
	for (const [name, value, min, max] of [
		["wordWrapColumn", options.wordWrapColumn, 8, 10000],
		["fontSize", options.fontSize, 8, 48],
		["lineHeight", options.lineHeight, 12, 96],
	] as const)
		if (!Number.isFinite(value) || value < min || value > max)
			throw new RangeError(`${name} must be between ${min} and ${max}.`);
	if (
		typeof options.fontLigatures !== "boolean" &&
		(typeof options.fontLigatures !== "string" ||
			!isFontFeatureSettings(options.fontLigatures))
	)
		throw new TypeError(
			'fontLigatures must be a boolean or a font-feature-settings list such as "calt" 1, "ss01".',
		);
	if (
		options.lineHeight < options.fontSize ||
		!options.fontFamily.trim() ||
		!options.rulers.every(
			(column) => Number.isInteger(column) && column > 0,
		)
	)
		throw new TypeError(
			"Invalid font, line height, or ruler configuration.",
		);
}

export interface EditorViewport {
	readonly scrollTop: number;
	readonly scrollLeft: number;
	readonly height: number;
	readonly width: number;
	readonly lineHeight: number;
}
