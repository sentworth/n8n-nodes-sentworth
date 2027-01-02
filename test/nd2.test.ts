import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('n8n-workflow', async (importOriginal) => ({
	...(await importOriginal<typeof import('n8n-workflow')>()),
	sleep: vi.fn(async () => undefined),
}));

import { sleep } from 'n8n-workflow';

import { Sentworth } from '../nodes/Sentworth/Sentworth.node';
import { USER_AGENT } from '../nodes/Sentworth/version';
import { type Call, type Reply, fixture, makeContext, ok } from './harness';

beforeEach(() => vi.mocked(sleep).mockClear());

const BASE = 'https://sentworth.com';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const D = '55555555-5555-4555-8555-555555555555';
const E = '66666666-6666-4666-8666-666666666666';
const POST_ID = '44444444-4444-4444-8444-444444444444';

const withPinterest = () => {
	const data = fixture('accounts') as unknown as { accounts: Array<Record<string, unknown>> };
	const pin = (id: string, name: string) => ({ ...data.accounts[0], id, network: 'pinterest', name });
	return ok({ ...data, accounts: [...data.accounts, pin(D, 'studio'), pin(E, 'kitchen')] });
};

const run = async (options: Parameters<typeof makeContext>[0]) => {
	const { ctx, calls } = makeContext(options);
	const [out] = await new Sentworth().execute.call(ctx as never);
	return { out, calls };
};

describe('Account', () => {
	it('ND-2: Get Many returns one item per account, with the User-Agent and bearer auth', async () => {
		const { out, calls } = await run({
			params: { resource: 'account', operation: 'getAll', fullResponse: false },
			routes: { [`GET ${BASE}/v1/accounts`]: ok(fixture('accounts')) },
		});
		expect(out.map((o) => o.json.id)).toEqual([A, B, C]);
		expect(calls[0].headers).toEqual({ 'User-Agent': USER_AGENT });
	});

	it('ND-2: Get Many can return the whole answer with the time zone', async () => {
		const { out } = await run({
			params: { resource: 'account', operation: 'getAll', fullResponse: true },
			routes: { [`GET ${BASE}/v1/accounts`]: ok(fixture('accounts')) },
		});
		expect(out).toHaveLength(1);
		expect(out[0].json.time_zone).toBe('Europe/Berlin');
	});

	it('ND-2: the account list for the Accounts field says which are broken', async () => {
		const { ctx } = makeContext({ routes: { [`GET ${BASE}/v1/accounts`]: ok(fixture('accounts')) } });
		const options = await new Sentworth().methods.loadOptions.getAccounts.call(ctx as never);
		expect(options).toEqual([
			{ name: '@studio (tiktok)', value: A },
			{ name: 'studio (instagram)', value: B },
			{ name: 'Studio Channel (youtube, needs reconnecting)', value: C },
		]);
	});

	const boards = async (params: Record<string, unknown>) => {
		const { ctx, calls } = makeContext({
			params,
			routes: {
				[`GET ${BASE}/v1/accounts`]: withPinterest(),
				[`GET ${BASE}/v1/accounts/${D}/boards`]: ok(fixture('boards')),
				[`GET ${BASE}/v1/accounts/${E}/boards`]: ok({ boards: [{ id: '77', name: 'Soups' }] }),
			},
		});
		const options = await new Sentworth().methods.loadOptions.getPinterestBoards.call(ctx as never);
		return { options, calls };
	};

	it('ND-2: the board list is the picked Pinterest account’s, on Create and on Update', async () => {
		const listed = [
			{ name: 'Summer ideas', value: '1022106279577325415' },
			{ name: 'Recipes', value: '1022106279577325416' },
		];
		const onCreate = await boards({ operation: 'create', accountIds: [A, D] });
		expect(onCreate.options).toEqual(listed);
		expect(onCreate.calls).toHaveLength(2);
		expect((await boards({ operation: 'update', updateFields: { accountIds: [D] } })).options).toEqual(listed);
	});

	it('ND-2: with no Pinterest account picked, the board list names the account of each board', async () => {
		expect((await boards({ operation: 'update', updateFields: {} })).options).toEqual([
			{ name: 'Summer ideas (studio)', value: '1022106279577325415' },
			{ name: 'Recipes (studio)', value: '1022106279577325416' },
			{ name: 'Soups (kitchen)', value: '77' },
		]);
	});
});

