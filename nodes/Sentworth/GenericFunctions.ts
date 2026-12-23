import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, sleep } from 'n8n-workflow';

import { BASE_URL, USER_AGENT } from './version';

export type Context = IExecuteFunctions | ILoadOptionsFunctions;

export const CREDENTIAL = 'sentworthApi';

// A slow-down that asks for up to this long is waited out once; a longer one is reported as it is.
const RETRY_AFTER_MAX_S = 30;

type FullResponse = { statusCode: number; headers: IDataObject; body: unknown };

type Problem = { level?: unknown; message?: unknown };

export const asObject = (value: unknown): IDataObject =>
	value && typeof value === 'object' && !Array.isArray(value) ? (value as IDataObject) : {};

export const keptLine = (postId: string) => `Kept as post ${postId}: don’t hand it over again.`;

// Every reason a network refused a post, one line each, as Sentworth words them.
function problemLines(body: IDataObject): string[] {
	const problems = asObject(body.details).problems ?? asObject(body.data).problems;
	if (!Array.isArray(problems)) return [];
	return (problems as Problem[])
		.filter((p) => typeof p.message === 'string')
		.map((p) => `${p.level === 'warn' ? 'Warning: ' : ''}${String(p.message)}`);
}

export function apiError(ctx: Context, response: FullResponse): NodeApiError {
	const body = asObject(response.body);
	const status = response.statusCode;
	const said =
		typeof body.message === 'string'
			? body.message
			: typeof asObject(body.data).message === 'string'
				? String(asObject(body.data).message)
				: '';
	const lines = problemLines(body);
	// "Not posted" with the post kept (the person has no plan yet): it is saved, so it must not be handed in again.
	const kept = asObject(body.details).post_id;
	if (typeof kept === 'string') lines.push(keptLine(kept));
	let message = said || `Sentworth answered ${String(status)} and did not say why.`;
	if (!said && (status === 401 || status === 403))
		message =
			'This key was not accepted. Make a new one on Sentworth: Assistants and programs, Skill and command line, Make a key.';
	if (status === 429) {
		const wait = Number(response.headers['retry-after']);
		if (!/again in/i.test(message) && Number.isFinite(wait) && wait > 0)
			message = `${message} Try again in ${String(wait)} second${wait === 1 ? '' : 's'}.`;
	}
	return new NodeApiError(ctx.getNode(), body as JsonObject, {
		message,
		description: lines.join('\n') || undefined,
		httpCode: String(status),
	});
}

export async function sentworthRequest(
	ctx: Context,
	method: IHttpRequestMethods,
	path: string,
	options: { qs?: IDataObject; body?: IDataObject } = {},
	retried = false,
): Promise<IDataObject> {
	let response: FullResponse;
	try {
		response = (await ctx.helpers.httpRequestWithAuthentication.call(ctx, CREDENTIAL, {
			method,
			url: `${BASE_URL}${path}`,
			headers: { 'User-Agent': USER_AGENT },
			qs: options.qs,
			arrayFormat: 'repeat',
			body: options.body,
			json: true,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		})) as FullResponse;
	} catch (error) {
		throw new NodeApiError(ctx.getNode(), error as JsonObject);
	}
	if (response.statusCode === 429 && !retried) {
		const wait = Number(response.headers['retry-after']);
		if (Number.isFinite(wait) && wait >= 0 && wait <= RETRY_AFTER_MAX_S) {
			await sleep(wait * 1000);
			return await sentworthRequest(ctx, method, path, options, true);
		}
	}
	if (response.statusCode >= 400) throw apiError(ctx, response);
	return asObject(response.body);
}
