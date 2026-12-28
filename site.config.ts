// Everything that makes this album *this* album, in one place. To reuse the
// site for another event: change the values here, the palette in
// app/globals.css (the @theme block), and the names and vars in wrangler.jsonc.
// No component needs to change.
export const site = {
  // Short id used in file names and in the browser's saved-name key. Keep it
  // the same as SITE_SLUG in wrangler.jsonc.
  slug: "germany-trip",
  // Where the album lives. Link previews need the full address of their image.
  url: "https://germany.thetyster.dev",

  // Where the days begin and end when an AI app asks for "the photos from the
  // 23rd", and the clock it is told photo times in.
  timeZone: "Europe/Berlin",

  // What the album is called inside someone's AI app.
  aiName: "Germany album",

  // Browser tab and link previews.
  metaTitle: "Germany · Christmas 2026",
  description: "Share and view photos from our Germany Christmas trip",

  // Sign-in screen: one big line, one small italic line under it.
  title: "Germany",
  subtitle: "Christmas 2026",
  loginPrompt: "Enter the password to see the trip photos and add your own.",

  // Header wordmark: `before`, the mark in the accent colour, then `after`.
  wordmark: { before: "Germany", mark: "✦", after: "2026" },

  // Used in alt text: "Trip photo", "Trip video".
  mediaLabel: "Trip",

  // The slideshow strip. Set `enabled` to false for an album with no deck.
  slideshow: {
    enabled: true,
    heading: "Trip slideshow",
    pickLabel: "Add to slideshow",
    pickedLabel: "In your slideshow picks",
    // Shown once someone picks a photo, until they tick "don't remind me".
    pickedNotice: {
      title: "Added to the slideshow picks",
      body: "The slideshow is put together again twice a day from everyone's picks and comments, so this photo will be in the next one.",
      dismiss: "Don't remind me again",
      ok: "Got it",
    },
    nudge: "Leave a comment too, like where you were and who's in it, so it gets a good caption.",
    emptyComments:
      "No comments yet. Tell the story behind this one: where you were, who's in it, what happened. Comments help caption the slideshow.",
    commentPlaceholder: "Where was this? What happened?",
  },

  // Matches --color-ink in app/globals.css so the phone's browser chrome
  // blends into the page.
  themeColor: "#101a15",
} as const;