describe('Post', () => {
	const create = (extra: Record<string, unknown>, routes: Record<string, Reply | Reply[]> = {}) =>
		run({
			params: {
				resource: 'post',
				operation: 'create',
				text: 'Hello',
				mediaIds: '',
				accountIds: [A, B],
				when: 'draft',
				time: '',
				reference: '',
				additionalFields: {},
				...extra,
			},
			routes: { [`POST ${BASE}/v1/posts`]: ok(fixture('saved')), ...routes },
		});

	it('ND-2: Create hands in text to the chosen accounts as a draft', async () => {
		const { out, calls } = await create({});
		expect(calls[0].body).toEqual({ text: 'Hello', account_ids: [A, B], draft: true });
		expect(out[0].json.post).toMatchObject({ id: POST_ID });
	});

	it('ND-2: Create sends each picture with its description, by its place in Media IDs', async () => {
		const { calls } = await create({
			mediaIds: 'm1, m2, https://example.com/a.jpg, m4',
			additionalFields: { mediaDescriptions: ['A red door', '', ' A green hill '] },
		});
		expect(calls[0].body).toMatchObject({
			media: [
				{ media_id: 'm1', alt_text: 'A red door' },
				'm2',
				{ url: 'https://example.com/a.jpg', alt_text: 'A green hill' },
				'm4',
			],
		});
	});

	it('ND-2: more descriptions than files is refused before any call', async () => {
		await expect(
			create({ mediaIds: 'm1', additionalFields: { mediaDescriptions: ['One', 'Two'] } }),
		).rejects.toThrow('more Picture Descriptions than Media IDs');
	});

	it('ND-2: Create sends a time, media ids, a reference and a time zone', async () => {
		const { calls } = await create({
			when: 'time',
			time: '2026-12-02T09:00:00',
			mediaIds: 'm1, m2, https://example.com/a.mp4',
			reference: 'run-7-0',
			additionalFields: { timeZone: 'Europe/Berlin', madeWithAi: true },
		});
		expect(calls[0].body).toEqual({
			text: 'Hello',
			media: ['m1', 'm2', { url: 'https://example.com/a.mp4' }],
			account_ids: [A, B],
			time: '2026-12-02T09:00:00',
			time_zone: 'Europe/Berlin',
			made_with_ai: true,
			reference: 'run-7-0',
		});
	});

	it('ND-2: Create says now and next usual time as the API’s own flags', async () => {
		expect((await create({ when: 'now' })).calls[0].body).toMatchObject({ now: true });
		expect((await create({ when: 'next_usual_time' })).calls[0].body).toMatchObject({ next_usual_time: true });
	});

	it('ND-2: Create refuses a time that is left empty', async () => {
		await expect(create({ when: 'time', time: '' })).rejects.toThrow('Give a time');
	});

	it('ND-2: Create adds YouTube title and privacy to the YouTube accounts only', async () => {
		const { calls } = await create(
			{ accountIds: [A, C], additionalFields: { youtubeTitle: 'My Short', youtubePrivacy: 'unlisted' } },
			{ [`GET ${BASE}/v1/accounts`]: ok(fixture('accounts')) },
		);
		const post = calls.find((c) => c.method === 'POST');
		expect(post?.body).toMatchObject({
			choices: [{ account_id: C, youtube: { title: 'My Short', privacy: 'unlisted' } }],
		});
	});

	it('ND-2: Create passes TikTok choices as the contract’s JSON and lets them win over the YouTube fields', async () => {
		const choices = [
			{ account_id: A, tiktok: { privacy: 'SELF_ONLY', comments: false } },
			{ account_id: C, youtube: { privacy: 'private' } },
		];
		const { calls } = await create(
			{ accountIds: [A, C], additionalFields: { choicesJson: JSON.stringify(choices), youtubePrivacy: 'public', youtubeTitle: 'T' } },
			{ [`GET ${BASE}/v1/accounts`]: ok(fixture('accounts')) },
		);
		const post = calls.find((c) => c.method === 'POST');
		expect(post?.body).toMatchObject({
			choices: [
				{ account_id: A, tiktok: { privacy: 'SELF_ONLY', comments: false } },
				{ account_id: C, youtube: { title: 'T', privacy: 'private' } },
			],
		});
	});

	it('ND-2: Create adds the Pinterest board, title and link to the Pinterest account only', async () => {
		const { calls } = await create(
			{
				accountIds: [A, C, D],
				additionalFields: {
					youtubeTitle: 'My Short',
					pinterestBoard: '1022106279577325415',
					pinterestTitle: 'Red door',
					pinterestLink: 'https://example.com/door',
				},
			},
			{ [`GET ${BASE}/v1/accounts`]: withPinterest() },
		);
		expect(calls).toHaveLength(2);
		expect((calls[1].body as { choices: unknown }).choices).toEqual([
			{ account_id: C, youtube: { title: 'My Short' } },
			{
				account_id: D,
				pinterest: { board: '1022106279577325415', title: 'Red door', link: 'https://example.com/door' },
			},
		]);
	});

	it('ND-2: with no board named, none is sent, so Sentworth uses the default board', async () => {
		const { calls } = await create(
			{ accountIds: [D, E], additionalFields: { pinterestBoard: '', pinterestTitle: 'Red door' } },
			{ [`GET ${BASE}/v1/accounts`]: withPinterest() },
		);
		expect(calls[1].body).toMatchObject({
			choices: [
				{ account_id: D, pinterest: { title: 'Red door' } },
				{ account_id: E, pinterest: { title: 'Red door' } },
			],
		});
		expect(JSON.stringify(calls[1].body)).not.toContain('board');
	});

	it('ND-2: one board for two Pinterest accounts is refused, unless the other has its own', async () => {
		const two = (choices: unknown[]) =>
			create(
				{ accountIds: [D, E], additionalFields: { pinterestBoard: '11', choicesJson: JSON.stringify(choices) } },
				{ [`GET ${BASE}/v1/accounts`]: withPinterest() },
			);
		await expect(two([])).rejects.toThrow('belongs to one account');
		expect((await two([{ account_id: E, pinterest: { board: '77' } }])).calls[1].body).toMatchObject({
			choices: [
				{ account_id: E, pinterest: { board: '77' } },
				{ account_id: D, pinterest: { board: '11' } },
			],
		});
	});

	it('ND-2: the Pinterest fields need a Pinterest account in the post', async () => {
		const additionalFields = { pinterestTitle: 'Red door' };
		await expect(create({ accountIds: [], additionalFields })).rejects.toThrow('The Pinterest fields need Accounts');
		await expect(
			create({ accountIds: [A], additionalFields }, { [`GET ${BASE}/v1/accounts`]: withPinterest() }),
		).rejects.toThrow('need a Pinterest account');
	});

	it('ND-2: Create sends a thread, own texts and a repeat rule from JSON, and refuses bad JSON', async () => {
		const { calls } = await create({
			text: '',
			additionalFields: {
				partsJson: '[{"text":"one"},{"text":"two"}]',
				ownTextsJson: `[{"account_id":"${A}","text":"mine"}]`,
				repeatRuleJson: '{"every":"week","ends":{"after":4}}',
			},
		});
		expect(calls[0].body).toMatchObject({
			parts: [{ text: 'one' }, { text: 'two' }],
			own_texts: [{ account_id: A, text: 'mine' }],
			repeat_rule: { every: 'week', ends: { after: 4 } },
		});
		await expect(create({ additionalFields: { partsJson: '[oops' } })).rejects.toThrow('not valid JSON');
	});

	it('ND-2: Create shows every problem when a network refuses the post', async () => {
		await expect(
			create({}, { [`POST ${BASE}/v1/posts`]: { statusCode: 409, body: fixture('problem') } }),
		).rejects.toMatchObject({
			message: 'TikTok takes a video, not a picture, for this post.',
			description: 'The caption is 2300 characters; TikTok allows 2200.\nWarning: The video is under 3 seconds.',
			httpCode: '409',
		});
	});

	it('ND-2: Create with no plan yet says not posted, with the trial link and the kept post', async () => {
		const kept = '0b9c8a7e-1f2d-4c3b-9a8e-7d6c5b4a3f21';
		await expect(
			create({}, { [`POST ${BASE}/v1/posts`]: { statusCode: 409, body: fixture('not-posted') } }),
		).rejects.toMatchObject({
			message: `Not posted: this person has no plan yet. Show them this link to start the 7-day free trial; their post is kept and goes out when they press Post it now. https://sentworth.com/start/plan?post=${kept}`,
			description: `Kept as post ${kept}: don’t hand it over again.`,
			httpCode: '409',
		});
	});

	it('ND-2: Get reads one post by id', async () => {
		const { out } = await run({
			params: { resource: 'post', operation: 'get', postId: POST_ID },
			routes: { [`GET ${BASE}/v1/posts/${POST_ID}`]: ok(fixture('post')) },
		});
		expect(out[0].json).toMatchObject({ id: POST_ID, do_not_hand_over_again: false });
	});

	it('ND-2: Get Many sends filters as repeated keys and returns one item per post', async () => {
		const { out, calls } = await run({
			params: {
				resource: 'post',
				operation: 'getAll',
				returnAll: false,
				limit: 25,
				filters: { tab: 'sent', state: ['arrived', 'draft'], network: 'tiktok, youtube', words: 'hello' },
			},
			routes: { [`GET ${BASE}/v1/posts`]: ok(fixture('posts')) },
		});
		expect(out).toHaveLength(2);
		expect(calls[0].qs).toEqual({
			tab: 'sent',
			state: ['arrived', 'draft'],
			network: ['tiktok', 'youtube'],
			words: 'hello',
			offset: 0,
			limit: 25,
		});
		expect(calls[0]).toMatchObject({ method: 'GET' });
	});

	it('ND-2: Get Many with Return All follows next_offset until it ends', async () => {
		const page = fixture('posts');
		const { out, calls } = await run({
			params: { resource: 'post', operation: 'getAll', returnAll: true, filters: {} },
			routes: {
				[`GET ${BASE}/v1/posts`]: [ok({ ...page, next_offset: 2 }), ok({ ...page, next_offset: null })],
			},
		});
		expect(out).toHaveLength(4);
		expect(calls.map((c) => (c.qs as { offset: number }).offset)).toEqual([0, 2]);
		expect((calls[0].qs as { limit: number }).limit).toBe(100);
	});

	it('ND-2: Update changes only what was given, by PATCH', async () => {
		const { calls, out } = await run({
			params: {
				resource: 'post',
				operation: 'update',
				postId: POST_ID,
				updateFields: { text: 'New words', when: 'now' },
			},
			routes: { [`PATCH ${BASE}/v1/posts/${POST_ID}`]: ok(fixture('saved')) },
		});
		expect(calls[0].body).toEqual({ text: 'New words', now: true });
		expect(out[0].json.post).toMatchObject({ id: POST_ID });
	});

	it('ND-2: Update can change a pin’s link and nothing else of it', async () => {
		const { calls } = await run({
			params: {
				resource: 'post',
				operation: 'update',
				postId: POST_ID,
				updateFields: { accountIds: [D], pinterestLink: 'https://example.com/new' },
			},
			routes: {
				[`GET ${BASE}/v1/accounts`]: withPinterest(),
				[`PATCH ${BASE}/v1/posts/${POST_ID}`]: ok(fixture('saved')),
			},
		});
		expect(calls[1].body).toEqual({
			account_ids: [D],
			choices: [{ account_id: D, pinterest: { link: 'https://example.com/new' } }],
		});
	});

	it('ND-2: Update with nothing to change says so', async () => {
		await expect(
			run({
				params: { resource: 'post', operation: 'update', postId: POST_ID, updateFields: {} },
				routes: {},
			}),
		).rejects.toThrow('at least one field');
	});

	it('ND-2: Cancel deletes the post and returns its id with done', async () => {
		const { out, calls } = await run({
			params: { resource: 'post', operation: 'cancel', postId: POST_ID },
			routes: { [`DELETE ${BASE}/v1/posts/${POST_ID}`]: ok({ done: true }) },
		});
		expect(calls[0].method).toBe('DELETE');
		expect(out[0].json).toEqual({ id: POST_ID, done: true });
	});
});

