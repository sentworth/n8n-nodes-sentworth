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

type Choice = IDataObject & { account_id?: string; youtube?: IDataObject };

// The "YouTube ..." fields apply to each YouTube account in the post, so the account list says which those are.
async function youtubeChoices(
	ctx: Context,
	accountIds: string[],
	youtube: IDataObject,
	given: Choice[],
	itemIndex: number,
): Promise<Choice[]> {
	const { accounts } = (await sentworthRequest(ctx, 'GET', '/v1/accounts')) as {
		accounts: Array<{ id: string; network: string }>;
	};
	const channels = accounts.filter((a) => a.network === 'youtube' && accountIds.includes(a.id));
	if (!channels.length)
		throw new NodeOperationError(ctx.getNode(), 'The YouTube fields need a YouTube account in the post.', {
			itemIndex,
		});
	const merged = new Map(given.map((c) => [c.account_id, c]));
	for (const { id } of channels) {
		const own = merged.get(id) ?? { account_id: id };
		merged.set(id, { ...own, youtube: { ...youtube, ...(own.youtube ?? {}) } });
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
	if (Object.keys(youtube).length) {
		if (!accountIds.length) throw bad('The YouTube fields need Accounts to be chosen.');
		choices = await youtubeChoices(ctx, accountIds, youtube, choices, itemIndex);
	}
	if (choices.length) body.choices = choices;
	return body;
}
