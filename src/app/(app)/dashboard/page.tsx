'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Song, Playlist, Album, Artist } from '@/types';
import { MediaCard } from '@/components/ui/MediaCard';
import { SongCard } from '@/components/ui/SongCard';
import { CategoryTab } from '@/components/ui/CategoryTab';
import type { ChannelCategory } from '@/lib/channelCategory';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { Clock, TrendingUp, ListMusic, Music, ExternalLink, Smartphone, Disc, Mic, Mic2, Sparkles, Loader2, Play, Newspaper } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { fetchAllPlaylistsWithSongs, buildCrossPlaylistQueue, fillPlaylistCovers } from '@/lib/playlistQueue';
import { importPopularAlbumsBulk, POPULAR_ALBUMS, PopularAlbumResult } from '@/lib/popularAlbums';
import { Button } from '@/components/ui/Button';
import { usePlayerStore } from '@/store/player';
import { useMusicLanguages } from '@/store/musicLanguages';
import { useFollowedChannels } from '@/store/followedChannels';
import { LanguageMusicRow } from '@/components/ui/LanguageMusicRow';
import { LiveSearchBox } from '@/components/ui/LiveSearchBox';
import { orderTabsByUse, recordTabUse } from '@/lib/tabOrder';

type HomeTab = 'all' | 'songs' | 'podcasts' | 'news' | 'albums' | 'artists' | 'playlists';

/**
 * Declared order — mirrors Library with 'All' prepended, and what a
 * device with no history still sees. `orderTabsByUse` then moves the
 * sections you actually open to the front.
 */
const DECLARED_TABS: { id: HomeTab; label: string; icon: React.ElementType }[] = [
  { id: 'all', label: 'All', icon: TrendingUp },
  { id: 'songs', label: 'Songs', icon: Music },
  { id: 'podcasts', label: 'Podcasts', icon: Mic },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'albums', label: 'Albums', icon: Disc },
  { id: 'artists', label: 'Artists', icon: Mic2 },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
];

/**
 * Which tabs have a "followed" half to narrow to.
 *
 * Songs, Albums and Playlists are library-only — nothing in the app
 * follows an album — so their pill stays a plain pill with nothing to
 * expand into.
 */
const FOLLOWABLE: Partial<Record<HomeTab, ChannelCategory>> = {
  podcasts: 'podcast',
  news: 'news',
  artists: 'music',
};

/** 'All' is where Home opens. A landing view sorted into fifth place
 *  reads as a bug, so it keeps its seat however little it is tapped. */
const PINNED_TABS = ['all'];