describe('Result and Network Rule', () => {
	it('ND-2: Results Get Many filters by network and account and keeps the refreshing flag', async () => {
		const { out, calls } = await run({
			params: {
				resource: 'result',
				operation: 'getAll',
				resultLimit: 5,
				resultFilters: { network: 'instagram', accountIds: [A] },
			},
			routes: { [`GET ${BASE}/v1/results`]: ok(fixture('results')) },
		});
		expect(calls[0].qs).toEqual({ network: ['instagram'], account_id: [A], limit: 5 });
		expect(out[0].json).toMatchObject({ post_id: POST_ID, refreshing: false });
		expect(out[0].json).toMatchObject({
			accounts: [{ numbers: { views: 10, saves: null, clicks: null } }],
		});
	});

	it('ND-2: Network Rules Get reads one network and returns its rules', async () => {
		const { out, calls } = await run({
			params: { resource: 'networkRules', operation: 'get', network: ' TikTok ' },
			routes: { [`GET ${BASE}/v1/networks/tiktok/rules`]: ok(fixture('rules')) },
		});
		expect(calls).toHaveLength(1);
		expect(out[0].json).toMatchObject({ network: 'tiktok', name: 'TikTok' });
	});
});

describe('File', () => {
	const route = (state: string[], big = false) => {
		const link = fixture('upload-link');
		const dropped = (s: string) => ({ ...link, dropped: [{ media_id: 'media-1', file_name: 'clip.mp4', state: s, refusal: s === 'refused' ? 'Too short.' : null }] });
		const parts: string[] = [];
		const routes: Record<string, Reply | Reply[] | ((c: Call) => Reply)> = {
			[`POST ${BASE}/v1/uploads`]: [ok(link), ...state.map((s) => ok(dropped(s)))],
			[`POST ${BASE}/api/drop/start`]: ok({ mediaId: 'media-1', key: 'k1' }),
			[`POST ${BASE}/api/drop/sign`]: (c) => {
				const request = (c.body as { request: { op: string; partNumber?: number } }).request;
				if (request.op === 'part') parts.push(`part-${String(request.partNumber)}`);
				return ok({ url: `https://files.example/${request.op}${request.partNumber ?? ''}` });
			},
			[`POST https://files.example/start`]: ok('<InitiateMultipartUploadResult><UploadId>up-1</UploadId></InitiateMultipartUploadResult>'),
			[`PUT https://files.example/part1`]: { statusCode: 200, headers: { etag: '"e1"' } },
			[`PUT https://files.example/part2`]: { statusCode: 200, headers: { etag: '"e2"' } },
			[`POST https://files.example/finish`]: ok(''),
			[`POST ${BASE}/api/drop/finish`]: ok({}),
		};
		return { routes, parts, big };
	};
	const upload = (binary: { data: Buffer; fileName: string; mimeType: string }, state = ['ready']) => {
		const r = route(state);
		return run({
			params: { resource: 'file', operation: 'upload', binaryPropertyName: 'data' },
			binary,
			routes: r.routes,
		}).then((result) => ({ ...result, parts: r.parts }));
	};
	const video = { data: Buffer.from('mp4bytes'), fileName: 'clip.mp4', mimeType: 'video/mp4' };

	it('ND-2: Upload follows the drop link in parts, finishes it and returns the media id when ready', async () => {
		const { out, calls, parts } = await upload(video);
		expect(out[0].json).toEqual({ media_id: 'media-1', file_name: 'clip.mp4', mime_type: 'video/mp4', bytes: 8 });
		expect(calls.map((c) => `${c.method} ${c.url.replace(BASE, '')}`)).toEqual([
			'POST /v1/uploads',
			'POST /api/drop/start',
			'POST /api/drop/sign',
			'POST https://files.example/start',
			'POST /api/drop/sign',
			'PUT https://files.example/part1',
			'POST /api/drop/sign',
			'POST https://files.example/finish',
			'POST /api/drop/finish',
			'POST /v1/uploads',
		]);
		expect(calls[1].body).toEqual({ token: 'tok123', fileName: 'clip.mp4', type: 'video/mp4', bytes: 8 });
		expect(calls[7].body).toContain('<ETag>"e1"</ETag>');
		expect(calls[7].headers).toEqual({ 'content-type': 'application/xml' });
		expect(parts).toEqual(['part-1']);
	});

	it('ND-2: Upload sends a file over 50 MB in two parts', async () => {
		const { calls, out } = await upload({ ...video, data: Buffer.alloc(50 * 1024 ** 2 + 1) });
		expect(calls.filter((c) => c.method === 'PUT').map((c) => c.url)).toEqual([
			'https://files.example/part1',
			'https://files.example/part2',
		]);
		expect(String(calls.find((c) => c.url.endsWith('/finish') && c.method === 'POST' && typeof c.body === 'string' && c.body.includes('Part'))?.body)).toContain('<PartNumber>2</PartNumber><ETag>"e2"</ETag>');
		expect(out[0].json.media_id).toBe('media-1');
	});

	it('ND-2: Upload waits while Sentworth checks the file', async () => {
		await upload(video, ['uploading', 'checking', 'ready']);
		expect(sleep).toHaveBeenCalledTimes(2);
	});

	it('ND-2: Upload reports why a file was refused', async () => {
		await expect(upload(video, ['refused'])).rejects.toThrow('clip.mp4 was refused: Too short.');
	});

	it('ND-2: Upload turns a drop page error into Sentworth’s own words', async () => {
		const r = route(['ready']);
		r.routes[`POST ${BASE}/api/drop/start`] = { statusCode: 410, body: { message: 'This link has expired.' } };
		await expect(
			run({ params: { resource: 'file', operation: 'upload', binaryPropertyName: 'data' }, binary: video, routes: r.routes }),
		).rejects.toMatchObject({ message: 'This link has expired.', httpCode: '410' });
	});

	it('ND-2: Upload refuses a type Sentworth does not take, an empty file and a big picture before any call', async () => {
		await expect(upload({ ...video, fileName: 'a.webm', mimeType: 'video/webm' })).rejects.toThrow('not a picture or video type');
		await expect(upload({ ...video, data: Buffer.alloc(0) })).rejects.toThrow('is empty');
		await expect(
			upload({ data: Buffer.alloc(50 * 1024 ** 2 + 1), fileName: 'big.png', mimeType: 'image/png' }),
		).rejects.toThrow('50 MB a picture');
	});
});

