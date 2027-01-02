import type { INodeProperties } from 'n8n-workflow';

const on = (resource: string, operations?: string[]) => ({
	show: { resource: [resource], ...(operations ? { operation: operations } : {}) },
});

const STATES = [
	['Draft', 'draft'],
	['Scheduled', 'scheduled'],
	['Sending', 'sending'],
	['Arrived', 'arrived'],
	['Did Not Arrive', 'did_not_arrive'],
	['Sent, Not Confirmed', 'not_confirmed'],
	['Will Not Go Out', 'will_not_go_out'],
	['Paused', 'paused'],
	['Needs Reconnecting', 'reconnect'],
	['Waiting For Yes', 'waiting_for_yes'],
].map(([name, value]) => ({ name, value }));

const accountsList = (name: string, displayName: string): INodeProperties => ({
	displayName,
	name,
	type: 'multiOptions',
	description: 'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	typeOptions: { loadOptionsMethod: 'getAccounts' },
	default: [],
});

// What a hand-in can carry besides its words and accounts; shared by Create and Update.
const extras: INodeProperties[] = [
	{
		displayName: 'Time Zone',
		name: 'timeZone',
		type: 'string',
		default: '',
		placeholder: 'Europe/Berlin',
		description: 'The zone a time without an offset is read in. Left out, it is your Sentworth time zone.',
	},
	{
		displayName: 'Group',
		name: 'group',
		type: 'string',
		default: '',
		description: 'The name of an account group in Sentworth, to post to all of its accounts',
	},
	{
		displayName: 'Networks',
		name: 'networks',
		type: 'string',
		default: '',
		placeholder: 'tiktok, youtube',
		description: 'Comma-separated network names, to post to every connected account of them',
	},
	{
		displayName: 'Picture Descriptions',
		name: 'mediaDescriptions',
		type: 'string',
		typeOptions: { multipleValues: true, multipleValueButtonText: 'Add Description' },
		default: [],
		description:
			'A description (alt text) for each picture, in the order of Media IDs, up to 1,000 characters each. Leave one empty for a file with none. Goes to X, LinkedIn, Bluesky, Instagram, Facebook Pages, Threads and Pinterest (up to 500 there).',
	},
	{
		displayName: 'Made With AI',
		name: 'madeWithAi',
		type: 'boolean',
		default: false,
		description: 'Whether to mark the post as made with AI where the network has a mark for it',
	},
	{
		displayName: 'Leave Signatures Off',
		name: 'leaveSignaturesOff',
		type: 'boolean',
		default: false,
		description: 'Whether to leave your own signatures off this post',
	},
	{
		displayName: 'YouTube Title',
		name: 'youtubeTitle',
		type: 'string',
		default: '',
		description: 'The title of the video on every YouTube account in the post. Left out, it is the first line of the text.',
	},
	{
		displayName: 'YouTube Privacy',
		name: 'youtubePrivacy',
		type: 'options',
		options: [
			{ name: 'Public', value: 'public' },
			{ name: 'Unlisted', value: 'unlisted' },
			{ name: 'Private', value: 'private' },
		],
		default: 'public',
		description: 'Who can watch the video on every YouTube account in the post',
	},
	{
		displayName: 'YouTube Made For Kids',
		name: 'youtubeMadeForKids',
		type: 'boolean',
		default: false,
		description: 'Whether the video on every YouTube account in the post is made for kids',
	},
	{
		displayName: 'Pinterest Board Name or ID',
		name: 'pinterestBoard',
		type: 'options',
		typeOptions: {
			loadOptionsMethod: 'getPinterestBoards',
			loadOptionsDependsOn: ['accountIds', 'updateFields.accountIds'],
		},
		default: '',
		description:
			'The board the pin goes on. Left out, it is the account’s default board on Sentworth. For several Pinterest accounts, name each one’s board in Choices Per Account. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		displayName: 'Pinterest Title',
		name: 'pinterestTitle',
		type: 'string',
		default: '',
		description:
			'The title of the pin on every Pinterest account in the post, up to 100 characters. Left out, the pin has no title. If the board and link are left out too, the title is the first line of the text.',
	},
	{
		displayName: 'Pinterest Link',
		name: 'pinterestLink',
		type: 'string',
		default: '',
		placeholder: 'https://example.com/page',
		description: 'The page the pin opens, on every Pinterest account in the post. Left out, the pin has no link.',
	},
	{
		displayName: 'Choices Per Account (JSON)',
		name: 'choicesJson',
		type: 'json',
		default: '',
		placeholder:
			'[{"account_id":"…","tiktok":{"privacy":"PUBLIC_TO_EVERYONE","comments":true},"instagram":{"kind":"story"}}]',
		description:
			'A list of one object per account with its own choices: tiktok (privacy, comments, duet, stitch, disclose, yourBrand, brandedContent, inbox), youtube (title, made_for_kids, privacy, cover_media_id), instagram or facebook (kind), pinterest (board, title, link). What is left out takes Sentworth’s default.',
	},
	{
		displayName: 'Thread Parts (JSON)',
		name: 'partsJson',
		type: 'json',
		default: '',
		placeholder: '[{"text":"First part","media":["<media ID>"]},{"text":"Second part"}]',
		description: 'A thread: a list of parts, each with text and media. Used instead of Text and Media IDs.',
	},
	{
		displayName: 'Own Texts (JSON)',
		name: 'ownTextsJson',
		type: 'json',
		default: '',
		placeholder: '[{"account_id":"…","text":"Words just for this account"}]',
		description: 'Words just for one account, instead of the post’s text',
	},
	{
		displayName: 'Repeat Rule (JSON)',
		name: 'repeatRuleJson',
		type: 'json',
		default: '',
		placeholder: '{"every":"week","ends":{"after":4}}',
		description: 'Repeats the post: every is day, days, week, two_weeks or month; ends is {"after": n} or {"on": "YYYY-MM-DD"}',
	},
];