export default function DashboardPage() {
  const [tab, setTab] = useState<HomeTab>('all');
  const [homeTabs, setHomeTabs] = useState(DECLARED_TABS);

  // After mount only — this page is prerendered and localStorage has no
  // server equivalent, so ordering during render would hydrate wrong.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading an
    // external store with no server equivalent; runs once, on mount.
    setHomeTabs(orderTabsByUse('home', DECLARED_TABS, PINNED_TABS));
  }, []);

  /**
   * Which half of a category pill is selected, per tab.
   *
   * Undefined means untouched, so the default below still applies; only
   * a tap pins it. Not persisted on purpose — a filter that survives a
   * reload is a filter you forget is on, and the symptom is "my episodes
   * vanished" rather than "I left Following selected".
   */
  const [followChoice, setFollowChoice] = useState<Partial<Record<HomeTab, boolean>>>({});

  const followedChannels = useFollowedChannels((s) => s.channels);
  const channelsLoaded = useFollowedChannels((s) => s.loaded);
  const loadFollowedChannels = useFollowedChannels((s) => s.load);

  /**
   * Ask for the followed channels here rather than waiting for something
   * to render them.
   *
   * The store used to be loaded as a side effect of ChannelFeed mounting,
   * which was fine while every category tab rendered one. It no longer
   * does — the tab's own half is the library — so the count this page
   * reads to pick a default would have stayed at zero until the user
   * selected Following, which is the very thing the count decides. The
   * store no-ops on a second call, so this is one request per visit.
   */
  useEffect(() => {
    loadFollowedChannels();
  }, [loadFollowedChannels]);

  // Counted outside the selector: returning a derived array from one
  // makes zustand see a new value every render and loop.
  const followedCounts = useMemo(() => {
    const counts: Record<string, number> = { news: 0, podcast: 0, music: 0 };
    for (const c of followedChannels) counts[c.category] = (counts[c.category] ?? 0) + 1;
    return counts;
  }, [followedChannels]);

  /**
   * Untouched, a tab opens on whichever half has something in it.
   *
   * Follow two shows and Podcasts should open on their episodes, which is
   * what it did before this pill existed. Follow no news channels and
   * News must NOT open on Following, because an empty feed as the first
   * thing you see reads as a broken tab rather than as an empty list.
   *
   * Derived rather than stored, so there is no effect to race: the store
   * starts unloaded on the server and on the client's first render, so
   * both agree, and the channels arriving later is just a re-render.
   */
  const followSelected = (id: HomeTab) => {
    const pinned = followChoice[id];
    if (pinned !== undefined) return pinned;
    const category = FOLLOWABLE[id];
    if (!category) return false;
    return channelsLoaded && (followedCounts[category] ?? 0) > 0;
  };

  const openTab = (id: HomeTab) => {
    recordTabUse('home', id);
    setTab(id);
  };
  const [recentSongs, setRecentSongs] = useState<Song[]>([]);
  const [recentlyAdded, setRecentlyAdded] = useState<Song[]>([]);
  const [ytTracks, setYtTracks] = useState<Song[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [allPlaylistSongs, setAllPlaylistSongs] = useState<Song[]>([]);
  const [podcasts, setPodcasts] = useState<Song[]>([]);
  const [podcastPlaylists, setPodcastPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInstallHint, setShowInstallHint] = useState(false);
  const [importingAlbums, setImportingAlbums] = useState(false);
  const [albumProgress, setAlbumProgress] = useState<{ done: number; total: number; added: number; failed: number } | null>(null);
  const play = usePlayerStore((s) => s.play);
  const musicLanguages = useMusicLanguages((s) => s.languages);
  const hydrateLanguages = useMusicLanguages((s) => s.hydrate);
  useEffect(() => { hydrateLanguages(); }, [hydrateLanguages]);

  // Quick picks: a stable shuffle of music songs from the user's playlists.
  // We keep them in *state* (not useMemo) so they only reshuffle when the
  // user reloads — re-renders from auth token rotation or sibling state
  // changes don't cause songs to silently reorder under the user's cursor.
  const [quickPicks, setQuickPicks] = useState<Song[]>([]);
  useEffect(() => {
    if (allPlaylistSongs.length === 0 && recentlyAdded.length === 0) return;
    const pool = [...allPlaylistSongs, ...recentlyAdded].filter(
      (s, i, arr) =>
        arr.findIndex((x) => x.id === s.id) === i &&
        s.content_type !== 'podcast' &&
        s.content_type !== 'news',
    );
    const a = pool.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    setQuickPicks(a.slice(0, 12));
    // Only depend on lengths so a new array reference with the same songs
    // doesn't trigger a reshuffle.
  }, [allPlaylistSongs.length, recentlyAdded.length]);

  const handlePullPopularAlbums = async () => {
    if (importingAlbums) return;
    if (!confirm(`Add ${POPULAR_ALBUMS.length} popular albums (with ~10 songs each) to your library? Takes a few minutes.`)) {
      return;
    }
    setImportingAlbums(true);
    setAlbumProgress({ done: 0, total: POPULAR_ALBUMS.length, added: 0, failed: 0 });
    const results: PopularAlbumResult[] = await importPopularAlbumsBulk(POPULAR_ALBUMS, 10, (done, total, last) => {
      setAlbumProgress((prev) => {
        const base = prev || { done: 0, total, added: 0, failed: 0 };
        return {
          done,
          total,
          added: base.added + last.songsAdded,
          failed: base.failed + (last.error ? 1 : 0),
        };
      });
    });
    setImportingAlbums(false);
    const totalSongs = results.reduce((a, r) => a + r.songsAdded, 0);
    const newAlbums = results.filter((r) => !r.reused && r.albumId).length;
    const failed = results.filter((r) => r.error).length;
    alert(`Done. Created ${newAlbums} new albums, added ${totalSongs} song${totalSongs === 1 ? '' : 's'}. ${failed} failed.`);
    // Reload the page so the new albums show up
    window.location.reload();
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        // @ts-expect-error iOS-specific
        window.navigator.standalone === true;
      const dismissed = localStorage.getItem('echonest-bg-hint-dismissed');
      setShowInstallHint(!standalone && !dismissed);
    }
  }, []);

  useEffect(() => {
    const supabase = createClient();

    async function loadData() {
      const [
        recentPlayedRes,
        recentAddedRes,
        ytRes,
        playlistsRes,
        albumsRes,
        podcastPlaylistsRes,
        podcastSongsRes,
      ] = await Promise.all([
        supabase
          .from('recently_played')
          .select('played_at, song:songs(*)')
          .order('played_at', { ascending: false })
          .limit(20),
        supabase
          .from('songs')
          .select('*')
          .eq('source', 'upload')
          .eq('content_type', 'music')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('songs')
          .select('*')
          .eq('source', 'youtube_embed')
          .eq('content_type', 'music')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('playlists')
          .select('*')
          .or('content_type.eq.music,content_type.is.null')
          .order('updated_at', { ascending: false })
          .limit(100),
        supabase
          .from('albums')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('playlists')
          .select('*')
          .eq('content_type', 'podcast')
          .order('updated_at', { ascending: false })
          .limit(100),
        supabase
          .from('songs')
          .select('*')
          .eq('content_type', 'podcast')
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      if (recentPlayedRes.data) {
        const songs = recentPlayedRes.data
          .map((r: Record<string, unknown>) => r.song as Song)
          .filter(Boolean);
        const unique = songs.filter(
          (s: Song, i: number, arr: Song[]) =>
            arr.findIndex((x: Song) => x.id === s.id) === i
        );
        setRecentSongs(unique.slice(0, 8));
      }
      if (recentAddedRes.data) setRecentlyAdded(recentAddedRes.data);
      if (ytRes.data) setYtTracks(ytRes.data);
      if (playlistsRes.data) {
        const filled = await fillPlaylistCovers(playlistsRes.data);
        setPlaylists(filled);
      }
      if (albumsRes.data) setAlbums(albumsRes.data);
      if (podcastPlaylistsRes.data) {
        const filled = await fillPlaylistCovers(podcastPlaylistsRes.data);
        setPodcastPlaylists(filled);
      }
      if (podcastSongsRes.data) setPodcasts(podcastSongsRes.data);

      // Artists with 2+ linked songs, sorted by song count, with fallback
      // cover image pulled from one of the artist's songs.
      const [{ data: artistRows }, { data: songArtistRows }] = await Promise.all([
        supabase.from('artists').select('*'),
        supabase
          .from('songs')
          .select('artist_id, cover_url')
          .not('artist_id', 'is', null)
          .not('cover_url', 'is', null),
      ]);
      const counts = new Map<string, number>();
      const covers = new Map<string, string>();
      for (const s of songArtistRows || []) {
        const row = s as { artist_id: string | null; cover_url: string | null };
        if (!row.artist_id) continue;
        counts.set(row.artist_id, (counts.get(row.artist_id) || 0) + 1);
        if (row.cover_url && !covers.has(row.artist_id)) {
          covers.set(row.artist_id, row.cover_url);
        }
      }
      const artistsWithSongs = (artistRows || [])
        .map((a) => ({
          ...a,
          song_count: counts.get(a.id as string) || 0,
          image_url: (a.image_url as string | null) || covers.get(a.id as string) || null,
        }))
        .filter((a) => a.song_count >= 2)
        .sort((a, b) => b.song_count - a.song_count);
      setArtists(artistsWithSongs as Artist[]);

      // Songs across ALL playlists, in playlist + position order
      const playlistsWithSongs = await fetchAllPlaylistsWithSongs();
      setAllPlaylistSongs(buildCrossPlaylistQueue(playlistsWithSongs));

      setLoading(false);
    }

    loadData();
  }, []);

  const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  const dismissHint = () => {
    localStorage.setItem('echonest-bg-hint-dismissed', '1');
    setShowInstallHint(false);
  };

  const hasAnyContent =
    recentSongs.length > 0 ||
    recentlyAdded.length > 0 ||
    ytTracks.length > 0 ||
    playlists.length > 0 ||
    albums.length > 0;

  // Combined music songs (uploaded + YouTube embed) for the Songs tab
  const allMusicSongs = [...recentlyAdded, ...ytTracks].filter(
    (s, i, arr) => arr.findIndex((x) => x.id === s.id) === i,
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 animate-fade-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">{greeting()}</h1>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">
            Here&apos;s what&apos;s playing in your world
          </p>
        </div>
        <LiveSearchBox className="w-full sm:w-80" />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
        {homeTabs.map((t) => {
          const category = FOLLOWABLE[t.id];

          // The selected pill grows a second half rather than opening a
          // control of its own below the strip. A separate row reads as a
          // second set of tabs; this reads as the one tab, expanded.
          if (tab === t.id && category) {
            const on = followSelected(t.id);
            return (
              // One capsule, two halves, and the accent fill MOVES
              // between them: exactly one is ever filled, so the pill
              // always says which half you are looking at. Filling both
              // -- the tab in accent and Following in white -- read as
              // two separate selections.
              //
              // Each half selects itself rather than toggling, which is
              // what makes it behave like a segmented control: tap the
              // tab's own name to come back from Following.
              //
              // No padding or gap on the container, and py-2 on both
              // halves, so the capsule is seamless and exactly as tall
              // as every other pill in the strip.
              <div
                key={t.id}
                className="flex shrink-0 items-center rounded-full bg-card"
              >
                <button
                  onClick={() => setFollowChoice((f) => ({ ...f, [t.id]: false }))}
                  aria-pressed={!on}
                  className={`flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    on
                      ? 'text-muted-foreground hover:text-foreground'
                      : 'bg-accent text-white'
                  }`}
                >
                  <t.icon className="h-4 w-4" />
                  {t.label}
                </button>
                <button
                  onClick={() => setFollowChoice((f) => ({ ...f, [t.id]: true }))}
                  aria-pressed={on}
                  className={`pill-expand whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    on
                      ? 'bg-accent text-white'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Following
                </button>
              </div>
            );
          }

          return (
            <button
              key={t.id}
              onClick={() => openTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-accent text-white'
                  : 'bg-card text-muted-foreground hover:text-foreground hover:bg-card-hover'
              }`}
            >
              <t.icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* PWA install hint for background play */}
      {showInstallHint && (
        <div className="bg-accent-muted border border-accent/30 rounded-xl p-3 sm:p-4 flex items-start gap-3">
          <Smartphone className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
          <div className="text-sm flex-1">
            <p className="font-medium text-foreground">Want music in the background?</p>
            <p className="text-muted-foreground text-xs mt-1">
              Install EchoNest as an app — uploaded songs play in the background and on your lock screen. (YouTube embeds need the screen on, by YouTube&apos;s policy.)
            </p>
          </div>
          <button onClick={dismissHint} className="text-xs text-muted-foreground hover:text-foreground">
            Dismiss
          </button>
        </div>
      )}

      {/* Empty state */}
      {!loading && !hasAnyContent && (
        <div className="bg-card border border-border rounded-2xl p-8 text-center">
          <Music className="w-12 h-12 text-muted mx-auto mb-3" />
          <h2 className="text-lg font-semibold">Start your library</h2>
          <p className="text-sm text-muted-foreground mt-1 mb-4">
            Upload your music or add YouTube tracks to get started
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <Link
              href="/upload"
              className="px-5 py-2 bg-accent text-white text-sm rounded-full hover:bg-accent-hover transition-colors"
            >
              Upload music
            </Link>
            <Link
              href="/import"
              className="px-5 py-2 bg-card border border-border text-sm rounded-full hover:bg-card-hover transition-colors"
            >
              Add from YouTube
            </Link>
          </div>
        </div>
      )}

      {/* === ALL tab: previews of everything (5-10 per type) === */}
      {tab === 'all' && (
        <>
          {/* Recently Played — pinned at the top per user preference */}
          {(loading || recentSongs.length > 0) && (
            <Section
              title="Listen again"
              icon={Clock}
              seeAllHref="/recent"
              loading={loading}
              empty={recentSongs.length === 0}
            >
              {recentSongs.slice(0, 8).map((song) => (
                <SongCard key={song.id} song={song} songs={recentSongs} />
              ))}
            </Section>
          )}

          {/* Latest songs by the user's chosen languages (set in Settings).
              Each row pulls fresh results live from the proxy search. */}
          {musicLanguages.map((lang) => (
            <LanguageMusicRow key={lang} language={lang} />
          ))}


          {/* Quick picks — YouTube-Music-style 3-column compact list of
              shuffled songs from your library. New tap target on every
              page reload, useful for "I don't know what to play" moments. */}
          {quickPicks.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold">Quick picks</h2>
                <Button
                  variant="secondary"
                  onClick={() =>
                    quickPicks.length && play(quickPicks[0], quickPicks, 'library')
                  }
                >
                  <Play className="w-4 h-4 fill-current" /> Play all
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-1">
                {quickPicks.map((song) => (
                  <button
                    key={song.id}
                    onClick={() => play(song, quickPicks, 'library')}
                    className="group flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-card-hover text-left transition-colors"
                  >
                    <div className="relative w-10 h-10 rounded-md overflow-hidden bg-card flex-shrink-0">
                      {song.cover_url ? (
                        <Image
                          src={song.cover_url}
                          alt={song.title}
                          width={40}
                          height={40}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Music className="w-4 h-4 text-muted" />
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Play className="w-4 h-4 text-white fill-current" />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{song.title}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {song.artist_name}
                        {song.album_name ? ` · ${song.album_name}` : ''}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* All songs from your playlists — preview only */}
          {allPlaylistSongs.length > 0 && (
            <Section
              title={`All Songs in Your Playlists (${allPlaylistSongs.length})`}
              icon={Disc}
              seeAllHref="/library"
            >
              {allPlaylistSongs.slice(0, 10).map((song) => (
                <SongCard key={song.id} song={song} songs={allPlaylistSongs} />
              ))}
            </Section>
          )}

          {(loading || recentlyAdded.length > 0) && (
            <Section
              title="Recently Added"
              icon={Music}
              seeAllHref="/library"
              loading={loading}
              empty={recentlyAdded.length === 0}
            >
              {recentlyAdded.slice(0, 10).map((song) => (
                <SongCard
                  key={song.id}
                  song={song}
                  songs={recentlyAdded}
                  onDeleted={(id) => setRecentlyAdded((prev) => prev.filter((s) => s.id !== id))}
                />
              ))}
            </Section>
          )}

          {ytTracks.length > 0 && (
            <Section title="From YouTube" icon={ExternalLink} seeAllHref="/import">
              {ytTracks.slice(0, 10).map((song) => (
                <SongCard
                  key={song.id}
                  song={song}
                  songs={ytTracks.filter((s) => s.youtube_kind !== 'playlist')}
                  onDeleted={(id) => setYtTracks((prev) => prev.filter((s) => s.id !== id))}
                />
              ))}
            </Section>
          )}

          {podcastPlaylists.length > 0 && (
            <Section title="Podcast Playlists" icon={Mic} seeAllHref="/library">
              {podcastPlaylists.slice(0, 10).map((playlist) => (
                <MediaCard
                  key={playlist.id}
                  title={playlist.title}
                  subtitle="Podcast"
                  imageUrl={playlist.cover_url}
                  href={`/playlist/${playlist.id}`}
                />
              ))}
            </Section>
          )}

          {playlists.length > 0 && (
            <Section title="Your Playlists" icon={ListMusic} seeAllHref="/library">
              {playlists.slice(0, 10).map((playlist) => (
                <MediaCard
                  key={playlist.id}
                  title={playlist.title}
                  subtitle={playlist.description || 'Playlist'}
                  imageUrl={playlist.cover_url}
                  href={`/playlist/${playlist.id}`}
                />
              ))}
            </Section>
          )}

          {albums.length > 0 && (
            <Section title="Your Albums" icon={TrendingUp} seeAllHref="/library">
              {albums.slice(0, 10).map((album) => (
                <MediaCard
                  key={album.id}
                  title={album.title}
                  subtitle={album.artist_name}
                  imageUrl={album.cover_url}
                  href={`/album/${album.id}`}
                />
              ))}
            </Section>
          )}

          {artists.length > 0 && (
            <Section title="Artists" icon={Mic2} seeAllHref="/library">
              {artists.slice(0, 10).map((artist) => (
                <MediaCard
                  key={artist.id}
                  title={artist.name}
                  subtitle={`${artist.song_count || 0} songs`}
                  imageUrl={artist.image_url}
                  href={`/artist/${artist.id}`}
                  rounded
                />
              ))}
            </Section>
          )}
        </>
      )}

      {/* === SONGS tab: every music song === */}
      {tab === 'songs' && (
        allMusicSongs.length > 0 ? (
          <Section title={`All Songs (${allMusicSongs.length})`} icon={Music} seeAllHref="/library">
            {allMusicSongs.map((song) => (
              <SongCard key={song.id} song={song} songs={allMusicSongs} />
            ))}
          </Section>
        ) : (
          <p className="text-center text-muted-foreground py-12">
            No songs yet. Add some on the Upload page.
          </p>
        )
      )}

      {/* === PODCASTS tab: followed shows, or what you imported === */}
      {tab === 'podcasts' && (
        <CategoryTab category="podcast" followOnly={followSelected('podcasts')}>
          {podcastPlaylists.length > 0 && (
            <Section title="Podcast Playlists" icon={Mic} seeAllHref="/library">
              {podcastPlaylists.map((playlist) => (
                <MediaCard
                  key={playlist.id}
                  title={playlist.title}
                  subtitle="Podcast"
                  imageUrl={playlist.cover_url}
                  href={`/playlist/${playlist.id}`}
                />
              ))}
            </Section>
          )}
          {podcasts.length > 0 && (
            <Section title="Podcast Episodes" icon={Mic} seeAllHref="/library">
              {podcasts.map((song) => (
                <SongCard
                  key={song.id}
                  song={song}
                  songs={podcasts}
                  onDeleted={(id) => setPodcasts((prev) => prev.filter((s) => s.id !== id))}
                />
              ))}
            </Section>
          )}
          {podcastPlaylists.length === 0 && podcasts.length === 0 && (
            <p className="text-center text-muted-foreground py-12">
              Nothing imported yet — browse below, or add a podcast playlist URL
              from the Upload page (pick 🎙️ Podcast).
            </p>
          )}
        </CategoryTab>
      )}

      {/* === NEWS tab === */}
      {tab === 'news' && (
        <CategoryTab category="news" followOnly={followSelected('news')} />
      )}

      {/* === PLAYLISTS tab: every music playlist === */}
      {tab === 'playlists' && (
        playlists.length > 0 ? (
          <Section title={`Your Playlists (${playlists.length})`} icon={ListMusic} seeAllHref="/library">
            {playlists.map((playlist) => (
              <MediaCard
                key={playlist.id}
                title={playlist.title}
                subtitle={playlist.description || 'Playlist'}
                imageUrl={playlist.cover_url}
                href={`/playlist/${playlist.id}`}
              />
            ))}
          </Section>
        ) : (
          <p className="text-center text-muted-foreground py-12">
            No playlists yet. Create one or import a YouTube playlist.
          </p>
        )
      )}

      {/* === ALBUMS tab: every album === */}
      {tab === 'albums' && (
        <div>
          <div className="flex items-center justify-between mb-4 px-1">
            <p className="text-sm text-muted-foreground">
              {albums.length === 0
                ? 'No albums yet — pull a starter set from YouTube.'
                : `${albums.length} album${albums.length === 1 ? '' : 's'}`}
              {albumProgress && importingAlbums && (
                <span className="ml-2 text-xs">
                  · Importing {albumProgress.done}/{albumProgress.total} — {albumProgress.added} songs added so far
                </span>
              )}
            </p>
            <Button
              variant="secondary"
              onClick={handlePullPopularAlbums}
              disabled={importingAlbums}
              title={`Add ${POPULAR_ALBUMS.length} curated popular albums to your library. Creates new album rows and pulls ~10 songs each.`}
            >
              {importingAlbums ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Importing…
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Add {POPULAR_ALBUMS.length} popular albums
                </>
              )}
            </Button>
          </div>
          {albums.length > 0 ? (
            <Section title={`Your Albums (${albums.length})`} icon={Disc} seeAllHref="/library">
              {albums.map((album) => (
                <MediaCard
                  key={album.id}
                  title={album.title}
                  subtitle={album.artist_name}
                  imageUrl={album.cover_url}
                  href={`/album/${album.id}`}
                />
              ))}
            </Section>
          ) : (
            <p className="text-center text-muted-foreground py-12">No albums yet.</p>
          )}
        </div>
      )}

      {/* === ARTISTS tab: artists you follow, or your own library ===
          Same CategoryTab as News and Podcasts, so the Following/All split
          reads identically in all three and none of them can drift. */}
      {tab === 'artists' && (
        <CategoryTab category="music" followOnly={followSelected('artists')}>
          {artists.length > 0 && (
            <Section
              title={`In your library (${artists.length})`}
              icon={Mic2}
              seeAllHref="/library"
            >
              {artists.map((artist) => (
                <MediaCard
                  key={artist.id}
                  title={artist.name}
                  subtitle={`${artist.song_count || 0} songs`}
                  imageUrl={artist.image_url}
                  href={`/artist/${artist.id}`}
                  rounded
                />
              ))}
            </Section>
          )}
        </CategoryTab>
      )}
    </div>
  );
}

function Section({
  title,
  icon: Icon,
  seeAllHref,
  loading,
  empty,
  children,
}: {
  title: string;
  icon: React.ElementType;
  seeAllHref: string;
  loading?: boolean;
  empty?: boolean;
  children: React.ReactNode;
}) {
  if (empty && !loading) return null;
  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Icon className="w-5 h-5 text-accent" />
          <h2 className="text-lg sm:text-xl font-semibold">{title}</h2>
        </div>
        <Link
          href={seeAllHref}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          See all
        </Link>
      </div>
      {loading ? (
        <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 [&>*]:flex-shrink-0 [&>*]:w-36 sm:[&>*]:w-44 md:[&>*]:w-48 lg:[&>*]:w-52 [scrollbar-width:thin]">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : (
        // Horizontal scroll instead of a wrapping grid so a section always
        // stays a single row, matching YouTube Music's home layout. Negative
        // margins extend the scrollable strip edge-to-edge of the viewport
        // while keeping the section header aligned with the rest of the page.
        <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 [&>*]:flex-shrink-0 [&>*]:w-36 sm:[&>*]:w-44 md:[&>*]:w-48 lg:[&>*]:w-52 [scrollbar-width:thin]">
          {children}
        </div>
      )}
    </section>
  );
}