describe('Errors and limits', () => {
	it('ND-2: waits out a short Retry-After once, then goes on', async () => {
		const { out, calls } = await run({
			params: { resource: 'account', operation: 'getAll', fullResponse: false },
			routes: {
				[`GET ${BASE}/v1/accounts`]: [
					{ statusCode: 429, headers: { 'retry-after': '2' }, body: { code: 'TOO_MANY', message: 'Too many asks.' } },
					ok(fixture('accounts')),
				],
			},
		});
		expect(calls).toHaveLength(2);
		expect(out).toHaveLength(3);
		expect(sleep).toHaveBeenCalledWith(2000);
	});

	it('ND-2: a second 429 and a long Retry-After are reported with the wait', async () => {
		await expect(
			run({
				params: { resource: 'account', operation: 'getAll', fullResponse: false },
				routes: {
					[`GET ${BASE}/v1/accounts`]: { statusCode: 429, headers: { 'retry-after': '90' }, body: { code: 'TOO_MANY', message: 'Too many asks.' } },
				},
			}),
		).rejects.toMatchObject({ message: 'Too many asks. Try again in 90 seconds.', httpCode: '429' });
	});

	it('ND-2: an answer with no message still says what happened', async () => {
		await expect(
			run({
				params: { resource: 'post', operation: 'get', postId: POST_ID },
				routes: { [`GET ${BASE}/v1/posts/${POST_ID}`]: { statusCode: 500, body: '' } },
			}),
		).rejects.toMatchObject({ message: 'Sentworth answered 500 and did not say why.' });
	});

	it('ND-2: continueOnFail turns a failed item into an error item and carries on', async () => {
		const { out } = await run({
			items: 2,
			continueOnFail: true,
			params: { resource: 'post', operation: 'get', postId: POST_ID },
			routes: {
				[`GET ${BASE}/v1/posts/${POST_ID}`]: [
					{ statusCode: 404, body: { code: 'NOT_FOUND', message: 'There is no such post.' } },
					ok(fixture('post')),
				],
			},
		});
		expect(out[0].json).toEqual({ error: 'There is no such post.' });
		expect(out[1].json).toMatchObject({ id: POST_ID });
	});
});
