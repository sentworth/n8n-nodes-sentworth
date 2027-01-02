# Changelog

## 0.4.0

- Pinterest, the eleventh network. Create and Update have Pinterest Board (a list read from your account, or an ID), Pinterest Title and Pinterest Link, all optional. With no board, the pin goes to the account's default board on Sentworth.
- Choices Per Account takes `pinterest` with board, title and link, for a different board on each account.
- Picture Descriptions go to Pinterest too, up to 500 characters there.

## 0.3.2

- The package names support@sentworth.com as its author, an address that is read. The node itself is unchanged.

## 0.3.1

- The readme names all ten networks, Telegram and Discord included. The node itself is unchanged.

## 0.3.0

- Results Get Many: each account's numbers carry saves and link clicks (null where a network doesn't count them), as Sentworth's API now returns them.

## 0.2.1

- Create with no plan yet: Sentworth may answer "Not posted" with the trial link while it keeps the post; the error now names the kept post, so a workflow doesn't hand it in again.

## 0.2.0

- Picture Descriptions on Create and Update: a description (alt text) for each picture, in the order of Media IDs. Sentworth sends it to X, LinkedIn, Bluesky, Instagram, Facebook Pages and Threads.
- Video now goes to X, LinkedIn and Bluesky too; nothing to change in a workflow.

## 0.1.0

- The Sentworth node, its credential and one template.
