import type { IDataObject } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { type Context, sentworthRequest } from './GenericFunctions';

const list = (value: unknown): string[] =>
	(Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.split(',') : [])
		.map((one) => one.trim())
		.filter(Boolean);

const json = (ctx: Context, name: string, value: unknown, itemIndex: number): unknown => {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value);
	} catch {
		throw new NodeOperationError(ctx.getNode(), `${name} is not valid JSON.`, { itemIndex });
	}
};

// A file by its id or a public https address, with its description when one was given for that place in the list.
const mediaRef = (one: string, alt: string | undefined) => {
	const described = alt ? { alt_text: alt } : {};
	if (/^https:\/\//i.test(one)) return { url: one, ...described };
	return alt ? { media_id: one, ...described } : one;
};

const descriptions = (value: unknown): string[] =>
	(Array.isArray(value) ? value : typeof value === 'string' && value !== '' ? [value] : []).map((one) =>
		String(one).trim(),
	);

type Choice = IDataObject & { account_id?: string; youtube?: IDataObject; pinterest?: IDataObject };

const NETWORK_FIELDS = [
	['youtube', 'YouTube'],
	['pinterest', 'Pinterest'],
] as const;

// The "YouTube ..." and "Pinterest ..." fields apply to each account of that network in the post, so the account list
// says which those are.
async function networkChoices(
	ctx: Context,
	accountIds: string[],
	fields: { youtube: IDataObject; pinterest: IDataObject },
	given: Choice[],
	itemIndex: number,
): Promise<Choice[]> {
	const bad = (message: string) => new NodeOperationError(ctx.getNode(), message, { itemIndex });
	const used = NETWORK_FIELDS.filter(([network]) => Object.keys(fields[network]).length);
	if (!used.length) return given;
	if (!accountIds.length) throw bad(`The ${used[0][1]} fields need Accounts to be chosen.`);
	const { accounts } = (await sentworthRequest(ctx, 'GET', '/v1/accounts')) as {
		accounts: Array<{ id: string; network: string }>;
	};
	const merged = new Map(given.map((c) => [c.account_id, c]));
	for (const [network, name] of used) {
		const chosen = accounts.filter((a) => a.network === network && accountIds.includes(a.id));
		if (!chosen.length) throw bad(`The ${name} fields need a ${name} account in the post.`);
		if (fields[network].board && chosen.filter((a) => !merged.get(a.id)?.pinterest?.board).length > 1)
			throw bad('A Pinterest board belongs to one account. Name each account’s board in Choices Per Account.');
		for (const { id } of chosen) {
			const own = merged.get(id) ?? { account_id: id };
			merged.set(id, { ...own, [network]: { ...fields[network], ...(own[network] ?? {}) } });
		}
	}
	return [...merged.values()];
}

// What the Create and Update steps both send: the post's words, media, accounts, time and choices.
export async function buildHandIn(
	ctx: Context,
	fields: IDataObject,
	itemIndex: number,
): Promise<IDataObject> {
	const body: IDataObject = {};
	const bad = (message: string) => new NodeOperationError(ctx.getNode(), message, { itemIndex });

	const parts = json(ctx, 'Thread Parts', fields.partsJson, itemIndex);
	if (parts !== undefined) body.parts = parts as IDataObject[];
	else {
		if (typeof fields.text === 'string' && fields.text !== '') body.text = fields.text;
		const alts = descriptions(fields.mediaDescriptions);
		const ids = list(fields.mediaIds);
		if (alts.length > ids.length) throw bad('There are more Picture Descriptions than Media IDs.');
		const media = ids.map((one, i) => mediaRef(one, alts[i]));
		if (media.length) body.media = media;
	}

	const accountIds = list(fields.accountIds);
	if (accountIds.length) body.account_ids = accountIds;
	const networks = list(fields.networks);
	if (networks.length) body.networks = networks;
	if (fields.group) body.group = fields.group as string;

	switch (fields.when) {
		case 'now':
			body.now = true;
			break;
		case 'draft':
			body.draft = true;
			break;
		case 'next_usual_time':
			body.next_usual_time = true;
			break;
		case 'time':
			if (!fields.time) throw bad('Give a time, or choose another option for When.');
			body.time = String(fields.time);
			break;
	}
	if (fields.timeZone) body.time_zone = fields.timeZone as string;
	if (fields.madeWithAi) body.made_with_ai = true;
	if (fields.leaveSignaturesOff) body.leave_signatures_off = true;

	const ownTexts = json(ctx, 'Own Texts', fields.ownTextsJson, itemIndex);
	if (ownTexts !== undefined) body.own_texts = ownTexts as IDataObject[];
	const repeat = json(ctx, 'Repeat Rule', fields.repeatRuleJson, itemIndex);
	if (repeat !== undefined) body.repeat_rule = repeat as IDataObject;

	let choices = (json(ctx, 'Choices Per Account', fields.choicesJson, itemIndex) ?? []) as Choice[];
	if (!Array.isArray(choices)) throw bad('Choices Per Account must be a list.');
	const youtube: IDataObject = {};
	if (fields.youtubeTitle) youtube.title = fields.youtubeTitle as string;
	if (fields.youtubePrivacy) youtube.privacy = fields.youtubePrivacy as string;
	if (fields.youtubeMadeForKids) youtube.made_for_kids = true;
	const pinterest: IDataObject = {};
	if (fields.pinterestBoard) pinterest.board = String(fields.pinterestBoard).trim();
	if (fields.pinterestTitle) pinterest.title = fields.pinterestTitle as string;
	if (fields.pinterestLink) pinterest.link = fields.pinterestLink as string;
	choices = await networkChoices(ctx, accountIds, { youtube, pinterest }, choices, itemIndex);
	if (choices.length) body.choices = choices;
	return body;
}
