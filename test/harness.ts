import { vi } from 'vitest';

const files = import.meta.glob('./fixtures/*.json', { eager: true, import: 'default' });

export const fixture = (name: string) => structuredClone(files[`./fixtures/${name}.json`]) as Record<string, never>;

export type Reply = { statusCode: number; headers?: Record<string, string>; body?: unknown };
export type Call = { method: string; url: string; qs?: unknown; body?: unknown; headers?: Record<string, string> };

export const ok = (body: unknown, statusCode = 200): Reply => ({ statusCode, headers: {}, body });

type Route = Reply | ((call: Call) => Reply) | Reply[];

// A stand-in for n8n's execute context: parameters by name, answers by "METHOD url", and every call kept.
export function makeContext(options: {
	params?: Record<string, unknown>;
	routes?: Record<string, Route>;
	binary?: { data: Buffer; fileName: string; mimeType: string; fileExtension?: string };
	items?: number;
	continueOnFail?: boolean;
}) {
	const calls: Call[] = [];
	const used: Record<string, number> = {};
	const answer = (call: Call): Reply => {
		calls.push(call);
		const key = `${call.method} ${call.url}`;
		const route = options.routes?.[key];
		if (!route) throw new Error(`No answer set for ${key}`);
		if (Array.isArray(route)) {
			const n = used[key] ?? 0;
			used[key] = n + 1;
			return route[Math.min(n, route.length - 1)];
		}
		return typeof route === 'function' ? route(call) : route;
	};
	const bodyOf = (r: Reply) => ({ statusCode: r.statusCode, headers: r.headers ?? {}, body: r.body });
	const ctx = {
		getInputData: () => Array.from({ length: options.items ?? 1 }, () => ({ json: {} })),
		getNode: () => ({ name: 'Sentworth', type: 'n8n-nodes-sentworth.sentworth', typeVersion: 1, position: [0, 0], parameters: {}, id: 'x' }),
		getNodeParameter: (name: string, _i: number, fallback?: unknown) =>
			options.params && name in options.params ? options.params[name] : fallback,
		getCurrentNodeParameter: (path: string) =>
			path.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], options.params),
		continueOnFail: () => options.continueOnFail ?? false,
		helpers: {
			httpRequestWithAuthentication: vi.fn(async (_credential: string, request: Call) => bodyOf(answer(request))),
			httpRequest: vi.fn(async (request: Call) => bodyOf(answer(request))),
			assertBinaryData: () => ({
				fileName: options.binary?.fileName,
				mimeType: options.binary?.mimeType,
				fileExtension: options.binary?.fileExtension,
			}),
			getBinaryDataBuffer: async () => options.binary?.data ?? Buffer.alloc(0),
		},
	};
	return { ctx, calls };
}
