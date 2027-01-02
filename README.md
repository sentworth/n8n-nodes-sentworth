# n8n-nodes-sentworth

An [n8n](https://n8n.io) community node for [Sentworth](https://sentworth.com/?utm_source=n8n-node&utm_medium=package&utm_content=readme), the scheduler that posts to TikTok, Instagram, YouTube, X, Facebook, Threads, LinkedIn, Bluesky, Pinterest, Telegram and Discord. Pick accounts from a list, upload a video, hand in a post, and read how it went, all from a workflow. It also works as a tool for n8n's AI Agent.

The node calls Sentworth's public REST API (`/v1`). Documentation for programs: https://sentworth.com/programs

## Install

Self-hosted n8n: open **Settings > Community nodes > Install**, enter `n8n-nodes-sentworth` and accept the prompt. n8n Cloud can use the node once n8n has verified it.

## Credentials

1. In Sentworth, open **Assistants and programs**, choose **Skill and command line** and press **Make a key**.
2. In n8n, add a **Sentworth API** credential and paste the key.

n8n tests the key by listing your accounts (`GET /v1/accounts`). A key never leaves your n8n instance except in the `Authorization` header sent to `https://sentworth.com`.

## The Sentworth step

| Resource | Operation | What it does |
| --- | --- | --- |
| Account | Get Many | Your connected accounts with ids, groups, what is left today on X and TikTok. One item per account, or the whole answer with your time zone. |
| File | Upload | Takes a file from an input binary field, uploads it through Sentworth's drop link, waits until Sentworth has checked it, and returns `media_id`. Takes png, jpg, gif, webp, mp4 and mov. |
| Post | Create | Hands in a post, a thread or a draft. |
| Post | Get | One post with each account's result and any link. |
| Post | Get Many | Posts newest first. Filters: tab, state, network, made by, words, dates. Return All follows the pages. |
| Post | Update | Changes a post that has not gone out. When = Now sends it at once. |
| Post | Cancel | Cancels a post that has not gone out. |
| Result | Get Many | Views, likes and comments (and saves and link clicks, where a network counts them) of posts that arrived in the last 30 days, filtered by network and account. |
| Network Rule | Get | The limits and rules of one network (lengths, files, replies, gaps, daily posts). |

### Create a post

- **Accounts**: choose from the list the node loads from your Sentworth, or give ids with an expression. A new network you connect shows up with no node update.
- **Text** and **Media IDs** (the `media_id` from File Upload, comma separated; a public https address works too).
- **When**: Draft (the default, nothing goes out), At a Time, Next Usual Time or Now. Exactly one applies. A time with no offset is read in your Sentworth time zone, or in Time Zone under Additional Fields.
- **Reference**: a key you choose, for example `{{ $execution.id }}`. The same reference with the same request makes one post, so a retry never doubles it.
- **Additional Fields**: Group, Networks, Picture Descriptions (alt text, one for each picture in the order of Media IDs, up to 1,000 characters, or 500 on Pinterest; leave one empty for a file with none), Made With AI, Leave Signatures Off, YouTube Title / Privacy / Made For Kids (applied to each YouTube account in the post), Pinterest Board / Title / Link (see below), and JSON fields that mirror the API for the rest: `Choices Per Account` (TikTok's privacy, comments, duet, stitch, disclose, branded content, inbox; Instagram and Facebook `kind`; YouTube cover; Pinterest board, title and link), `Thread Parts`, `Own Texts` and `Repeat Rule`.

**Pinterest**: a pin needs a picture or a video. Pick the board from the list, or give its ID with an expression. With no board, the pin goes to the default board you picked for the account on Sentworth's Accounts page. A board belongs to one account, so for several Pinterest accounts name each board in `Choices Per Account`: `[{"account_id":"…","pinterest":{"board":"…"}}]`.

A post that is "Sent, not confirmed" carries `do_not_hand_over_again: true`: it may already be live, so do not create it again.

### Errors and limits

Errors carry Sentworth's own message, and a network's reasons for refusing a post are listed in the error's description. A `429` with a `Retry-After` of up to 30 seconds is waited out once. Turn on **Continue On Fail** to get an `{ error }` item instead of stopping. Every request sends `User-Agent: n8n-nodes-sentworth/<version>`.

The upload holds the file in memory once; Sentworth takes files up to 500 MB (pictures up to 50 MB).

## Template

[`templates/one-video-to-three-networks.json`](templates/one-video-to-three-networks.json): watch a Google Drive folder, upload each new video once, post it to a TikTok, an Instagram and a YouTube account, then list each account's outcome. Import it with **Workflows > Import from file**, connect Google Drive, and replace the three `PICK-...-ACCOUNT-ID` placeholders by choosing your accounts. It starts as "Next Usual Time"; switch When to Draft to look first.

## Receiving call-backs

Sentworth can tell a program when a post finishes in any state, when an account needs reconnecting and when a "Reconnect by" date is near. There is one call-back address per person, set on the **Assistants and programs** page, so the node has no trigger; use n8n's own **Webhook** node:

1. Add a Webhook node (method POST) and copy its **Production URL** (it must be https and public).
2. Paste it as your call-back address on Assistants and programs. Sentworth shows the signing secret once; keep it.
3. Messages are signed as [Standard Webhooks](https://www.standardwebhooks.com): the headers `webhook-id`, `webhook-timestamp` and `webhook-signature` sign `id.timestamp.body`. Verify them in a Code or HTTP step if the workflow acts on money or deletes things. Answer with any 2xx; failures are retried at 1, 5 and 30 minutes, then 2, 6 and 24 hours.
4. The body carries the same words as the Post Get operation.

## Development

```
npm install
npm run lint
npm run build
npm test
```

Tests run the node against mocked requests and fixtures shaped like Sentworth's `/v1` answers; no network and no key are used.

This package copies parts of Sentworth's `/v1` and its upload steps. When those change, a new version of the package ships with them.

## License

[MIT](LICENSE)
