import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription, JsonObject
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { sentworthRequest } from './GenericFunctions';
import { buildHandIn } from './handIn';
import { properties } from './description';
import { uploadFile } from './upload';

const names = (value: unknown) =>
	String(value ?? '')
		.split(',')
		.map((one) => one.trim())
		.filter(Boolean);

const only = (qs: IDataObject) =>
	Object.fromEntries(
		Object.entries(qs).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)),
	);

export class Sentworth implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Sentworth',
		name: 'sentworth',
		icon: { light: 'file:sentworth.svg', dark: 'file:sentworth.dark.svg' },
		group: ['output'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Schedule posts to your social accounts through Sentworth',
		defaults: { name: 'Sentworth' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'sentworthApi', required: true }],
		properties,
	};

	methods = {
		loadOptions: {
			async getAccounts(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const { accounts } = (await sentworthRequest(this, 'GET', '/v1/accounts')) as {
					accounts: Array<{ id: string; name: string; network: string; state: string }>;
				};
				return accounts.map((a) => ({
					name: `${a.name} (${a.network}${a.state === 'broken' ? ', needs reconnecting' : ''})`,
					value: a.id,
				}));
			},
			async getPinterestBoards(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const field = this.getCurrentNodeParameter('operation') === 'update' ? 'updateFields.accountIds' : 'accountIds';
				const picked = this.getCurrentNodeParameter(field) ?? [];
				const { accounts } = (await sentworthRequest(this, 'GET', '/v1/accounts')) as {
					accounts: Array<{ id: string; name: string; network: string }>;
				};
				const all = accounts.filter((a) => a.network === 'pinterest');
				const chosen = all.filter((a) => (picked as string[]).includes(a.id));
				const shown = chosen.length ? chosen : all;
				const lists = await Promise.all(
					shown.map(async (a) => {
						const { boards } = (await sentworthRequest(this, 'GET', `/v1/accounts/${a.id}/boards`)) as {
							boards: Array<{ id: string; name: string }>;
						};
						return boards.map((b) => ({ name: shown.length > 1 ? `${b.name} (${a.name})` : b.name, value: b.id }));
					}),
				);
				return lists.flat();
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const pair = { item: i };
				const push = (rows: IDataObject[]) =>
					rows.forEach((json) => out.push({ json, pairedItem: pair }));

				if (resource === 'account' && operation === 'getAll') {
					const data = await sentworthRequest(this, 'GET', '/v1/accounts');
					if (this.getNodeParameter('fullResponse', i, false) as boolean) push([data]);
					else push((data.accounts as IDataObject[]) ?? []);
				} else if (resource === 'file' && operation === 'upload') {
					const property = this.getNodeParameter('binaryPropertyName', i) as string;
					push([await uploadFile(this, i, property)]);
				} else if (resource === 'networkRules' && operation === 'get') {
					const network = (this.getNodeParameter('network', i) as string).trim().toLowerCase();
					const data = await sentworthRequest(this, 'GET', `/v1/networks/${encodeURIComponent(network)}/rules`);
					push((data.networks as IDataObject[]) ?? []);
				} else if (resource === 'result' && operation === 'getAll') {
					const filters = this.getNodeParameter('resultFilters', i, {}) as IDataObject;
					const data = await sentworthRequest(this, 'GET', '/v1/results', {
						qs: only({
							network: names(filters.network),
							account_id: filters.accountIds as string[],
							limit: this.getNodeParameter('resultLimit', i) as number,
						}),
					});
					push(((data.results as IDataObject[]) ?? []).map((r) => ({ ...r, refreshing: data.refreshing })));
				} else if (resource === 'post') {
					if (operation === 'create') {
						const fields = {
							text: this.getNodeParameter('text', i, '') as string,
							mediaIds: this.getNodeParameter('mediaIds', i, '') as string,
							accountIds: this.getNodeParameter('accountIds', i, []) as string[],
							when: this.getNodeParameter('when', i) as string,
							time: this.getNodeParameter('time', i, '') as string,
							...(this.getNodeParameter('additionalFields', i, {}) as IDataObject),
						};
						const reference = (this.getNodeParameter('reference', i, '') as string).trim();
						const body = await buildHandIn(this, fields, i);
						if (reference) body.reference = reference;
						push([await sentworthRequest(this, 'POST', '/v1/posts', { body })]);
					} else if (operation === 'update') {
						const id = encodeURIComponent((this.getNodeParameter('postId', i) as string).trim());
						const fields = this.getNodeParameter('updateFields', i, {}) as IDataObject;
						const body = await buildHandIn(this, fields, i);
						if (!Object.keys(body).length)
							throw new NodeOperationError(this.getNode(), 'Add at least one field to change.', { itemIndex: i });
						push([await sentworthRequest(this, 'PATCH', `/v1/posts/${id}`, { body })]);
					} else if (operation === 'get') {
						const id = encodeURIComponent((this.getNodeParameter('postId', i) as string).trim());
						push([await sentworthRequest(this, 'GET', `/v1/posts/${id}`)]);
					} else if (operation === 'cancel') {
						const id = (this.getNodeParameter('postId', i) as string).trim();
						const data = await sentworthRequest(this, 'DELETE', `/v1/posts/${encodeURIComponent(id)}`);
						push([{ id, ...data }]);
					} else if (operation === 'getAll') {
						const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
						const returnAll = this.getNodeParameter('returnAll', i) as boolean;
						const wanted = returnAll ? Infinity : (this.getNodeParameter('limit', i) as number);
						const base = only({
							tab: filters.tab,
							state: filters.state as string[],
							network: names(filters.network),
							made_by: filters.madeBy as string[],
							words: filters.words,
							from: filters.from,
							to: filters.to,
						});
						let offset: number | null = 0;
						while (offset !== null) {
							const data = await sentworthRequest(this, 'GET', '/v1/posts', {
								qs: { ...base, offset, limit: Math.min(100, wanted - offset) },
							});
							push((data.posts as IDataObject[]) ?? []);
							const next: unknown = data.next_offset;
							offset = typeof next === 'number' && next < wanted ? next : null;
						}
					} else throw unknown(this, resource, operation, i);
				} else throw unknown(this, resource, operation, i);
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				throw asNodeError(this, error, i);
			}
		}
		return [out];
	}
}

const unknown = (ctx: IExecuteFunctions, resource: string, operation: string, itemIndex: number) =>
	new NodeOperationError(ctx.getNode(), `Unknown operation: ${resource} ${operation}`, { itemIndex });

const asNodeError = (ctx: IExecuteFunctions, error: unknown, itemIndex: number) =>
	error instanceof NodeApiError || error instanceof NodeOperationError
		? error
		: new NodeApiError(ctx.getNode(), error as JsonObject, { itemIndex });
