import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
	Icon,
} from 'n8n-workflow';

import { BASE_URL, USER_AGENT } from '../nodes/Sentworth/version';

export class SentworthApi implements ICredentialType {
	name = 'sentworthApi';

	displayName = 'Sentworth API';

	icon: Icon = {
		light: 'file:../nodes/Sentworth/sentworth.svg',
		dark: 'file:../nodes/Sentworth/sentworth.dark.svg',
	};

	documentationUrl = 'https://github.com/sentworth/n8n-nodes-sentworth#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Make a key in Sentworth: open Assistants and programs, choose Skill and command line, and press Make a key',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
				'User-Agent': USER_AGENT,
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: BASE_URL,
			url: '/v1/accounts',
			method: 'GET',
		},
	};
}
