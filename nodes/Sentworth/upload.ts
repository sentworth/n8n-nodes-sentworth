import type { IDataObject, IExecuteFunctions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

import { sentworthRequest } from './GenericFunctions';
import { BASE_URL, USER_AGENT } from './version';

const PART_BYTES = 50 * 1024 ** 2;
const CHECK_EVERY_MS = 2000;
const CHECK_FOR_MS = 120_000;
// Sentworth reads a picture whole to check it, so it refuses one over 50 MB.
const PICTURE_MAX_BYTES = 50 * 1024 ** 2;

// The types Sentworth's own file check reads: there is no webm.
const TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	mp4: 'video/mp4',
	m4v: 'video/mp4',
	mov: 'video/quicktime',
};
export const FILE_WORDS = 'png, jpg, gif, webp, mp4, mov';
const MIME_TYPES = new Set(Object.values(TYPES));

export function fileType(fileName: string, mimeType: string): string | undefined {
	const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
	if (fileName.includes('.') && TYPES[extension]) return TYPES[extension];
	const mime = mimeType.toLowerCase();
	return mime === 'video/x-m4v' ? 'video/mp4' : MIME_TYPES.has(mime) ? mime : undefined;
}

type Reply = { statusCode: number; headers: IDataObject; body: unknown };

function fail(ctx: IExecuteFunctions, message: string, status?: number): never {
	throw new NodeApiError(ctx.getNode(), {} as JsonObject, {
		message,
		httpCode: status === undefined ? undefined : String(status),
	});
}

// The drop page's own requests: the token from the link's address is the whole key.
async function drop<T>(ctx: IExecuteFunctions, name: string, body: IDataObject): Promise<T> {
	const reply = (await ctx.helpers.httpRequest({
		method: 'POST',
		url: `${BASE_URL}/api/drop/${name}`,
		headers: { 'User-Agent': USER_AGENT },
		body,
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as Reply;
	const json = (reply.body && typeof reply.body === 'object' ? reply.body : {}) as {
		message?: string;
		data?: { message?: string };
	};
	if (reply.statusCode >= 400)
		fail(
			ctx,
			json.data?.message ?? json.message ?? `The upload page answered ${String(reply.statusCode)}.`,
			reply.statusCode,
		);
	return json as T;
}

async function toStorage(
	ctx: IExecuteFunctions,
	method: 'POST' | 'PUT',
	url: string,
	body?: Buffer | string,
	contentType?: string,
): Promise<Reply> {
	const reply = (await ctx.helpers.httpRequest({
		method,
		url,
		body,
		headers: contentType ? { 'content-type': contentType } : undefined,
		encoding: 'text',
		json: false,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as Reply;
	if (reply.statusCode >= 400)
		fail(
			ctx,
			`The file’s storage refused part of the upload (${String(reply.statusCode)}). Try again.`,
			reply.statusCode,
		);
	return reply;
}

type Dropped = { media_id: string; state: string; refusal: string | null };
type Link = { url: string; max_bytes: number; dropped: Dropped[] };

export async function uploadFile(
	ctx: IExecuteFunctions,
	itemIndex: number,
	binaryProperty: string,
): Promise<IDataObject> {
	const binary = ctx.helpers.assertBinaryData(itemIndex, binaryProperty);
	const buffer = await ctx.helpers.getBinaryDataBuffer(itemIndex, binaryProperty);
	const name = binary.fileName ?? `${binaryProperty}.${binary.fileExtension ?? ''}`;
	const type = fileType(binary.fileName ?? '', binary.mimeType) ?? fileType(`x.${binary.fileExtension ?? ''}`, binary.mimeType);
	const bad = (message: string) => new NodeOperationError(ctx.getNode(), message, { itemIndex });
	if (!type)
		throw bad(`${name} is not a picture or video type Sentworth takes (${FILE_WORDS}).`);
	if (buffer.length === 0) throw bad(`${name} is empty, so there is nothing to upload.`);
	if (type.startsWith('image/') && buffer.length > PICTURE_MAX_BYTES)
		throw bad(`${name} is bigger than the 50 MB a picture can be.`);

	const link = (await sentworthRequest(ctx, 'POST', '/v1/uploads')) as unknown as Link;
	const token = link.url.split('/').filter(Boolean).pop() ?? '';
	if (buffer.length > link.max_bytes)
		throw bad(
			`${name} is bigger than the ${String(Math.round(link.max_bytes / 1024 ** 2))} MB a file can be.`,
		);

	const { mediaId, key } = await drop<{ mediaId: string; key: string }>(ctx, 'start', {
		token,
		fileName: name,
		type,
		bytes: buffer.length,
	});
	const sign = async (request: IDataObject) =>
		(await drop<{ url: string }>(ctx, 'sign', { token, request })).url;

	const started = await toStorage(ctx, 'POST', await sign({ op: 'start', key }));
	const uploadId = /<UploadId>([^<]+)<\/UploadId>/.exec(String(started.body))?.[1];
	if (!uploadId) fail(ctx, 'The file’s storage did not start the upload. Try again.');

	const etags: string[] = [];
	for (let offset = 0, n = 1; offset < buffer.length; offset += PART_BYTES, n += 1) {
		const done = await toStorage(
			ctx,
			'PUT',
			await sign({ op: 'part', key, uploadId, partNumber: n }),
			buffer.subarray(offset, offset + PART_BYTES),
		);
		etags.push(String(done.headers.etag ?? ''));
	}
	const xml = `<CompleteMultipartUpload>${etags
		.map((tag, i) => `<Part><PartNumber>${String(i + 1)}</PartNumber><ETag>${tag}</ETag></Part>`)
		.join('')}</CompleteMultipartUpload>`;
	await toStorage(ctx, 'POST', await sign({ op: 'finish', key, uploadId }), xml, 'application/xml');
	await drop(ctx, 'finish', { token, mediaId });

	let waited = 0;
	for (;;) {
		const now = (await sentworthRequest(ctx, 'POST', '/v1/uploads')) as unknown as Link;
		const file = now.dropped.find((d) => d.media_id === mediaId);
		if (file?.state === 'ready')
			return { media_id: mediaId, file_name: name, mime_type: type, bytes: buffer.length };
		if (file?.state === 'refused')
			throw bad(`${name} was refused: ${file.refusal ?? 'it can’t be used.'}`);
		if (waited >= CHECK_FOR_MS)
			throw bad(`Sentworth is still checking ${name}. Run the step again later to see its state.`);
		await sleep(CHECK_EVERY_MS);
		waited += CHECK_EVERY_MS;
	}
}
