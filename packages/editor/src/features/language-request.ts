import type { DocumentLink } from "../api/language-contributions";
import type {
	Analysis,
	CodeAction,
	CodeLens,
	Completion,
	DocumentColor,
	InlayHint,
	LanguageContext,
	LanguageProvider,
} from "../api/languages";
import { languageProviders } from "../api/languages";
import { languageEngine } from "../languages/client";
import {
	composeProviderResults,
	composesProviders,
	itemMethods,
	ownProviderItem,
	providerItemOrigins,
} from "./provider-composition";
import {
	awaitProviderResult,
	releaseProviderResult,
	validateProviderResult,
} from "./provider-results";
import type { SemanticContributions } from "./semantic-contributions";

const independent = new Set([
	"semanticTokens",
	"diagnostics",
	"foldingRanges",
	"documentSymbols",
	"documentColors",
	"inlayHints",
	"codeLenses",
]);
const lists = new Set([
	"declarations",
	"typeDefinitions",
	"implementations",
	"documentHighlights",
	"links",
	"selectionRanges",
	"onTypeFormat",
	"inlineCompletions",
]);
function ownAnalysisItems(
	analysis: Analysis,
	provider: LanguageProvider,
): Analysis {
	const { hints, lenses, colors } = analysis;
	return {
		...analysis,
		...(hints && {
			hints: hints.map((item) => ownProviderItem(item, provider)),
		}),
		...(lenses && {
			lenses: lenses.map((item) => ownProviderItem(item, provider)),
		}),
		...(colors && {
			colors: colors.map((item) => ownProviderItem(item, provider)),
		}),
	};
}
export function hasLanguageProvider(
	model: LanguageContext["model"],
	method: keyof LanguageProvider,
): boolean {
	return languageProviders(model.getLanguageId()).some(
		(provider) => typeof provider[method] === "function",
	);
}
async function invokeProvider(
	method: string,
	provider: LanguageProvider,
	context: LanguageContext,
	extra: Record<string, unknown>,
): Promise<unknown> {
	let value: unknown;
	switch (method) {
		case "declarations":
			value = await provider.declarations?.(context);
			break;
		case "typeDefinitions":
			value = await provider.typeDefinitions?.(context);
			break;
		case "implementations":
			value = await provider.implementations?.(context);
			break;
		case "documentHighlights":
			value = await provider.documentHighlights?.(context);
			break;
		case "linkedEditing":
			value = await provider.linkedEditing?.(context);
			break;
		case "links":
			value = await provider.links?.(context);
			break;
		case "resolveLink":
			value = await provider.resolveLink?.(
				context,
				extra.item as DocumentLink,
			);
			break;
		case "selectionRanges":
			value = await provider.selectionRanges?.(
				context,
				extra.offsets as readonly number[],
			);
			break;
		case "onTypeFormat":
			value = await provider.onTypeFormat?.(
				context,
				String(extra.character ?? ""),
			);
			break;
		case "inlineCompletions":
			value = await provider.inlineCompletions?.(context);
			break;
		case "prepareRename":
			value = await provider.prepareRename?.(context);
			break;
		case "resolveAction":
			value = await provider.resolveAction?.(
				context,
				extra.item as CodeAction,
			);
			break;
		case "semanticTokens":
			value = await provider.semanticTokens?.(context);
			break;
		case "diagnostics":
			value = await provider.diagnostics?.(context);
			break;
		case "foldingRanges":
			value = await provider.foldingRanges?.(context);
			break;
		case "documentSymbols":
			value = await provider.documentSymbols?.(context);
			break;
		case "documentColors":
			value = await provider.documentColors?.(context);
			break;
		case "inlayHints":
			value = await provider.inlayHints?.(context);
			break;
		case "resolveInlayHint":
			value = await provider.resolveInlayHint?.(
				context,
				extra.item as InlayHint,
			);
			break;
		case "codeLenses":
			value = await provider.codeLenses?.(context);
			break;
		case "resolveCodeLens":
			value = await provider.resolveCodeLens?.(
				context,
				extra.item as CodeLens,
			);
			break;
		case "colorPresentations":
			value = await provider.colorPresentations?.(
				context,
				extra.item as DocumentColor,
				String(extra.color),
			);
			break;
		case "analyze":
			value = await provider.analyze?.(context);
			break;
		case "resolveCompletion":
			value = await provider.resolveCompletion?.(
				context,
				extra.item as Completion,
			);
			break;
		case "complete":
			value = await provider.complete?.(context);
			break;
		case "hover":
			value = await provider.hover?.(context);
			break;
		case "signature":
			value = await provider.signature?.(context);
			break;
		case "definitions":
			value = await provider.definitions?.(context);
			break;
		case "references":
			value = await provider.references?.(context);
			break;
		case "rename":
			value = await provider.rename?.(context, String(extra.name ?? ""));
			break;
		case "format":
			value = await provider.format?.(
				context,
				extra.range as { from: number; to: number } | undefined,
			);
			break;
		case "actions":
			value = await provider.actions?.(context);
			break;
	}
	return value;
}
export async function requestLanguage<T>(
	method: string,
	context: LanguageContext,
	extra: Record<string, unknown> = {},
): Promise<T> {
	context.signal.throwIfAborted();
	const providers = languageProviders(context.model.getLanguageId());
	const origin =
		extra.item && typeof extra.item === "object"
			? providerItemOrigins.get(extra.item)
			: undefined;
	const released = new WeakSet<object>();
	const release = (value: unknown) => {
		if (!value || typeof value !== "object" || released.has(value)) return;
		released.add(value);
		releaseProviderResult(method, value);
	};
	const read = async (provider: LanguageProvider, args = extra) => {
		context.signal.throwIfAborted();
		const value = await awaitProviderResult(
			invokeProvider(method, provider, context, args),
			context.signal,
			method,
			release,
		);
		if (value !== undefined)
			validateProviderResult(method, value, context.text.length, release);
		return value;
	};

	if (itemMethods.has(method)) {
		if (origin && providers.includes(origin.provider)) {
			const value = await read(origin.provider, {
				...extra,
				item: origin.item,
			});
			context.signal.throwIfAborted();
			if (value !== undefined) return value as T;
		}
		if (method !== "resolveCompletion" || origin)
			return (method === "colorPresentations" ? [] : null) as T;
	} else if (composesProviders(method)) {
		const value = await composeProviderResults(
			method,
			providers,
			context,
			read,
			release,
		);
		if (value !== undefined) return value as T;
	} else {
		for (const provider of providers) {
			const value = await read(provider);
			context.signal.throwIfAborted();
			if (value !== undefined)
				return (
					method === "analyze"
						? ownAnalysisItems(value as Analysis, provider)
						: value
				) as T;
		}
	}
	if (independent.has(method)) return undefined as T;
	if (lists.has(method)) return [] as T;
	if (method === "linkedEditing" || method === "prepareRename")
		return null as T;
	return languageEngine.request<T>(
		method,
		context.model,
		context.offset,
		context.signal,
		extra,
	);
}
export async function requestAnalysis(
	context: LanguageContext,
	extra: Record<string, unknown>,
	semantic: SemanticContributions,
): Promise<Analysis> {
	const base = await requestLanguage<Analysis>("analyze", context, extra);
	const isolated = async <T>(request: Promise<T>): Promise<T | undefined> => {
		try {
			return await request;
		} catch (error) {
			if (!context.signal.aborted)
				console.warn("Language contribution failed", error);
			return undefined;
		}
	};
	const [
		semanticTokens,
		diagnostics,
		folds,
		symbols,
		colors,
		hints,
		lenses,
		unicodeHighlights,
	] = await Promise.all([
		isolated(semantic.request(context)),
		isolated(
			requestLanguage<Analysis["diagnostics"] | undefined>(
				"diagnostics",
				context,
			),
		),
		isolated(
			requestLanguage<Analysis["folds"] | undefined>(
				"foldingRanges",
				context,
			),
		),
		isolated(
			requestLanguage<Analysis["symbols"] | undefined>(
				"documentSymbols",
				context,
			),
		),
		isolated(
			requestLanguage<Analysis["colors"]>("documentColors", context),
		),
		isolated(requestLanguage<Analysis["hints"]>("inlayHints", context)),
		isolated(requestLanguage<Analysis["lenses"]>("codeLenses", context)),
		isolated(
			extra.unicodeHighlight
				? languageEngine.request<
						NonNullable<Analysis["unicodeHighlights"]>
					>(
						"unicodeHighlights",
						context.model,
						context.offset,
						context.signal,
						{
							unicodeHighlightOptions:
								extra.unicodeHighlightOptions,
						},
					)
				: Promise.resolve([]),
		),
	]);
	return {
		...base,
		...(semanticTokens !== undefined ? { semanticTokens } : {}),
		...(diagnostics !== undefined ? { diagnostics } : {}),
		...(folds !== undefined ? { folds } : {}),
		...(symbols !== undefined ? { symbols } : {}),
		...(colors !== undefined ? { colors } : {}),
		...(hints !== undefined ? { hints } : {}),
		...(lenses !== undefined ? { lenses } : {}),
		...(unicodeHighlights !== undefined ? { unicodeHighlights } : {}),
	};
}
