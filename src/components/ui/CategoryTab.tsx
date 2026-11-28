'use client';

/**
 * The body of a category tab on Home — music, podcasts or news.
 *
 * The two halves of the tab's pill show DIFFERENT CONTENT, not more and
 * less of the same:
 *
 *   the tab      what is big in this category right now, whoever
 *                published it, then your own library of it
 *   Following    what the channels you follow have published
 *
 * An earlier version had the tab render the followed feed AND the library
 * below it, with Following merely dropping the library half. It read as
 * broken. The feed sat at the top of both, so switching changed only a
 * section below the fold and the visible page never moved.
 *
 * Disjoint is also the honest shape. These really are two different
 * sources — one is a YouTube channel's uploads, the other is rows in your
 * own library — and nothing is lost by separating them, because the way
 * back is the other half of the same pill.
 */

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { ChannelFeed } from '@/components/ui/ChannelFeed';
import { TrendingFeed } from '@/components/ui/TrendingFeed';
import { channelMeta, type ChannelCategory } from '@/lib/channelCategory';

export function CategoryTab({
  category,
  followOnly = false,
  children,
}: {
  category: ChannelCategory;
  /** Following is the selected half of the pill. */
  followOnly?: boolean;
  /** The tab's own half: this category's library sections, if it has any. */
  children?: React.ReactNode;
}) {
  if (followOnly) {
    return <ChannelFeed category={category} showBrowseLink />;
  }

  return (
    <div className="space-y-8">
      {/* Trending first: this half exists to reach past your own list,
          so what you have already imported is the footnote, not the
          headline. */}
      <TrendingFeed category={category} />
      {children}
      <BrowseCard category={category} />
    </div>
  );
}

/**
 * The way out of a thin library view, and the way to follow more.
 *
 * Also the floor for this half. News has no library side at all — the
 * dashboard only ever queries `music` and `podcast` rows — so if the
 * trending fetch comes back empty (no YOUTUBE_API_KEY, quota spent, a
 * bad region) this card is the only thing left to render.
 */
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
