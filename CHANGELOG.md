# Changelog

## 0.3.1

- Create and Update: when Sentworth can only save a post that was meant to go out (no account connected on a network it names, or the plan has ended), the step now stops and says so, with the reason and a link, instead of looking finished. A post handed in as a Draft is unchanged.
- Reference: the field's example named a value n8n doesn't have. The README's example is now one key per run and item: `{{ $execution.id }}-{{ $itemIndex }}`.

## 0.3.0

- Results Get Many: each account's numbers carry saves and link clicks (null where a network doesn't count them), as Sentworth's API now returns them.

## 0.2.1

- Create with no plan yet: Sentworth may answer "Not posted" with the trial link while it keeps the post; the error now names the kept post, so a workflow doesn't hand it in again.

## 0.2.0

- Picture Descriptions on Create and Update: a description (alt text) for each picture, in the order of Media IDs. Sentworth sends it to X, LinkedIn, Bluesky, Instagram, Facebook Pages and Threads.
- Video now goes to X, LinkedIn and Bluesky too; nothing to change in a workflow.

## 0.1.0

- The Sentworth node, its credential and one template.
