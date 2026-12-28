// Build one Stremio catalog for each category supplied by the IPTV provider.

import { getGenres } from './provider';
import { MediaKind, StremioCatalog, StremioManifest, UserConfig } from './types';

const STREMIO_ADDONS_SIGNATURE =
  'eyJhbGciOiJkaXIiLCJlbmMiOiJBMTI4Q0JDLUhTMjU2In0..sDeakIt0DgWeZfmybeXOtg.4CyianytJ8NJmM7wv_juUymvNauoIMuz72EhdOouvhkXKEJNJ_UYV6f9WO7LHkN6USr1lGBcpvcs06asWY_26pmgQRT7AAeckgy2bTxJHqSfvq3sRkGiVcD0tYdejeTf.HkVET5t7lZd4yv_2mUiTow';

function encodeCategoryId(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/g, '');
}

async function makeCatalogs(
  config: UserConfig,
  ctx: ExecutionContext,
  type: 'tv' | 'movie' | 'series',
  kind: MediaKind,
  prefix: string,
  fallbackId: string,
  fallbackName: string
): Promise<StremioCatalog[]> {
  let genres: Array<{ id: string; name: string }> = [];
  try {
    genres = await getGenres(config, kind, ctx);
  } catch {
    // Keep a single all-items catalog if the provider category lookup fails.
  }

  const seen = new Set<string>();
  const catalogs = genres
    .filter((genre) => genre.id && genre.name && !seen.has(genre.id) && !!seen.add(genre.id))
    .map((genre) => ({
      type,
      id: `iptv_cat_${encodeCategoryId(genre.id)}`,
      name: `${prefix}: ${genre.name}`,
      extra: [
        { name: 'search', isRequired: false },
        { name: 'skip', isRequired: false }
      ]
    }));

  if (catalogs.length) return catalogs;
  return [{
    type,
    id: fallbackId,
    name: fallbackName,
    extra: [
      { name: 'search', isRequired: false },
      { name: 'skip', isRequired: false }
    ]
  }];
}

export async function getManifest(config: UserConfig, baseUrl: string, ctx: ExecutionContext): Promise<StremioManifest> {
  const configured = config.type === 'xtream'
    ? !!(config.host && config.username && config.password)
    : !!config.m3uUrl;

  const catalogs: StremioCatalog[] = [];
  if (configured) {
    const tasks: Promise<StremioCatalog[]>[] = [];
    if (config.includeLive !== false) {
      tasks.push(makeCatalogs(config, ctx, 'tv', 'channel', 'Live TV', 'iptv_live', 'IPTV Live Channels'));
    }
    if (config.includeMovies !== false) {
      tasks.push(makeCatalogs(config, ctx, 'movie', 'movie', 'Movies', 'iptv_movies', 'IPTV Movies'));
    }
    if (config.includeSeries !== false) {
      tasks.push(makeCatalogs(config, ctx, 'series', 'series', 'Series', 'iptv_series', 'IPTV Series'));
    }
    catalogs.push(...(await Promise.all(tasks)).flat());
  }

  const logo = `${baseUrl}/logo.png`;
  return {
    id: 'org.iptv.bridge',
    version: '2.0.0',
    name: 'IPTV Bridge',
    description:
      'Xtream & M3U IPTV bridge for Nuvio and Stremio, with separate provider-category catalogs for Live TV, Movies and Series.',
    logo,
    resources: [
      { name: 'catalog', types: ['tv', 'movie', 'series'] },
      { name: 'meta', types: ['tv', 'movie', 'series'], idPrefixes: ['iptv:'] },
      { name: 'stream', types: ['movie', 'series', 'tv'], idPrefixes: ['iptv:', 'tt', 'tmdb:'] }
    ],
    types: ['tv', 'movie', 'series'],
    catalogs,
    idPrefixes: ['iptv:', 'tt', 'tmdb:'],
    behaviorHints: { configurable: true, configurationRequired: !configured },
    stremioAddonsConfig: { issuer: 'https://stremio-addons.net', signature: STREMIO_ADDONS_SIGNATURE }
  };
}
