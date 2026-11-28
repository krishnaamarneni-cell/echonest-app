'use client';

/**
 * The Following / All split, shared by every category tab on Home.
 *
 * Music, podcasts and news are the same shape of thing — a channel you
 * follow, plus whatever of that type is already in your library — but on
 * Home each tab had stopped at a different point. News rendered only the
 * followed feed; Artists stacked the feed and one library section;
 * Podcasts stacked the feed and two. Three tabs, three layouts, one idea.
 *
 * Stacking is also what hid the distinction: scrolling from "Latest" into
 * "Podcast Episodes" never announces that you have crossed from what your
 * channels published into what you imported yourself. Making it a control
 * says it out loud, and — because there is now exactly one place each side
 * can be defined — the three tabs cannot drift apart again.
 *
 *   Following  what the channels you follow have published  (ChannelFeed)
 *   All        everything of this type you already have, plus a way to
 *              find more                                    (`children`)
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { ChannelFeed } from '@/components/ui/ChannelFeed';
import { channelMeta, type ChannelCategory } from '@/lib/channelCategory';
import { useFollowedChannels } from '@/store/followedChannels';

type Mode = 'following' | 'all';

const STORAGE_KEY = 'echonest-category-mode:';

export function CategoryTab({
  category,
  children,
}: {
  category: ChannelCategory;
  /** The "All" side: this category's library sections, if it has any. */
  children?: React.ReactNode;
}) {
  const meta = channelMeta(category);

  const followedCount = useFollowedChannels(
    (s) => s.channels.filter((c) => c.category === category).length,
  );

  /**
   * Start on Following, then correct after mount.
   *
   * Two reasons it cannot be decided during render: the stored choice
   * lives in localStorage, which is not there when this page is
   * prerendered, and `followedCount` comes from a store that hydrates on
   * the client. Reading either one during render gives a server pass and
   * a first client pass that disagree.
   */
  const [mode, setMode] = useState<Mode>('following');

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY + category);
    } catch {
      // Private mode, or storage full. The default is fine.
    }
    if (stored === 'following' || stored === 'all') {
      setMode(stored);
      return;
    }
    // Never chosen. Following is the better landing spot, but only once
    // there is something in it — an empty feed as the first thing you see
    // reads as "this is broken", not "you follow nobody yet".
    setMode(followedCount > 0 ? 'following' : 'all');
  }, [category, followedCount]);

  const choose = (next: Mode) => {
    setMode(next);
    try {
      window.localStorage.setItem(STORAGE_KEY + category, next);
    } catch {
      // The choice still applies for this session.
    }
  };

  return (
    <div className="space-y-6">
      <Segmented
        mode={mode}
        onChange={choose}
        followedCount={followedCount}
        allLabel={meta.listLabel}
      />

      {mode === 'following' ? (
        <ChannelFeed category={category} showBrowseLink />
      ) : (
        <div className="space-y-8">
          {children}
          <BrowseCard category={category} />
        </div>
      )}
    </div>
  );
}

/**
 * Deliberately not the same pill as the Home tab strip above it.
 *
 * Those are accent-filled and sit on the page background; this is a track
 * with a sliding light pill inside it. A sub-filter that looked identical
 * to its parent would read as an eighth tab that had wrapped onto a
 * second line.
 */
function Segmented({
  mode,
  onChange,
  followedCount,
  allLabel,
}: {
  mode: Mode;
  onChange: (m: Mode) => void;
  followedCount: number;
  allLabel: string;
}) {
  const base =
    'flex-1 rounded-full px-4 py-1.5 text-sm font-medium transition-colors sm:flex-none';
  const on = 'bg-foreground text-background';
  const off = 'text-muted-foreground hover:text-foreground';

  return (
    <div
      role="tablist"
      aria-label={`Filter ${allLabel.toLowerCase()}`}
      className="inline-flex w-full gap-1 rounded-full border border-white/10 bg-card p-1 sm:w-auto"
    >
      <button
        role="tab"
        aria-selected={mode === 'following'}
        onClick={() => onChange('following')}
        className={`${base} ${mode === 'following' ? on : off}`}
      >
        Following
        {followedCount > 0 ? (
          <span
            className={`ml-1.5 text-xs ${
              mode === 'following' ? 'opacity-60' : 'opacity-70'
            }`}
          >
            {followedCount}
          </span>
        ) : null}
      </button>
      <button
        role="tab"
        aria-selected={mode === 'all'}
        onClick={() => onChange('all')}
        className={`${base} ${mode === 'all' ? on : off}`}
      >
        All
      </button>
    </div>
  );
}

/** The way out of an empty All view, and the way to follow more. */
function BrowseCard({ category }: { category: ChannelCategory }) {
  const meta = channelMeta(category);
  const Icon = meta.icon;

  return (
    <Link
      href={meta.base}
      className="flex items-center gap-3 rounded-xl border border-white/10 bg-card p-4 transition-colors hover:bg-card-hover"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{meta.discoverHeading}</p>
        <p className="truncate text-xs text-muted-foreground">
          {meta.searchPlaceholder}
        </p>
      </div>
      <ChevronRight className="ml-auto h-5 w-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}
