'use client';

/**
 * What is big in this category right now, whether or not you follow it.
 *
 * This is the half of a category pill that is NOT Following, and the
 * whole point is that it reaches past your own list: trending news from
 * any channel, big podcast episodes from shows you have never added.
 *
 * Where the ranking comes from differs by category, because YouTube only
 * offers a real chart for some of them:
 *
 *   news     videos.list?chart=mostPopular&videoCategoryId=25 — YouTube's
 *            own News & Politics trending feed. Genuinely trending, and
 *            drawn from the whole platform.
 *
 *   music    the same chart for category 10.
 *
 *   podcast  no such chart exists; YouTube's videoCategories have no
 *            Podcasts entry. So this ranks recent uploads from the
 *            FEATURED_PODCASTS channels by view count. Those handles
 *            were each verified against the Data API precisely because a
 *            wrong one resolves to an unrelated channel rather than
 *            failing. It is "popular among big shows" rather than a
 *            platform chart, and the heading says so instead of
 *            promising a ranking this cannot produce.
 */

import { useEffect, useState } from 'react';
import { SongRowSkeleton } from '@/components/ui/Skeleton';
import { VideoList, type VideoItem } from '@/components/ui/VideoList';
import { ViewToggle } from '@/components/ui/ViewToggle';
import { episodeToSong, type PodcastChannel } from '@/lib/podcasts';
import { channelMeta, type ChannelCategory } from '@/lib/channelCategory';
import { usePlayerStore } from '@/store/player';

/** How many featured channels to merge for the podcast ranking. */
const PODCAST_SOURCES = 10;

const HEADINGS: Record<ChannelCategory, string> = {
  news: 'Trending news',
  podcast: 'Popular podcasts',
  music: 'Trending music',
};

async function fetchTrending(
  category: ChannelCategory,
  signal: AbortSignal,
): Promise<VideoItem[]> {
  if (category === 'podcast') {
    const cr = await fetch('/api/podcasts/channels?category=podcast', { signal });
    const cb = (await cr.json().catch(() => null)) as { channels?: PodcastChannel[] } | null;
    const uploads = (cb?.channels || [])
      .map((c) => c.uploadsPlaylistId)
      .filter(Boolean)
      .slice(0, PODCAST_SOURCES)
      .join(',');
    if (!uploads) return [];

    const fr = await fetch(`/api/podcasts/feed?uploads=${uploads}`, { signal });
    const fb = (await fr.json().catch(() => null)) as { items?: VideoItem[] } | null;
    const items = Array.isArray(fb?.items) ? fb.items : [];
    // The feed comes back newest-first across channels; popularity is
    // what this half is for.
    return [...items].sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0)).slice(0, 24);
  }

  const r = await fetch(`/api/youtube-trending?category=${category}`, { signal });
  const body = (await r.json().catch(() => null)) as { items?: VideoItem[] } | null;
  return Array.isArray(body?.items) ? body.items : [];
}

export function TrendingFeed({ category }: { category: ChannelCategory }) {
  const meta = channelMeta(category);
  const play = usePlayerStore((s) => s.play);
  const currentSong = usePlayerStore((s) => s.currentSong);

  const [items, setItems] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<'list' | 'grid'>('grid');

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setFailed(false);

    fetchTrending(category, ctrl.signal)
      .then((list) => {
        if (ctrl.signal.aborted) return;
        setItems(list);
        setFailed(list.length === 0);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [category]);

  const playFrom = (index: number) => {
    const songs = items.map((v) =>
      episodeToSong(
        {
          videoId: v.videoId,
          title: v.title,
          channel: v.channel,
          thumbnail: v.thumbnail,
          publishedAt: v.publishedAt,
          duration: v.duration,
        },
        meta.contentType,
      ),
    );
    play(songs[index], songs, 'library');
  };

  // Nothing to show and nothing to explain: the browse card below is a
  // better use of the space than an empty heading.
  if (!loading && failed) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{HEADINGS[category]}</h2>
        <ViewToggle view={view} onChange={setView} />
      </div>

      {loading ? (
        <div className="space-y-1">
          {Array.from({ length: 6 }).map((_, i) => (
            <SongRowSkeleton key={i} />
          ))}
        </div>
      ) : (
        <VideoList
          items={items}
          view={view}
          onPlay={playFrom}
          currentVideoId={currentSong?.youtube_id}
          showViews
        />
      )}
    </section>
  );
}