const whenOptions = [
	{ name: 'Draft', value: 'draft', description: 'Save it without posting' },
	{ name: 'At a Time', value: 'time', description: 'Post at the time you give' },
	{ name: 'Next Usual Time', value: 'next_usual_time', description: 'The next usual time of each account' },
	{ name: 'Now', value: 'now', description: 'Post at once' },
];

export const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Account', value: 'account' },
			{ name: 'File', value: 'file' },
			{ name: 'Network Rule', value: 'networkRules' },
			{ name: 'Post', value: 'post' },
			{ name: 'Result', value: 'result' },
		],
		default: 'post',
	},

	// Account
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: on('account'),
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many accounts',
				description: 'List your connected accounts with their IDs, groups and what is left today',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Return Full Response',
		name: 'fullResponse',
		type: 'boolean',
		displayOptions: on('account', ['getAll']),
		default: false,
		description:
			'Whether to return one item with the accounts, the groups, your time zone and the time now, instead of one item per account',
	},

	// File
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: on('file'),
		options: [
			{
				name: 'Upload',
				value: 'upload',
				action: 'Upload a picture or video',
				description: 'Put a picture or video on Sentworth and get its media ID for a post',
			},
		],
		default: 'upload',
	},
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		displayOptions: on('file', ['upload']),
		default: 'data',
		hint: 'The name of the input field that holds the file (png, jpg, gif, webp, mp4 or mov)',
	},

	// Network rules
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: on('networkRules'),
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get the rules of a network',
				description: 'The limits and rules of one network: lengths, files, replies, gaps and daily posts',
			},
		],
		default: 'get',
	},
	{
		displayName: 'Network',
		name: 'network',
		type: 'string',
		required: true,
		displayOptions: on('networkRules', ['get']),
		default: '',
		placeholder: 'tiktok',
		description: 'The network’s name, as the Network Rules page of Sentworth gives it, for example x, instagram, tiktok or youtube',
	},

	// Post
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: on('post'),
		options: [
			{ name: 'Cancel', value: 'cancel', action: 'Cancel a post', description: 'Cancel a post that has not gone out yet' },
			{ name: 'Create', value: 'create', action: 'Create a post', description: 'Hand in a post, a thread or a draft to your accounts' },
			{ name: 'Get', value: 'get', action: 'Get a post', description: 'One post with each account’s result and any link' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many posts', description: 'Posts newest first, with filters' },
			{ name: 'Update', value: 'update', action: 'Update a post', description: 'Change a post that has not gone out yet' },
		],
		default: 'create',
	},
	{
		displayName: 'Post ID',
		name: 'postId',
		type: 'string',
		required: true,
		displayOptions: on('post', ['get', 'update', 'cancel']),
		default: '',
	},
	{
		...accountsList('accountIds', 'Accounts'),
		displayOptions: on('post', ['create']),
	},
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 4 },
		displayOptions: on('post', ['create']),
		default: '',
		description: 'The words of the post. Sentworth adds your own signatures.',
	},
	{
		displayName: 'Media IDs',
		name: 'mediaIds',
		type: 'string',
		displayOptions: on('post', ['create']),
		default: '',
		placeholder: '={{ $json.media_id }}',
		description: 'Comma-separated IDs from the File Upload step, in order. An https address of a public file works too.',
	},
	{
		displayName: 'When',
		name: 'when',
		type: 'options',
		displayOptions: on('post', ['create']),
		options: whenOptions,
		default: 'draft',
		description: 'When the post goes out. Draft saves it without posting.',
	},
	{
		displayName: 'Time',
		name: 'time',
		type: 'dateTime',
		displayOptions: { show: { resource: ['post'], operation: ['create'], when: ['time'] } },
		default: '',
		description: 'A time with its zone, or a local time that is read in the time zone below or in yours',
	},
	{
		displayName: 'Reference',
		name: 'reference',
		type: 'string',
		displayOptions: on('post', ['create']),
		default: '',
		placeholder: '={{ $execution.ID }}-{{ $itemIndex }}',
		description:
			'A key you choose so a retry makes one post, not two: the same reference and request give the first answer back',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		displayOptions: on('post', ['create']),
		default: {},
		options: extras,
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		displayOptions: on('post', ['update']),
		default: {},
		options: [
			accountsList('accountIds', 'Accounts'),
			{ displayName: 'Text', name: 'text', type: 'string', typeOptions: { rows: 4 }, default: '', description: 'The new words of the post' },
			{
				displayName: 'Media IDs',
				name: 'mediaIds',
				type: 'string',
				default: '',
				description: 'Comma-separated IDs from the File Upload step, in order',
			},
			{
				displayName: 'When',
				name: 'when',
				type: 'options',
				options: whenOptions,
				default: 'time',
				description: 'Now sends the post at once',
			},
			{
				displayName: 'Time',
				name: 'time',
				type: 'dateTime',
				default: '',
				description: 'The new time, used when When is At a Time',
			},
			...extras,
		],
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		displayOptions: on('post', ['getAll']),
		default: false,
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100 },
		displayOptions: { show: { resource: ['post'], operation: ['getAll'], returnAll: [false] } },
		default: 50,
		description: 'Max number of results to return',
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		displayOptions: on('post', ['getAll']),
		default: {},
		options: [
			{ displayName: 'From', name: 'from', type: 'dateTime', default: '' },
			{
				displayName: 'Made By',
				name: 'madeBy',
				type: 'multiOptions',
				options: [
					{ name: 'Assistant', value: 'assistant' },
					{ name: 'Person', value: 'person' },
					{ name: 'Program', value: 'program' },
				],
				default: [],
			},
			{
				displayName: 'Network',
				name: 'network',
				type: 'string',
				default: '',
				placeholder: 'tiktok, youtube',
				description: 'Comma-separated network names',
			},
			{ displayName: 'State', name: 'state', type: 'multiOptions', options: STATES, default: [] },
			{
				displayName: 'Tab',
				name: 'tab',
				type: 'options',
				options: [
					{ name: 'All', value: 'all' },
					{ name: 'Attention', value: 'attention' },
					{ name: 'Drafts', value: 'drafts' },
					{ name: 'Sent', value: 'sent' },
				],
				default: 'all',
			},
			{ displayName: 'To', name: 'to', type: 'dateTime', default: '' },
			{ displayName: 'Words', name: 'words', type: 'string', default: '', description: 'Text to find in the posts' },
		],
	},

	// Result
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: on('result'),
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many results',
				description: 'Views, likes and comments (and saves and link clicks, where a network counts them) of posts that arrived in the last 30 days',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Limit',
		name: 'resultLimit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 50 },
		displayOptions: on('result', ['getAll']),
		default: 50,
		description: 'Max number of results to return',
	},
	{
		displayName: 'Filters',
		name: 'resultFilters',
		type: 'collection',
		placeholder: 'Add Filter',
		displayOptions: on('result', ['getAll']),
		default: {},
		options: [
			{
				displayName: 'Network',
				name: 'network',
				type: 'string',
				default: '',
				placeholder: 'instagram, youtube',
				description: 'Comma-separated network names',
			},
			accountsList('accountIds', 'Accounts'),
		],
	},
];
