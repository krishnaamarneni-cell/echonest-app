'use client';

/**
 * Turn something spoken into something searchable.
 *
 * "play that new Arijit song" is a sentence, not a query. Typed into the
 * search box it finds videos with "play" and "that" in the title. This is
 * the step between the microphone and the box.
 *
 * Three tries, cheapest first:
 *
 *   1. The rule parser the voice assistant already uses. Free, instant,
 *      offline, and it handles the ordinary shapes — "play X", "put on
 *      X" — which is most of what gets said.
 *
 *   2. Stripping a leading ask-to-search verb. The assistant's rules do
 *      NOT cover "search for X" or "find X", because nobody says that to
 *      an assistant that is already listening — but into a search box it
 *      is the most natural thing there is, and without this step the
 *      query becomes the literal words "search for arijit".
 *
 *   3. /api/voice/intent, which is a model. Only reached for phrasing
 *      neither of the above covers, and it answers 501 with no
 *      GROQ_API_KEY — the 501 is remembered so a keyless deployment asks
 *      exactly once.
 *
 *   4. The transcript itself.
 *
 * Step 4 is why this never makes things worse: every path ends in a
 * string, and the worst case is the words you actually said.
 */

import { parseLocally, validateCommand, type VoiceContext } from '@/lib/voiceIntent';

/**
 * The search box reasons about nothing but words.
 *
 * The assistant's context exists so "play my gym playlist" can resolve to
 * a real id; a search box has no such powers and should not pretend to.
 * Handing over an empty context also means the model is never shown the
 * user's playlist titles for a request that only needs a search term.
 */
const NO_CONTEXT: VoiceContext = {
  playlists: [],
  likedCount: 0,
  pending: [],
  nowPlaying: null,
};

/**
 * "Search for X", "find me X", "look up X", "show me X".
 *
 * Anchored, so it only ever removes a verb that opens the sentence.
 *
 * That is not enough on its own: in "Find Me" the optional `me` group
 * declines to match, `find ` is eaten as the verb, and a real song title
 * is reduced to "Me". So a strip is only kept if what survives still
 * looks like something worth searching for — see KEEPS_MEANING.
 */
const ASKING_TO_SEARCH =
  /^(?:search(?:\s+for)?|find(?:\s+me)?|look\s+(?:for|up)|show\s+me|get\s+me)\s+/i;

/**
 * Is what is left of the sentence still a plausible thing to search for?
 *
 * Two words is always fine. One word is fine once it is long enough to
 * be a name rather than the tail of a title: "search for Leo" should
 * strip, "Find Me" should not. Two characters is where that line falls
 * for the titles this is likely to meet.
 */
function keepsMeaning(rest: string): boolean {
  if (!rest) return false;
  return rest.includes(' ') || rest.length > 2;
}

/** null = not asked yet. false = no key; stop asking. */
let modelAvailable: boolean | null = null;

function searchTerm(command: ReturnType<typeof parseLocally>): string | null {
  if (command.action.kind !== 'search') return null;
  const q = command.action.query.trim();
  return q.length > 0 ? q : null;
}

export async function voiceSearchQuery(transcript: string): Promise<string> {
  const raw = transcript.trim();
  if (!raw) return '';

  const local = searchTerm(parseLocally(raw, NO_CONTEXT));
  if (local) return local;

  const stripped = raw.replace(ASKING_TO_SEARCH, '').trim();
  if (stripped !== raw && keepsMeaning(stripped)) return stripped;

  if (modelAvailable === false) return raw;

  try {
    const r = await fetch('/api/voice/intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: raw, context: NO_CONTEXT }),
    });

    if (r.status === 501) {
      modelAvailable = false;
      return raw;
    }
    if (!r.ok) return raw;

    const body = (await r.json()) as { command?: unknown };
    modelAvailable = true;
    if (!body.command) return raw;

    // Re-checked rather than trusted: validateCommand is the same gate
    // the assistant puts the model's answer through.
    return searchTerm(validateCommand(body.command, NO_CONTEXT)) ?? raw;
  } catch {
    return raw;
  }
}
