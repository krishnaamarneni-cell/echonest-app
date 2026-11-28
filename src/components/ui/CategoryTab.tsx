'use client';

/**
 * The body of a category tab on Home — music, podcasts or news.
 *
 * These three are the same shape of thing: a channel you follow, plus
 * whatever of that type is already in your library. But each tab had
 * stopped at a different point. News rendered only the followed feed;
 * Artists stacked the feed and one library section; Podcasts stacked the
 * feed and two. Three tabs, three layouts, one idea.
 *
 * So the layout lives here, once, and the tabs cannot drift apart again.
 *
 * `followOnly` is the Following toggle in the tab strip, not a mode of
 * its own: OFF is the whole tab, ON hides the library half and leaves
 * what the channels you follow have published. Narrowing rather than
 * switching is deliberate — a tab that showed less by default would hide
 * your imports behind a control you had not discovered yet.
 */

import { ChannelFeed } from '@/components/ui/ChannelFeed';
import type { ChannelCategory } from '@/lib/channelCategory';

export function CategoryTab({
  category,
  followOnly = false,
  children,
}: {
  category: ChannelCategory;
  /** Following is on: drop the library half. */
  followOnly?: boolean;
  /** The library half: this category's own sections, if it has any. */
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-8">
      <ChannelFeed category={category} showBrowseLink />
      {!followOnly && children}
    </div>
  );
}
