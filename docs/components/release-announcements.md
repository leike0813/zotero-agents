# Release announcements

## Publish a page

Copy [0.10.0.json](../../release-announcements/0.10.0.json) into the same directory
and name it after the first release that should show it, for example
`0.11.0.json`. The three-part version is the page ID. Leave existing files in
place. A release without a new page needs no change. Editing the text behind
an existing ID does not reset read history.

- Provide a title, intro and highlights in every locale under `addon/locale`.
  Use plain text. Each entry in `highlights` may be a plain string or a
  `{ "title": "...", "body": "..." }` object with a short heading and detail
  paragraph. An optional `notice` appears separately from the highlights.
- Optional `actions` open plugin preferences for official content (`content`),
  built-in Agent settings (`settings`), the assistant (`workspace`), help
  (`help`) or the [migration wizard](literature-artifact-migration.md)
  (`migration`). The migration notice includes `{dashboard}` and `{migrations}`.
- For an optional illustration, place a PNG or WebP in
  `addon/content/release-announcements/`, put only its filename in `image`
  and supply `imageAlt` in every locale.
- Maintain the first-use guide in `welcome.json`. The plugin build validates
  and embeds the catalog. Rebuild after editing. In debug mode use Tools →
  Preview release announcements to review all pages without changing read history.

## Startup behavior

The bootstrap upgrade or downgrade reason and pre-existing plugin user
preferences identify returning profiles. A cold start without either signal
is treated as a new installation. The profile stores `firstAnnouncementVersion`
once, using `legacy` for returning profiles. For a new profile, the latest
announcement at or below the first installed version sets the lower bound.
This keeps earlier releases out of the queue even after an interrupted welcome.

Normal startup presents unread eligible pages in ascending order, starting
with the guide on new installations. The per-profile `seenReleaseAnnouncementsJson`
array retains old IDs. A displayed page or an explicit mark-all action updates
it. Closing early leaves remaining pages for next startup. Downgrades exclude
future pages without deleting read history.
