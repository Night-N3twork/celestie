import type {
	CompletionList,
	InlineCompletionList,
} from "../api/language-contributions";
import type { LanguageContext, LanguageProvider } from "../api/languages";
import { providerResultLimit } from "./provider-results";

const locationMethods = new Set([
	"definitions",
	"references",
	"declarations",
	"typeDefinitions",
	"implementations",
]);
const composedMethods = new Set([
	...locationMethods,
	"complete",
	"actions",
	"documentHighlights",
	"links",
	"diagnostics",
	"documentColors",
	"inlayHints",
	"codeLenses",
	"inlineCompletions",
]);
const resolvableMethods = new Set([
	"complete",
	"actions",
	"links",
	"documentColors",
	"inlayHints",
	"codeLenses",
]);
export const itemMethods = new Set([
	"resolveCompletion",
	"resolveAction",
	"resolveLink",
	"resolveInlayHint",
	"resolveCodeLens",
	"colorPresentations",
]);

interface ItemOrigin {
	readonly provider: LanguageProvider;
	readonly item: object;
}

export const providerItemOrigins = new WeakMap<object, ItemOrigin>();

export function ownProviderItem<T extends object>(
	item: T,
	provider: LanguageProvider,
): T {
	const occurrence = { ...item };
	providerItemOrigins.set(occurrence, { provider, item });
	return occurrence;
}

export function composesProviders(method: string): boolean {
	return composedMethods.has(method);
}

type ProviderList = readonly object[] | CompletionList | InlineCompletionList;

function resultKey(method: string, item: object): string | undefined {
	if (
		locationMethods.has(method) &&
		"uri" in item &&
		"from" in item &&
		"to" in item
	)
		return JSON.stringify([item.uri, item.from, item.to]);
	if (
		(method === "documentHighlights" || method === "documentColors") &&
		"from" in item &&
		"to" in item
	)
		return JSON.stringify([item.from, item.to]);
	return undefined;
}

export async function composeProviderResults(
	method: string,
	providers: readonly LanguageProvider[],
	context: LanguageContext,
	read: (provider: LanguageProvider) => Promise<unknown>,
	release: (value: unknown) => void,
): Promise<unknown> {
	const candidates = [...new Set(providers)];
	const settled = await Promise.allSettled(
		candidates.map((provider) => read(provider)),
	);
	const resources = new Set<InlineCompletionList>();
	const entries: object[] = [];
	const keys = new Set<string>();
	const failures: unknown[] = [];
	let defined = false;
	let incomplete = false;
	let completionList = false;
	for (const [index, result] of settled.entries()) {
		if (result.status === "rejected") {
			failures.push(result.reason);
			continue;
		}
		if (result.value === undefined) continue;
		defined = true;
		// Each result has been validated by dispatch before composition.
		const list = result.value as ProviderList;
		if (method === "inlineCompletions" && "dispose" in list)
			resources.add(list);
		if (method === "complete" && "items" in list) {
			completionList = true;
			incomplete ||= "incomplete" in list && list.incomplete === true;
		}
		if (context.signal.aborted) continue;
		const provider = candidates[index];
		if (!provider) continue;
		for (const item of "items" in list ? list.items : list) {
			if (entries.length >= providerResultLimit) break;
			const key = resultKey(method, item);
			if (key !== undefined) {
				if (keys.has(key)) continue;
				keys.add(key);
			}
			entries.push(
				resolvableMethods.has(method)
					? ownProviderItem(item, provider)
					: item,
			);
		}
	}

	const dispose = () => {
		const lists = [...resources];
		resources.clear();
		for (const list of lists) release(list);
	};
	if (context.signal.aborted) {
		dispose();
		context.signal.throwIfAborted();
	}
	if (!defined && failures.length) throw failures[0];
	if (!defined) return undefined;
	for (const error of failures)
		console.warn(`Language ${method} provider failed`, error);
	if (resources.size) return { items: entries, dispose };
	if (completionList) return { items: entries, incomplete };
	return entries;
}
