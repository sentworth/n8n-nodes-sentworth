import { describe, expect, it } from 'vitest';

import { SentworthApi } from '../credentials/SentworthApi.credentials';
import { Sentworth } from '../nodes/Sentworth/Sentworth.node';
import { sentworthRequest } from '../nodes/Sentworth/GenericFunctions';
import { USER_AGENT, VERSION } from '../nodes/Sentworth/version';
import pkg from '../package.json';
import template from '../templates/one-video-to-three-networks.json';
import publishFlow from '../.github/workflows/publish.yml?raw';
import { fixture, makeContext, ok } from './harness';

const sources = import.meta.glob('../nodes/Sentworth/*.ts', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;


describe('package', () => {
	it('ND-1: is n8n-nodes-sentworth 0.2.1, MIT, from the sentworth repository', () => {
		expect(pkg.name).toBe('n8n-nodes-sentworth');
		expect(pkg.version).toBe('0.2.1');
		expect(pkg.license).toBe('MIT');
		expect(pkg.repository.url).toContain('github.com/sentworth/n8n-nodes-sentworth');
		expect(pkg.keywords).toContain('n8n-community-node-package');
		expect(pkg.n8n.n8nNodesApiVersion).toBe(1);
	});

	it('ND-1: has no run-time dependencies', () => {
		expect(pkg.dependencies ?? {}).toEqual({});
		expect(pkg.optionalDependencies ?? {}).toEqual({});
	});

	it('ND-1: names the version it sends in its User-Agent', () => {
		expect(VERSION).toBe(pkg.version);
		expect(USER_AGENT).toBe(`n8n-nodes-sentworth/${pkg.version}`);
	});

	it('ND-1: lists the credential and the node files it builds', () => {
		expect(pkg.n8n.credentials).toEqual(['dist/credentials/SentworthApi.credentials.js']);
		expect(pkg.n8n.nodes).toEqual(['dist/nodes/Sentworth/Sentworth.node.js']);
	});

	it('ND-1: publishes from a tag with provenance, through an OIDC token', () => {
		const flow = publishFlow;
		expect(flow).toContain('id-token: write');
		expect(flow).toContain("- '*.*.*'");
		expect(flow).toContain('npm run release');
	});

	it('ND-1: the node and its code touch no environment or files', () => {
		for (const code of Object.values(sources)) {
			expect(code).not.toMatch(/process\.env|from 'node:|require\('/);
		}
		expect(Object.keys(sources).length).toBeGreaterThan(4);
	});
});

describe('credential', () => {
	const credential = new SentworthApi();

	it('ND-1: asks for one hidden API key', () => {
		expect(credential.name).toBe('sentworthApi');
		expect(credential.displayName).toBe('Sentworth API');
		expect(credential.properties).toHaveLength(1);
		expect(credential.properties[0]).toMatchObject({ name: 'apiKey', typeOptions: { password: true } });
	});

	it('ND-1: sets the bearer header and the User-Agent', () => {
		expect(credential.authenticate).toMatchObject({
			type: 'generic',
			properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}', 'User-Agent': USER_AGENT } },
		});
	});

	it('ND-1: tests the key with GET /v1/accounts on sentworth.com', () => {
		expect(credential.test.request).toMatchObject({ baseURL: 'https://sentworth.com', url: '/v1/accounts', method: 'GET' });
	});

	it('ND-1: a good key gets the account list; a bad key is refused with Sentworth’s own words', async () => {
		const good = makeContext({ routes: { 'GET https://sentworth.com/v1/accounts': ok(fixture('accounts')) } });
		await expect(sentworthRequest(good.ctx as never, 'GET', '/v1/accounts')).resolves.toHaveProperty('accounts');
		const bad = makeContext({
			routes: {
				'GET https://sentworth.com/v1/accounts': {
					statusCode: 401,
					body: { code: 'UNAUTHORIZED', status: 401, message: 'That key is not valid.' },
				},
			},
		});
		await expect(sentworthRequest(bad.ctx as never, 'GET', '/v1/accounts')).rejects.toMatchObject({
			message: 'That key is not valid.',
			httpCode: '401',
		});
	});

	it('ND-1: the node uses the credential and can be an AI Agent tool', () => {
		const node = new Sentworth();
		expect(node.description.usableAsTool).toBe(true);
		expect(node.description.credentials).toEqual([{ name: 'sentworthApi', required: true }]);
	});
});

describe('template', () => {
	const names = template.nodes.map((n) => n.type);

	it('ND-2: the template goes from a Drive trigger through an upload to one post and a report', () => {
		expect(names).toEqual([
			'n8n-nodes-base.stickyNote',
			'n8n-nodes-base.googleDriveTrigger',
			'n8n-nodes-base.googleDrive',
			'n8n-nodes-sentworth.sentworth',
			'n8n-nodes-sentworth.sentworth',
			'n8n-nodes-base.splitOut',
			'n8n-nodes-base.set',
		]);
		const post = template.nodes.find((n) => n.name === 'Post The Video');
		expect(post.parameters.accountIds).toContain('PICK-TIKTOK-ACCOUNT-ID');
		expect(post.parameters.accountIds).toContain('PICK-YOUTUBE-ACCOUNT-ID');
	});

	it('ND-2: the template holds no credentials, pinned data or real ids', () => {
		const text = JSON.stringify(template);
		expect(template.pinData).toEqual({});
		expect(text).not.toMatch(/"credentials"/);
		expect(text).not.toMatch(/bearer|api[_-]?key/i);
	});
});
